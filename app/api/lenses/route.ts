import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { LensEntity } from "@/lib/entities/lens.entity"
import { parseLensInput } from "@/lib/lenses"
import { getSetting, setSettings } from "@/lib/settings"
import { NextResponse } from "next/server"

export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()

  const db = await getDB()
  const [lenses, activeLensId] = await Promise.all([
    db.getRepository(LensEntity).find({ where: { userId: user.id }, order: { position: "ASC", name: "ASC" } }),
    getSetting(user.id, "activeLensId"),
  ])

  // An active lens that was since deleted must not leave the UI pointing at a ghost.
  const active = lenses.some((l) => l.id === activeLensId) ? activeLensId : null

  return NextResponse.json({ lenses, activeLensId: active })
}

export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const input = parseLensInput(await request.json())
  if (!input.name) return NextResponse.json({ error: "Name required" }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(LensEntity)

  if (await repo.existsBy({ name: input.name, userId: user.id })) {
    return NextResponse.json({ error: "Une lentille porte déjà ce nom" }, { status: 409 })
  }

  const lens = repo.create({ ...input, userId: user.id })
  await repo.save(lens)
  return NextResponse.json(lens, { status: 201 })
}

/** Switch the active lens. `{ activeLensId: null }` returns to the unfiltered view. */
export async function PATCH(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { activeLensId } = await request.json()

  if (activeLensId !== null && typeof activeLensId !== "string") {
    return NextResponse.json({ error: "activeLensId must be a string or null" }, { status: 400 })
  }

  if (activeLensId) {
    const db = await getDB()
    if (!(await db.getRepository(LensEntity).existsBy({ id: activeLensId, userId: user.id }))) {
      return NextResponse.json({ error: "Not found" }, { status: 404 })
    }
  }

  await setSettings(user.id, { activeLensId })
  return NextResponse.json({ activeLensId })
}
