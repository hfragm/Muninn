import { getDB } from "@/lib/db"
import { FriendshipEntity } from "@/lib/entities/social.entity"
import { UserEntity } from "@/lib/entities/user.entity"
import { currentUser, unauthorized } from "@/lib/session"
import { blockedEither, publicUser, relationTo } from "@/lib/social"
import { hasBlocked } from "@/lib/blocks"
import { notify, settleFriendRequest } from "@/lib/notifications"
import { In } from "typeorm"
import { NextResponse } from "next/server"

/** Friends, requests received and requests sent, each with the other person's public face. */
export async function GET() {
  const me = await currentUser()
  if (!me) return unauthorized()
  const db = await getDB()
  const rows = await db.getRepository(FriendshipEntity).find({ where: [{ requesterId: me.id }, { addresseeId: me.id }], order: { createdAt: "DESC" } })
  const otherId = (r: (typeof rows)[number]) => (r.requesterId === me.id ? r.addresseeId : r.requesterId)
  const people = rows.length ? await db.getRepository(UserEntity).find({ where: { id: In(rows.map(otherId)) } }) : []
  const face = (r: (typeof rows)[number]) => {
    const u = people.find((p) => p.id === otherId(r))
    return u ? { friendshipId: r.id, since: r.respondedAt ?? r.createdAt, ...publicUser(u) } : null
  }
  const pick = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).map(face).filter(Boolean)
  return NextResponse.json({
    friends: pick((r) => r.status === "accepted"),
    incoming: pick((r) => r.status === "pending" && r.addresseeId === me.id),
    outgoing: pick((r) => r.status === "pending" && r.requesterId === me.id),
  })
}

/**
 * Ask someone to be friends: `{ username }`, the exact handle. If they had
 * already asked you, this accepts their request instead.
 */
export async function POST(request: Request) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const body = await request.json().catch(() => ({}))
  const handle = typeof body.username === "string" ? body.username.trim().replace(/^@/, "").toLowerCase() : ""
  if (!handle) return NextResponse.json({ error: "Indique un nom d'utilisateur." }, { status: 400 })

  const db = await getDB()
  const other = await db.getRepository(UserEntity).findOne({ where: { username: handle } })
  if (!other) return NextResponse.json({ error: "Aucun compte ne porte ce nom." }, { status: 404 })
  if (other.id === me.id) return NextResponse.json({ error: "C'est toi !" }, { status: 400 })
  if (await blockedEither(me.id, other.id)) {
    // Blocked by them: the same answer as for a name nobody has, so it is not told.
    if (!(await hasBlocked(me.id, other.id))) return NextResponse.json({ error: "Aucun compte ne porte ce nom." }, { status: 404 })
    return NextResponse.json({ error: "Tu as bloqué ce compte. Débloque-le d'abord (Réglages, Comptes bloqués)." }, { status: 409 })
  }

  const repo = db.getRepository(FriendshipEntity)
  const { relation, friendshipId } = await relationTo(me.id, other.id)
  if (relation === "friends") return NextResponse.json({ status: "friends" })
  if (relation === "outgoing") return NextResponse.json({ status: "outgoing" })
  if (relation === "incoming") {
    await repo.update({ id: friendshipId! }, { status: "accepted", respondedAt: new Date() })
    await settleFriendRequest(me.id, friendshipId!)
    await notify(other.id, "friend_accepted", { actorId: me.id, friendshipId })
    return NextResponse.json({ status: "friends" })
  }
  const request_ = await repo.save(repo.create({ requesterId: me.id, addresseeId: other.id, status: "pending" }))
  await notify(other.id, "friend_request", { actorId: me.id, friendshipId: request_.id })
  return NextResponse.json({ status: "outgoing" }, { status: 201 })
}
