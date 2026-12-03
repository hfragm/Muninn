import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { LensEntity } from "@/lib/entities/lens.entity"
import { parseLensInput } from "@/lib/lenses"
import { getSetting, setSettings } from "@/lib/settings"
import { NextResponse } from "next/server"

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const input = parseLensInput(await request.json())
  if (!input.name) return NextResponse.json({ error: "Name required" }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(LensEntity)
  const lens = await repo.findOne({ where: { id, userId: user.id } })
  if (!lens) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const clash = await repo.findOne({ where: { name: input.name, userId: user.id } })
  if (clash && clash.id !== id) {
    return NextResponse.json({ error: "Une lentille porte déjà ce nom" }, { status: 409 })
  }

  Object.assign(lens, input)
  await repo.save(lens)
  return NextResponse.json(lens)
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const db = await getDB()
  await db.getRepository(LensEntity).delete({ id, userId: user.id })

  // Deleting the active lens must return the app to the unfiltered view, not
  // leave activeLensId pointing at a row that no longer exists.
  if ((await getSetting(user.id, "activeLensId")) === id) {
    await setSettings(user.id, { activeLensId: null })
  }

  return NextResponse.json({ success: true })
}
