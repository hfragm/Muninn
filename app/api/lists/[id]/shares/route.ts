import { getDB } from "@/lib/db"
import { ListShareEntity } from "@/lib/entities/social.entity"
import { UserEntity } from "@/lib/entities/user.entity"
import { currentUser, unauthorized } from "@/lib/session"
import { areFriends, listAccess, publicUser } from "@/lib/social"
import { In } from "typeorm"
import { NextResponse } from "next/server"
import { forgetListNotifications, notify } from "@/lib/notifications"

type Params = { params: Promise<{ id: string }> }
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 })

/** Who the list is open to (owner only), each with read or edit. */
export async function GET(_request: Request, { params }: Params) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { id } = await params
  const access = await listAccess(user.id, id)
  if (!access || access.role !== "owner") return notFound()
  const db = await getDB()
  const shares = await db.getRepository(ListShareEntity).find({ where: { listId: id }, order: { createdAt: "ASC" } })
  const people = shares.length ? await db.getRepository(UserEntity).find({ where: { id: In(shares.map((s) => s.userId)) } }) : []
  return NextResponse.json(
    shares
      .map((s) => {
        const u = people.find((p) => p.id === s.userId)
        return u ? { ...publicUser(u), permission: s.permission } : null
      })
      .filter(Boolean)
  )
}

/** Open the list to a friend, or change what they may do: `{ username, permission: "read" | "edit" }`. */
export async function PUT(request: Request, { params }: Params) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { id } = await params
  const access = await listAccess(user.id, id)
  if (!access || access.role !== "owner") return notFound()
  const body = await request.json().catch(() => ({}))
  const permission = body.permission === "edit" ? "edit" : "read"
  const handle = typeof body.username === "string" ? body.username.replace(/^@/, "").toLowerCase() : ""
  const db = await getDB()
  const friend = handle ? await db.getRepository(UserEntity).findOne({ where: { username: handle } }) : null
  if (!friend || !(await areFriends(user.id, friend.id))) {
    return NextResponse.json({ error: "On ne partage une liste qu'avec un ami." }, { status: 400 })
  }
  const repo = db.getRepository(ListShareEntity)
  const existing = await repo.findOne({ where: { listId: id, userId: friend.id } })
  if (existing) await repo.update({ id: existing.id }, { permission })
  else {
    await repo.save(repo.create({ listId: id, userId: friend.id, permission }))
    // Only the opening is news; a change from read to edit is not.
    await notify(friend.id, "list_shared", { actorId: user.id, listId: id })
  }
  return NextResponse.json({ ...publicUser(friend), permission })
}

/**
 * Close the list to someone: `?user=<handle>`. The owner can close it to
 * anyone; a friend it is shared with can leave it (their own handle).
 */
export async function DELETE(request: Request, { params }: Params) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { id } = await params
  const handle = (new URL(request.url).searchParams.get("user") ?? "").replace(/^@/, "").toLowerCase()
  const db = await getDB()
  const target = await db.getRepository(UserEntity).findOne({ where: { username: handle } })
  if (!target) return notFound()
  const access = await listAccess(user.id, id)
  const leaving = target.id === user.id
  if (!access || (access.role !== "owner" && !leaving)) return notFound()
  await db.getRepository(ListShareEntity).delete({ listId: id, userId: target.id })
  await forgetListNotifications(target.id, [id])
  return NextResponse.json({ success: true })
}
