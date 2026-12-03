import { NextResponse } from "next/server"
import { getDB } from "@/lib/db"
import { NotificationEntity } from "@/lib/entities/notification.entity"
import { BookmarkShareEntity } from "@/lib/entities/social.entity"
import { notify } from "@/lib/notifications"
import { currentUser, unauthorized } from "@/lib/session"
import { REACTIONS, shareAccess, type Reaction } from "@/lib/shares"

/**
 * The recipient answers a share: `{ reaction: "heart" | "thanks" }`, or
 * `null` to take it back. The sender is notified once per share: changing
 * the answer updates that notification (unread again) instead of piling up.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { id } = await params
  const access = await shareAccess(user.id, id)
  if (!access || access.role !== "recipient") return NextResponse.json({ error: "Not found" }, { status: 404 })
  const body = await request.json().catch(() => ({}))
  const reaction: Reaction | null = body?.reaction === null ? null : REACTIONS.includes(body?.reaction) ? body.reaction : undefined!
  if (reaction === undefined) return NextResponse.json({ error: "reaction : heart, thanks ou null." }, { status: 400 })

  const db = await getDB()
  await db.getRepository(BookmarkShareEntity).update({ id }, { reaction, reactedAt: reaction ? new Date() : null })
  const notifications = db.getRepository(NotificationEntity)
  const sender = access.share.senderId
  if (!reaction) await notifications.delete({ userId: sender, shareId: id, type: "share_reaction" })
  else {
    const existing = await notifications.findOne({ where: { userId: sender, shareId: id, type: "share_reaction" } })
    if (existing) await notifications.update({ id: existing.id }, { readAt: null, updatedAt: new Date() })
    else await notify(sender, "share_reaction", { actorId: user.id, shareId: id })
  }
  return NextResponse.json({ reaction })
}
