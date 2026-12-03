import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { TagEntity } from "@/lib/entities/tag.entity"
import { excludeNsfw, resolveNsfwView } from "@/lib/nsfw"
import { nextColor } from "@/lib/utils"
import { NextResponse } from "next/server"

export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { searchParams } = new URL(request.url)
  // `manage=1` is how the settings and lens editors ask for the full list: you
  // can't mark a tag NSFW if flagging it makes it vanish from the picker.
  const forManagement = searchParams.get("manage") === "1"
  const view = forManagement ? "show" : await resolveNsfwView(user.id, searchParams)
  // Veiled: the plumes count (they are on screen, blurred), but a sensitive
  // tag's name cannot be blurred, so the tag itself is left out of the list.
  const includeNsfw = view !== "hide"

  const db = await getDB()
  const tags = await db.getRepository(TagEntity).find({
    where: view === "show" ? { userId: user.id } : { userId: user.id, nsfw: false },
    order: { name: "ASC" },
  })

  // One grouped query instead of a COUNT per tag
  const countQb = db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .innerJoin("b.tags", "tag")
    .where("b.userId = :userId", { userId: user.id })
    .select("tag.id", "tagId")
    .addSelect("COUNT(DISTINCT b.id)", "count")
    .groupBy("tag.id")

  // Counts must reflect what's actually reachable, or a visible tag advertises
  // bookmarks you can't open.
  if (!includeNsfw) excludeNsfw(countQb, "b")

  const counts = await countQb.getRawMany<{ tagId: string; count: string }>()

  const countByTag = new Map(counts.map((r) => [r.tagId, Number(r.count)]))

  return NextResponse.json(tags.map((t) => ({ ...t, bookmarkCount: countByTag.get(t.id) ?? 0 })))
}

export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { name } = await request.json()
  if (!name) return NextResponse.json({ error: "Name required" }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(TagEntity)

  const existing = await repo.find({ where: { userId: user.id }, select: { color: true } as never })
  const color = nextColor(existing.map((t: { color: string }) => t.color))

  let tag = await repo.findOne({ where: { name, userId: user.id } })
  if (!tag) {
    tag = repo.create({ userId: user.id, name, color })
    await repo.save(tag)
  }

  return NextResponse.json(tag, { status: 201 })
}
