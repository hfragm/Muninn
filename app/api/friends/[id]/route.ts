import { getDB } from "@/lib/db"
import { FriendshipEntity } from "@/lib/entities/social.entity"
import { currentUser, unauthorized } from "@/lib/session"
import { closeShares } from "@/lib/social"
import { notify, settleFriendRequest } from "@/lib/notifications"
import { NextResponse } from "next/server"

const notFound = () => NextResponse.json({ error: "Introuvable." }, { status: 404 })

/** Answer a request received: `{ action: "accept" | "decline" }`. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const { id } = await params
  const { action } = await request.json().catch(() => ({}))
  const db = await getDB()
  const repo = db.getRepository(FriendshipEntity)
  const row = await repo.findOne({ where: { id, addresseeId: me.id, status: "pending" } }).catch(() => null)
  if (!row) return notFound()
  if (action === "accept") {
    await repo.update({ id }, { status: "accepted", respondedAt: new Date() })
    await settleFriendRequest(me.id, id)
    await notify(row.requesterId, "friend_accepted", { actorId: me.id, friendshipId: id })
    return NextResponse.json({ status: "friends" })
  }
  if (action === "decline") {
    await repo.delete({ id })
    return NextResponse.json({ status: "none" })
  }
  return NextResponse.json({ error: "action : accept ou decline." }, { status: 400 })
}

/**
 * Cancel a request sent, or end a friendship. Lists shared between the two
 * close with it. The notifications about the request go with its row
 * (foreign key), those about the lists with closeShares.
 */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const { id } = await params
  const db = await getDB()
  const repo = db.getRepository(FriendshipEntity)
  const row = await repo.findOne({ where: [{ id, requesterId: me.id }, { id, addresseeId: me.id }] }).catch(() => null)
  if (!row) return notFound()
  await repo.delete({ id })
  await closeShares(row.requesterId, row.addresseeId)
  return NextResponse.json({ status: "none" })
}
