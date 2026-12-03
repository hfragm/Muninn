import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { excludeNsfw, ownBookmarksReachNsfw, resolveNsfwView, veilBookmarks, veilOne } from "@/lib/nsfw"
import { NextResponse } from "next/server"

/**
 * One plume at random, plus whatever was saved on this date in earlier years.
 *
 * This used to load the whole library, with tags and collections joined (so
 * the cross product of both), to pick one row and filter the rest in
 * JavaScript; every « Suivant », on the web and on the phone, paid for all of
 * it. Both questions are things the database answers directly: "one random
 * row, preferring older ones" is an ORDER BY, "same day, earlier year" a WHERE.
 */

/** `exclude` comes from the client and now reaches a uuid comparison in SQL. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { searchParams } = new URL(request.url)
  // Not a uuid cannot be any plume's id, so it excludes nothing — which is
  // what the old in-memory `b.id !== excludeId` did with it. Passed to
  // Postgres it would be a type error, a 500.
  const raw = searchParams.get("exclude") ?? ""
  const excludeId = UUID.test(raw) ? raw : null

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)

  const view = await resolveNsfwView(user.id, searchParams)
  // Up to three gated queries over this account's own plumes: skip the filter
  // when it has nothing to remove (see ownBookmarksReachNsfw).
  const gated = view === "hide" && (await ownBookmarksReachNsfw(user.id, searchParams))

  const mine = () => {
    const qb = repo.createQueryBuilder("b").where("b.userId = :userId", { userId: user.id })
    if (gated) excludeNsfw(qb, "b")
    return qb
  }

  // Prefer bookmarks older than 14 days, fall back to any. The preference is
  // the leading ORDER BY term: false sorts before true, so DESC puts every old
  // plume ahead of every recent one and random() shuffles within the group
  // reached. With nothing old enough the whole library is one group, which is
  // what the old "fallback to any" did.
  const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
  const chooser = mine()
    .select("b.id", "id")
    .orderBy(`("b"."createdAt" < :cutoff)`, "DESC")
    .addOrderBy("random()")
    .setParameter("cutoff", cutoff)
    .limit(1)
  if (excludeId) chooser.andWhere("b.id != :excludeId", { excludeId })

  let chosen = await chooser.getRawOne<{ id: string }>()
  // Only when the excluded plume is the only one: the old code then fell back
  // to the oldest plume, excluded or not.
  if (!chosen) chosen = await mine().select("b.id", "id").orderBy("b.createdAt", "ASC").limit(1).getRawOne<{ id: string }>()
  if (!chosen) return NextResponse.json({ bookmark: null, onThisDay: [] })

  // Tags and collections, as before: the phone shows them.
  const withRelations = () => mine().leftJoinAndSelect("b.tags", "tag").leftJoinAndSelect("b.collections", "col")

  // "On this day": same month and day in earlier years. EXTRACT reads the
  // stored wall clock, the same value getMonth()/getDate() read off the Date
  // the driver builds from it (and the same rule as /api/bookmarks/memory).
  const now = new Date()
  const [bookmark, onThisDay] = await Promise.all([
    withRelations().andWhere("b.id = :chosenId", { chosenId: chosen.id }).getOne(),
    withRelations()
      .andWhere(`EXTRACT(MONTH FROM "b"."createdAt") = :month`, { month: now.getMonth() + 1 })
      .andWhere(`EXTRACT(DAY FROM "b"."createdAt") = :day`, { day: now.getDate() })
      .andWhere(`EXTRACT(YEAR FROM "b"."createdAt") < :year`, { year: now.getFullYear() })
      .andWhere("b.id != :chosenId", { chosenId: chosen.id })
      // Oldest first, as before; the id breaks ties between plumes imported
      // with the same timestamp, so the strip doesn't reshuffle between calls.
      .orderBy("b.createdAt", "ASC")
      .addOrderBy("b.id", "ASC")
      .getMany(),
  ])

  if (!bookmark) return NextResponse.json({ bookmark: null, onThisDay: [] })
  return NextResponse.json({ bookmark: await veilOne(bookmark, view), onThisDay: await veilBookmarks(onThisDay, view) })
}
