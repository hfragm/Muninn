import { In } from "typeorm"
import { getDB } from "./db"
import { ListEntity, type List } from "./entities/list.entity"
import { BookmarkShareEntity, FriendshipEntity, ListShareEntity } from "./entities/social.entity"
import { BlockEntity } from "./entities/moderation.entity"
import { NotificationEntity } from "./entities/notification.entity"
import { UserEntity, type User } from "./entities/user.entity"
import { isRestricted } from "./standing"

/**
 * Friends and access to lists: every rule of the social layer in one place,
 * so the routes only ask questions.
 */

export type Relation = "self" | "friends" | "outgoing" | "incoming" | "none"

/** What `me` is to `other`: a friend, a pending request either way, or nothing. */
export async function relationTo(me: string, other: string): Promise<{ relation: Relation; friendshipId: string | null }> {
  if (me === other) return { relation: "self", friendshipId: null }
  const db = await getDB()
  const row = await db.getRepository(FriendshipEntity).findOne({
    where: [
      { requesterId: me, addresseeId: other },
      { requesterId: other, addresseeId: me },
    ],
  })
  if (!row) return { relation: "none", friendshipId: null }
  if (row.status === "accepted") return { relation: "friends", friendshipId: row.id }
  return { relation: row.requesterId === me ? "outgoing" : "incoming", friendshipId: row.id }
}

export async function areFriends(a: string, b: string): Promise<boolean> {
  return (await relationTo(a, b)).relation === "friends"
}

/** Ids of every accepted friend of `userId`. */
export async function friendIds(userId: string): Promise<string[]> {
  const db = await getDB()
  const rows = await db.getRepository(FriendshipEntity).find({
    where: [
      { requesterId: userId, status: "accepted" },
      { addresseeId: userId, status: "accepted" },
    ],
  })
  return rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId))
}

/** Whether either of the two blocked the other (lib/blocks.ts). */
export async function blockedEither(a: string, b: string): Promise<boolean> {
  if (a === b) return false
  const db = await getDB()
  return db.getRepository(BlockEntity).exists({
    where: [
      { blockerId: a, blockedId: b },
      { blockerId: b, blockedId: a },
    ],
  })
}

/**
 * May `viewer` see `owner`'s profile? Public to any account, friends to
 * friends, private to no one else; never between two accounts when one
 * blocked the other, nor while the owner is suspended or banned.
 */
export async function canSeeProfile(viewer: string, owner: User): Promise<boolean> {
  if (viewer === owner.id) return true
  if (isRestricted(owner)) return false
  if (await blockedEither(viewer, owner.id)) return false
  if (owner.profileVisibility === "public") return true
  if (owner.profileVisibility === "friends") return areFriends(viewer, owner.id)
  return false
}

/**
 * The public face of an account, as other people see it. A profile hidden
 * by a moderator, or an account suspended or banned, shows its handle only:
 * no photo, no display name (lib/moderation.ts).
 */
export function publicUser(u: User) {
  const masked = !!u.profileModerationId || isRestricted(u)
  return { id: u.id, username: u.username, displayName: masked ? null : u.displayName ?? null, avatar: masked ? null : u.avatar ?? null }
}

export type ListRole = "owner" | "edit" | "read"

/**
 * What `userId` may do with a list: own it, edit it (shared to edit), read
 * it (shared to read, or visible to them: public, or friends-only and they
 * are friends), or nothing (null, answered as 404 by the routes). Nothing
 * when either blocked the other, when a moderator hid the list, or while
 * its owner is suspended or banned.
 */
export async function listAccess(userId: string, listId: string): Promise<{ list: List; role: ListRole } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(listId)) return null
  const db = await getDB()
  const list = await db.getRepository(ListEntity).findOne({ where: { id: listId } })
  if (!list) return null
  if (list.userId === userId) return { list, role: "owner" }
  // Hidden by a moderator: its owner only.
  if (list.moderationId) return null
  // Blocked either way: as if the list did not exist.
  if (list.userId && (await blockedEither(userId, list.userId))) return null
  // An owner suspended or banned: their lists are out of sight meanwhile.
  if (list.userId && isRestricted(await db.getRepository(UserEntity).findOne({ where: { id: list.userId }, select: { id: true, suspendedUntil: true, bannedAt: true } }))) return null
  const share = await db.getRepository(ListShareEntity).findOne({ where: { listId, userId } })
  // A share only counts while the two are still friends.
  if (share && list.userId && (await areFriends(userId, list.userId))) return { list, role: share.permission }
  if (list.visibility === "public") return { list, role: "read" }
  if (list.visibility === "friends" && list.userId && (await areFriends(userId, list.userId))) return { list, role: "read" }
  return null
}

export const canEdit = (role: ListRole) => role === "owner" || role === "edit"

/** The lists shared with `userId` by friends, with the permission each grants. */
export async function sharedWith(userId: string): Promise<{ list: List; permission: "read" | "edit"; owner: User }[]> {
  const db = await getDB()
  const shares = await db.getRepository(ListShareEntity).find({ where: { userId } })
  if (!shares.length) return []
  const lists = await db.getRepository(ListEntity).find({ where: { id: In(shares.map((s) => s.listId)) } })
  const owners = await db.getRepository(UserEntity).find({ where: { id: In(lists.map((l) => l.userId!).filter(Boolean)) } })
  const friends = new Set(await friendIds(userId))
  return lists
    .filter((l) => l.userId && friends.has(l.userId) && !l.moderationId)
    .map((l) => ({ list: l, permission: shares.find((s) => s.listId === l.id)!.permission, owner: owners.find((o) => o.id === l.userId)! }))
    .filter((x) => x.owner && !isRestricted(x.owner))
}

/**
 * When two people stop being friends, the lists they shared with each other
 * close, and what each was told about the other's lists goes with them.
 *
 * The plumes they sent each other go too: a share is a live window on the
 * other's plume, and it closes with the friendship rather than waiting,
 * hidden, for them to become friends again. Their notifications follow
 * (foreign key). A plume already kept is the keeper's own and stays.
 */
export async function closeShares(a: string, b: string): Promise<void> {
  const db = await getDB()
  await db.getRepository(BookmarkShareEntity).delete({ senderId: a, recipientId: b })
  await db.getRepository(BookmarkShareEntity).delete({ senderId: b, recipientId: a })
  for (const [owner, other] of [
    [a, b],
    [b, a],
  ]) {
    const lists = await db.getRepository(ListEntity).find({ where: { userId: owner }, select: { id: true } })
    if (!lists.length) continue
    const listIds = lists.map((l) => l.id)
    await db.getRepository(ListShareEntity).delete({ userId: other, listId: In(listIds) })
    await db.getRepository(NotificationEntity).delete({ userId: other, listId: In(listIds) })
  }
}
