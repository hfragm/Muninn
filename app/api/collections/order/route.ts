import { NextResponse } from "next/server"
import { getDB } from "@/lib/db"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { currentUser, unauthorized } from "@/lib/session"

/**
 * Reorder my collections: `{ ids }` in the new order. Only my own are moved; ids that
 * are not mine are ignored, and any of mine left out keep their place.
 */
export async function PUT(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { ids } = await request.json().catch(() => ({}))
  if (!Array.isArray(ids) || !ids.every((i) => typeof i === "string")) {
    return NextResponse.json({ error: "ids required" }, { status: 400 })
  }
  const db = await getDB()
  await db.transaction(async (m) => {
    const repo = m.getRepository(CollectionEntity)
    const mine = await repo.find({ where: { userId: user.id }, order: { position: "ASC", createdAt: "ASC" } })
    const known = new Set(mine.map((x) => x.id))
    const wanted = (ids as string[]).filter((i, n, a) => known.has(i) && a.indexOf(i) === n)
    // The ones sent take, in the new order, the slots they held; the others
    // (hidden NSFW folders, say) stay exactly where they were.
    const queue = [...wanted]
    const order = mine.map((x) => (wanted.includes(x.id) ? queue.shift()! : x.id))
    for (const [position, id] of order.entries()) {
      await repo.update({ id, userId: user.id }, { position })
    }
  })
  return NextResponse.json({ ok: true })
}
