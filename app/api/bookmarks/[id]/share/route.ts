import { NextResponse } from "next/server"
import { In } from "typeorm"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { NotificationEntity } from "@/lib/entities/notification.entity"
import { BookmarkShareEntity } from "@/lib/entities/social.entity"
import { UserEntity } from "@/lib/entities/user.entity"
import { notify } from "@/lib/notifications"
import { sensitiveIds } from "@/lib/nsfw"
import { currentUser, unauthorized } from "@/lib/session"
import { friendIds, publicUser } from "@/lib/social"

type Params = { params: Promise<{ id: string }> }
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 })
const MESSAGE_MAX = 280
const RECIPIENTS_MAX = 50

/** One of my plumes, or null. */
async function myPlume(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const db = await getDB()
  return db.getRepository(BookmarkEntity).findOne({ where: { id, userId }, select: { id: true, userId: true } })
}

/**
 * Before sharing: whether the plume is sensitive (the sheet warns before it
 * goes), and the friends it is already shared with.
 */
export async function GET(_request: Request, { params }: Params) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { id } = await params
  const plume = await myPlume(user.id, id)
  if (!plume) return notFound()
  const db = await getDB()
  const friends = new Set(await friendIds(user.id))
  const shares = (await db.getRepository(BookmarkShareEntity).find({ where: { bookmarkId: id, senderId: user.id } })).filter((s) => friends.has(s.recipientId))
  const people = shares.length ? await db.getRepository(UserEntity).find({ where: { id: In(shares.map((s) => s.recipientId)) } }) : []
  return NextResponse.json({
    sensitive: (await sensitiveIds([id])).has(id),
    sharedWith: shares
      .map((s) => {
        const u = people.find((p) => p.id === s.recipientId)
        return u ? { ...publicUser(u), sharedAt: s.createdAt } : null
      })
      .filter(Boolean),
  })
}

/**
 * Send one of my plumes to friends: `{ recipientIds: [...], message?,
 * confirmSensitive? }`. Every recipient must be an accepted friend (not me):
 * one that is not refuses the whole request, nothing is sent.
 *
 * A sensitive plume (an NSFW tag or collection of mine) goes only with
 * `confirmSensitive: true`: the 409 that asks for it is how every client gets
 * to warn before sending. The friend then sees it as their own NSFW setting
 * allows (lib/shares.ts).
 *
 * Sending it again to someone who already has it refreshes that share (new
 * word, back to the top of their « Reçues », a new notification) instead of
 * making a second one.
 */
export async function POST(request: Request, { params }: Params) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { id } = await params
  const plume = await myPlume(user.id, id)
  if (!plume) return notFound()

  const body = await request.json().catch(() => ({}))
  const ids: unknown = body?.recipientIds
  if (!Array.isArray(ids) || !ids.length || !ids.every((x) => typeof x === "string")) {
    return NextResponse.json({ error: "Choisis au moins un ami." }, { status: 400 })
  }
  const recipients = [...new Set(ids as string[])]
  if (recipients.length > RECIPIENTS_MAX) return NextResponse.json({ error: `${RECIPIENTS_MAX} amis au plus à la fois.` }, { status: 400 })
  if (recipients.includes(user.id)) return NextResponse.json({ error: "On ne se partage pas une plume à soi-même." }, { status: 400 })
  const friends = new Set(await friendIds(user.id))
  if (!recipients.every((r) => friends.has(r))) {
    return NextResponse.json({ error: "On ne partage une plume qu'avec un ami." }, { status: 400 })
  }
  const message = typeof body?.message === "string" ? body.message.trim().slice(0, MESSAGE_MAX) || null : null

  if ((await sensitiveIds([id])).has(id) && body?.confirmSensitive !== true) {
    return NextResponse.json(
      { error: "Cette plume est marquée sensible. Confirme pour la partager quand même.", sensitive: true },
      { status: 409 }
    )
  }

  const db = await getDB()
  const repo = db.getRepository(BookmarkShareEntity)
  const notifications = db.getRepository(NotificationEntity)
  const sent: string[] = []
  for (const recipientId of recipients) {
    const existing = await repo.findOne({ where: { bookmarkId: id, recipientId } })
    let shareId: string
    if (existing) {
      await repo.update({ id: existing.id }, { senderId: user.id, message, createdAt: new Date(), reaction: null, reactedAt: null })
      // The earlier notifications about it would repeat the new one.
      await notifications.delete({ shareId: existing.id })
      shareId = existing.id
    } else {
      shareId = (await repo.save(repo.create({ bookmarkId: id, senderId: user.id, recipientId, message }))).id
    }
    await notify(recipientId, "share", { actorId: user.id, shareId })
    sent.push(shareId)
  }
  return NextResponse.json({ sent: sent.length, shareIds: sent }, { status: 201 })
}
