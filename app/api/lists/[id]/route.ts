import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { ListEntity } from "@/lib/entities/list.entity"
import { UserEntity } from "@/lib/entities/user.entity"
import { listAccess, publicUser } from "@/lib/social"
import { hiddenBecause } from "@/lib/moderation"
import { parseIcon } from "@/lib/icons"
import { parseTone } from "@/lib/list-tones"
import { NextResponse } from "next/server"

/** One list, with what the caller may do with it (`role`) and, when it isn't theirs, its owner. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { id } = await params
  const access = await listAccess(user.id, id)
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const { userId, moderationId, ...list } = access.list
  const db = await getDB()
  const owner = access.role === "owner" || !userId ? null : await db.getRepository(UserEntity).findOne({ where: { id: userId } })
  // Hidden by a moderator: only its owner reaches it, and sees why.
  const moderation = access.role === "owner" ? await hiddenBecause(moderationId) : null
  return NextResponse.json({ ...list, role: access.role, owner: owner ? publicUser(owner) : null, moderation })
}

/** Rename, re-icon, change the done word or the position. Only the keys sent change. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const { name, icon, doneLabel, position, visibility, color } = await request.json()
  const db = await getDB()
  const repo = db.getRepository(ListEntity)
  const list = await repo.findOne({ where: { id, userId: user.id } })
  if (!list) return NextResponse.json({ error: "Not found" }, { status: 404 })

  if (typeof name === "string" && name.trim()) list.name = name.trim().slice(0, 60)
  if (icon === null || icon === "") list.icon = null
  else if (icon !== undefined) {
    const parsed = parseIcon(icon)
    if (parsed !== undefined) list.icon = parsed
  }
  if (typeof doneLabel === "string" && doneLabel.trim()) list.doneLabel = doneLabel.trim().slice(0, 30)
  if (Number.isInteger(position)) list.position = position
  const tone = parseTone(color)
  if (color !== undefined && tone !== undefined) list.color = tone
  if (visibility === "private" || visibility === "friends" || visibility === "public") list.visibility = visibility
  await repo.save(list)
  return NextResponse.json(list)
}

/** Delete a list and its entries. The bookmarks themselves are kept. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const db = await getDB()
  // Only the owner deletes a list; anyone else gets the same answer as for a list that doesn't exist.
  const result = await db.getRepository(ListEntity).delete({ id, userId: user.id })
  if (!result.affected) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ success: true })
}
