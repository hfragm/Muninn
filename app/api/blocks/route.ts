import { block, myBlocks } from "@/lib/blocks"
import { getDB } from "@/lib/db"
import { UserEntity } from "@/lib/entities/user.entity"
import { currentUser, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/** The accounts I blocked (Réglages, Comptes bloqués). */
export async function GET() {
  const me = await currentUser()
  if (!me) return unauthorized()
  return NextResponse.json(await myBlocks(me.id))
}

/**
 * Block an account: `{ username }` or `{ userId }`. Ends a friendship or a
 * request between us and closes what we shared (lib/blocks.ts). The other
 * account is not told.
 */
export async function POST(request: Request) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const body = await request.json().catch(() => ({}))
  const db = await getDB()
  const repo = db.getRepository(UserEntity)
  const handle = typeof body.username === "string" ? body.username.trim().replace(/^@/, "").toLowerCase() : ""
  const id = typeof body.userId === "string" && /^[0-9a-f-]{36}$/i.test(body.userId) ? body.userId : ""
  const other = handle ? await repo.findOne({ where: { username: handle } }) : id ? await repo.findOne({ where: { id } }) : null
  if (!other) return NextResponse.json({ error: "Aucun compte ne porte ce nom." }, { status: 404 })
  if (other.id === me.id) return NextResponse.json({ error: "On ne se bloque pas soi-même." }, { status: 400 })
  await block(me.id, other.id)
  return NextResponse.json({ blocked: true }, { status: 201 })
}
