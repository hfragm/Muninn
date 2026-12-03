import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { WallProgramEntity } from "@/lib/entities/wall-program.entity"
import { describeWallSchedule, isProgramScheduledNow, parseWallProgramInput } from "@/lib/wall"
import { NextResponse } from "next/server"

export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()

  const db = await getDB()
  const programs = await db
    .getRepository(WallProgramEntity)
    .find({ where: { userId: user.id }, order: { position: "ASC", name: "ASC" } })

  const now = new Date()

  // The editor shows which programme is live, so an overlap that never fires is
  // visible rather than something you discover from the screen in the hallway.
  return NextResponse.json(
    programs.map((p) => ({
      ...p,
      scheduleLabel: describeWallSchedule(p),
      activeNow: isProgramScheduledNow(p, now),
    }))
  )
}

export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const input = parseWallProgramInput(await request.json())
  if (!input.name) return NextResponse.json({ error: "Name required" }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(WallProgramEntity)

  // Two programmes with one name cannot be told apart in the editor, and which
  // of them is live becomes a guess. Unique per account, as lenses already are.
  if (await repo.existsBy({ name: input.name, userId: user.id })) {
    return NextResponse.json({ error: "Un programme porte déjà ce nom" }, { status: 409 })
  }

  const program = repo.create({ ...input, userId: user.id })
  await repo.save(program)

  return NextResponse.json(program, { status: 201 })
}
