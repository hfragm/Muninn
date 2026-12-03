import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { WallProgramEntity } from "@/lib/entities/wall-program.entity"
import { parseWallProgramInput } from "@/lib/wall"
import { NextResponse } from "next/server"

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const input = parseWallProgramInput(await request.json())
  if (!input.name) return NextResponse.json({ error: "Name required" }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(WallProgramEntity)
  const program = await repo.findOne({ where: { id, userId: user.id } })
  if (!program) return NextResponse.json({ error: "Not found" }, { status: 404 })

  // Renaming onto another programme's name is a clash; keeping its own is not.
  const clash = await repo.findOne({ where: { name: input.name, userId: user.id }, select: { id: true } })
  if (clash && clash.id !== id) {
    return NextResponse.json({ error: "Un programme porte déjà ce nom" }, { status: 409 })
  }

  Object.assign(program, input)
  await repo.save(program)
  return NextResponse.json(program)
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
  const result = await db.getRepository(WallProgramEntity).delete({ id, userId: user.id })
  if (!result.affected) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ success: true })
}
