import { currentUser, unauthorized } from "@/lib/session"
import { parseIcon } from "@/lib/icons"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { excludeNsfw, resolveNsfwView, sensitiveIds, veilImageUrl, VEILED_COLLECTION } from "@/lib/nsfw"
import { NextResponse } from "next/server"

export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { searchParams } = new URL(request.url)
  // `manage=1`: editors need the full list. You can't add a bookmark to a private
  // collection, or mark one NSFW, if flagging it removes it from the picker.
  const forManagement = searchParams.get("manage") === "1"
  // The editors' full list is in clear; otherwise hidden, veiled or shown.
  const view = forManagement ? "show" : await resolveNsfwView(user.id, searchParams)
  const includeNsfw = view !== "hide"
  const veil = view === "veil"

  const db = await getDB()
  const collections = await db.getRepository(CollectionEntity).find({
    // An NSFW collection disappears entirely, name included — leaving "Private (42)"
    // on screen defeats the point.
    where: includeNsfw ? { userId: user.id } : { userId: user.id, nsfw: false },
    order: { position: "ASC", createdAt: "ASC" },
  })

  if (collections.length === 0) return NextResponse.json([])

  // One grouped pass instead of a query per collection. Covers come from the
  // newest visible bookmark that has an image, so a hidden bookmark can never
  // supply the cover art for a visible collection.
  const qb = db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .innerJoin("b.collections", "col")
    .select("col.id", "colId")
    .addSelect("b.id", "bookmarkId")
    .addSelect("b.image", "image")
    .addSelect("b.createdAt", "createdAt")
    .where("col.id IN (:...ids)", { ids: collections.map((c) => c.id) })
    .orderBy("b.createdAt", "DESC")

  if (!includeNsfw) excludeNsfw(qb, "b")

  const rows = await qb.getRawMany<{ colId: string; bookmarkId: string; image: string | null; createdAt: Date }>()
  // In « Voilé » the previews include sensitive plumes: say which, so the phone blurs them.
  const sensitive = includeNsfw ? await sensitiveIds([...new Set(rows.filter((r) => r.image).map((r) => r.bookmarkId))]) : new Set<string>()

  const counts = new Map<string, number>()
  const covers = new Map<string, string>()
  // The phone draws each collection as a folder with its three newest
  // images fanned inside, and the date of the last addition under its name.
  const previews = new Map<string, string[]>()
  const previewsNsfw = new Map<string, boolean[]>()
  const coverNsfw = new Map<string, boolean>()
  const lastAdded = new Map<string, Date>()
  // Veiled: a sensitive plume's picture travels only as its blurred stand-in.
  const shown = (row: { bookmarkId: string; image: string | null }) =>
    veil && sensitive.has(row.bookmarkId) ? veilImageUrl(row.bookmarkId) : row.image!
  for (const row of rows) {
    counts.set(row.colId, (counts.get(row.colId) ?? 0) + 1)
    if (!lastAdded.has(row.colId)) lastAdded.set(row.colId, row.createdAt)
    if (row.image && !covers.has(row.colId)) {
      covers.set(row.colId, shown(row))
      coverNsfw.set(row.colId, sensitive.has(row.bookmarkId))
    }
    if (row.image) {
      const list = previews.get(row.colId) ?? []
      if (list.length < 3) {
        previews.set(row.colId, [...list, shown(row)])
        previewsNsfw.set(row.colId, [...(previewsNsfw.get(row.colId) ?? []), sensitive.has(row.bookmarkId)])
      }
    }
  }

  return NextResponse.json(
    collections.map((c) => ({
      ...c,
      // A name cannot be blurred: a sensitive collection keeps its place in
      // the veiled view, not its name. The edit sheets only send a name the
      // person actually typed, so this placeholder is never saved over it.
      ...(veil && c.nsfw ? { name: VEILED_COLLECTION, veiled: true } : {}),
      bookmarkCount: counts.get(c.id) ?? 0,
      coverImage: covers.get(c.id) ?? null,
      previewImages: previews.get(c.id) ?? [],
      previewNsfw: previewsNsfw.get(c.id) ?? [],
      coverNsfw: coverNsfw.get(c.id) ?? false,
      lastAddedAt: lastAdded.get(c.id) ?? null,
    }))
  )
}

export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { name, icon } = await request.json()
  if (!name) return NextResponse.json({ error: "Name required" }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(CollectionEntity)
  // A new folder goes last.
  const last = await repo.find({ where: { userId: user.id }, order: { position: "DESC" }, take: 1 })
  const collection = repo.create({ userId: user.id, name, icon: parseIcon(icon) ?? null, position: (last[0]?.position ?? -1) + 1 })
  await repo.save(collection)

  return NextResponse.json(collection, { status: 201 })
}
