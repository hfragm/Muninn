import { currentUser, unauthorized } from "@/lib/session"
import { parseIcon } from "@/lib/icons"
import { getDB } from "@/lib/db"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { forgetWallPlaylist } from "@/lib/wall"
import { PIN_REQUIRED } from "@/lib/nsfw"
import { mayLoosen } from "@/lib/nsfw-lock"
import { NextResponse } from "next/server"

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const { name, icon, nsfw, visibility } = await request.json()

  const db = await getDB()
  const repo = db.getRepository(CollectionEntity)
  const collection = await repo.findOne({ where: { id, userId: user.id } })
  if (!collection) return NextResponse.json({ error: "Not found" }, { status: 404 })

  if (typeof name === "string" && name.length > 0) collection.name = name
  if (icon !== undefined) {
    const parsed = parseIcon(icon)
    if (parsed !== undefined) collection.icon = parsed
  }
  // Unmarking is for someone who may see what it hides (lib/nsfw-lock.ts).
  if (nsfw === false && collection.nsfw && !(await mayLoosen(user.id))) return NextResponse.json(PIN_REQUIRED, { status: 403 })
  if (typeof nsfw === "boolean") collection.nsfw = nsfw
  if (visibility === "private" || visibility === "friends" || visibility === "public") collection.visibility = visibility
  await repo.save(collection)
  // The wall's cached playlist depends on NSFW flags.
  forgetWallPlaylist(user.id)
  return NextResponse.json(collection)
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  // Nothing deleted means not found: an id that never existed, one already
  // deleted (another tab, the phone), or one from another account (the userId
  // filter matches nothing). « success » for those told the client a lie. A
  // malformed id would make Postgres throw: it cannot exist either.
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const db = await getDB()
  // Deleting a sensitive one would bring its plumes out in clear: like unmarking it.
  if ((await db.getRepository(CollectionEntity).existsBy({ id, userId: user.id, nsfw: true })) && !(await mayLoosen(user.id))) {
    return NextResponse.json(PIN_REQUIRED, { status: 403 })
  }
  const result = await db.getRepository(CollectionEntity).delete({ id, userId: user.id })
  if (!result.affected) return NextResponse.json({ error: "Not found" }, { status: 404 })
  forgetWallPlaylist(user.id)
  return NextResponse.json({ success: true })
}
