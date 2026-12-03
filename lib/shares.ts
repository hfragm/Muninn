import { In, IsNull } from "typeorm"
import { getDB } from "./db"
import { BookmarkEntity, type Bookmark } from "./entities/bookmark.entity"
import { BookmarkShareEntity, type BookmarkShare } from "./entities/social.entity"
import { UserEntity } from "./entities/user.entity"
import { sensitiveIds, VEILED_TITLE, veilImageUrl, type NsfwView } from "./nsfw"
import { areFriends, friendIds, publicUser } from "./social"
import { isRestricted } from "./standing"

/**
 * Plumes shared with friends: who may see a share, and what they see of it.
 *
 * Who: its sender and its recipient, and only while they are friends. A
 * share a moderator hid is its sender's only (with why), and what an account
 * suspended or banned sent is out of its recipients' sight meanwhile. The
 * friendship ending deletes the shares between the two (closeShares in
 * lib/social.ts); the friendship check here is the second lock, for the
 * moment in between and for anything that would forget the first.
 *
 * What: the public face of the original as it is now, the same for both:
 * title, address, image (or video), description, type, favicon and colour.
 * Never its notes, tags, collections, place, icon or anything else its owner
 * keeps. Whether it is sensitive is asked of the owner's tags and collections
 * (`sensitiveIds`) without naming them, and the reader's own NSFW view
 * decides: hidden, left out; veiled, a placeholder (no title, address,
 * description, word or real image); shown, in clear.
 */

export type ShareRole = "sender" | "recipient"

/** The share `shareId`, if `userId` sent or received it and the two are still friends. */
export async function shareAccess(userId: string, shareId: string): Promise<{ share: BookmarkShare; role: ShareRole } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(shareId)) return null
  const db = await getDB()
  const share = await db.getRepository(BookmarkShareEntity).findOne({ where: { id: shareId } })
  if (!share) return null
  const role: ShareRole | null = share.senderId === userId ? "sender" : share.recipientId === userId ? "recipient" : null
  if (!role) return null
  // Hidden by a moderator: its sender still sees it, and why.
  if (role === "recipient" && share.moderationId) return null
  if (!(await areFriends(share.senderId, share.recipientId))) return null
  return { share, role }
}

/** What anyone the plume is shared with may see of it. */
export interface SharedPlume {
  id: string
  title: string
  url: string | null
  description: string | null
  image: string | null
  video: string | null
  type: string
  favicon: string | null
  dominantColor: string | null
}

export interface ShareView {
  id: string
  box: "received" | "sent"
  createdAt: Date
  from: ReturnType<typeof publicUser>
  to: ReturnType<typeof publicUser>
  message: string | null
  reaction: "heart" | "thanks" | null
  reactedAt: Date | null
  /** The recipient's own copy, to them only. */
  keptBookmarkId: string | null
  /** False once the original is deleted: `plume` is then null. */
  available: boolean
  /** Sensitive by its owner's tags or collections. */
  nsfw: boolean
  /** Redacted by the server: a placeholder came over the wire. */
  veiled: boolean
  /** To its sender only: the moderation decision that hid it from the recipient. */
  moderationId: string | null
  plume: SharedPlume | null
}

const PLUME_COLUMNS = ["id", "title", "url", "description", "image", "video", "type", "favicon", "dominantColor"] as const

export function publicFace(b: Pick<Bookmark, (typeof PLUME_COLUMNS)[number]>): SharedPlume {
  return {
    id: b.id,
    title: b.title,
    url: b.url ?? null,
    description: b.description ?? null,
    image: b.image ?? null,
    video: b.video ?? null,
    type: b.type,
    favicon: b.favicon ?? null,
    dominantColor: b.dominantColor ?? null,
  }
}

/** A sensitive plume reduced to what a veiled card draws. */
function veiledFace(b: SharedPlume): SharedPlume {
  return {
    id: b.id,
    title: VEILED_TITLE,
    url: null,
    description: null,
    image: b.image ? veilImageUrl(b.id) : null,
    video: null,
    type: b.type,
    favicon: null,
    dominantColor: null,
  }
}

/**
 * Shares as `viewer` sees them under `view`, in the order given. Shares the
 * viewer is not part of, or whose two people are no longer friends, are
 * dropped; so are sensitive plumes when the view is « hide ».
 */
export async function viewShares(viewer: string, shares: BookmarkShare[], view: NsfwView): Promise<ShareView[]> {
  if (!shares.length) return []
  const db = await getDB()
  const friends = new Set(await friendIds(viewer))
  const mine = shares.filter(
    (s) => (s.senderId === viewer && friends.has(s.recipientId)) || (s.recipientId === viewer && friends.has(s.senderId) && !s.moderationId)
  )
  if (!mine.length) return []

  const plumeIds = [...new Set(mine.map((s) => s.bookmarkId).filter((x): x is string => !!x))]
  const plumes = new Map(
    (plumeIds.length
      ? await db.getRepository(BookmarkEntity).find({ where: { id: In(plumeIds) }, select: [...PLUME_COLUMNS] })
      : []
    ).map((b) => [b.id, publicFace(b)])
  )
  const sensitive = await sensitiveIds(plumeIds, viewer)
  const keptIds = mine.filter((s) => s.recipientId === viewer && s.keptBookmarkId).map((s) => s.keptBookmarkId!)
  const kept = new Set(
    (keptIds.length ? await db.getRepository(BookmarkEntity).find({ where: { id: In(keptIds), userId: viewer }, select: { id: true } }) : []).map((b) => b.id)
  )
  const rows = await db.getRepository(UserEntity).find({ where: { id: In([...new Set(mine.flatMap((s) => [s.senderId, s.recipientId]))]) } })
  const people = new Map(rows.map((u) => [u.id, publicUser(u)]))
  const restricted = new Set(rows.filter((u) => isRestricted(u)).map((u) => u.id))

  const out: ShareView[] = []
  for (const s of mine) {
    const from = people.get(s.senderId)
    const to = people.get(s.recipientId)
    if (!from || !to) continue
    // A sender suspended or banned: what they shared is out of sight meanwhile.
    if (s.recipientId === viewer && restricted.has(s.senderId)) continue
    const plume = s.bookmarkId ? plumes.get(s.bookmarkId) ?? null : null
    const nsfw = !!plume && sensitive.has(plume.id)
    if (nsfw && view === "hide") continue
    const veiled = nsfw && view === "veil"
    out.push({
      id: s.id,
      box: s.recipientId === viewer ? "received" : "sent",
      createdAt: s.createdAt,
      from,
      to,
      // The word travels with the plume: it can say as much as the title.
      message: veiled ? null : s.message ?? null,
      reaction: s.reaction ?? null,
      reactedAt: s.reactedAt ?? null,
      keptBookmarkId: s.recipientId === viewer && s.keptBookmarkId && kept.has(s.keptBookmarkId) ? s.keptBookmarkId : null,
      available: !!plume,
      nsfw,
      veiled,
      moderationId: s.senderId === viewer ? s.moderationId ?? null : null,
      plume: plume ? (veiled ? veiledFace(plume) : plume) : null,
    })
  }
  return out
}

/** One share as `viewer` sees it, or null. */
export async function viewShare(viewer: string, share: BookmarkShare, view: NsfwView): Promise<ShareView | null> {
  return (await viewShares(viewer, [share], view))[0] ?? null
}

/** Whether `userId` may see plume `bookmarkId` through a share they received (for its veiled image). */
export async function receivedPlume(userId: string, bookmarkId: string): Promise<boolean> {
  const db = await getDB()
  const shares = await db.getRepository(BookmarkShareEntity).find({ where: { bookmarkId, recipientId: userId, moderationId: IsNull() }, select: { senderId: true } })
  for (const s of shares) if (await areFriends(userId, s.senderId)) return true
  return false
}

export const REACTIONS = ["heart", "thanks"] as const
export type Reaction = (typeof REACTIONS)[number]
