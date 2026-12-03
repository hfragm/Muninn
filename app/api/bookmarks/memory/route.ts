import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { excludeNsfw, ownBookmarksReachNsfw, resolveNsfwView, veilOne } from "@/lib/nsfw"
import { NextResponse } from "next/server"

/**
 * One memory for the home page's header: a plume saved on this very day in
 * an earlier year (and how many there are), otherwise a random plume at
 * least a month old. Only what the card shows is sent, plus the tags and
 * collections that tell the page whether to veil it.
 */
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { searchParams } = new URL(request.url)
  const view = await resolveNsfwView(user.id, searchParams)
  // Up to three gated queries, all over this account's own plumes: skip the
  // filter when it has nothing to remove (see ownBookmarksReachNsfw).
  const gated = view === "hide" && (await ownBookmarksReachNsfw(user.id, searchParams))
  const repo = (await getDB()).getRepository(BookmarkEntity)

  const base = () => {
    const qb = repo
      .createQueryBuilder("b")
      .leftJoin("b.tags", "tag")
      .leftJoin("b.collections", "col")
      .select(["b.id", "b.title", "b.image", "b.url", "b.type", "b.createdAt", "tag.name", "tag.nsfw", "col.id", "col.nsfw"])
      .where("b.userId = :userId", { userId: user.id })
    if (gated) excludeNsfw(qb, "b")
    return qb
  }

  const now = new Date()
  const sameDay = base()
    .andWhere('EXTRACT(MONTH FROM b."createdAt") = :m AND EXTRACT(DAY FROM b."createdAt") = :d AND EXTRACT(YEAR FROM b."createdAt") < :y', {
      m: now.getMonth() + 1,
      d: now.getDate(),
      y: now.getFullYear(),
    })
    .orderBy("b.createdAt", "DESC")
  const onThisDay = await sameDay.getMany()
  if (onThisDay.length) {
    const pick = onThisDay.find((b) => b.image) ?? onThisDay[0]
    return NextResponse.json({ kind: "onThisDay", count: onThisDay.length, bookmark: await veilOne(pick, view) })
  }

  // A random older plume: ids first (cheap), then the one picked.
  const monthAgo = new Date(Date.now() - 30 * 86400000)
  const ids = await base().select("b.id").andWhere("b.createdAt < :cut", { cut: monthAgo }).getMany()
  if (!ids.length) return NextResponse.json({ kind: "none" })
  const id = ids[Math.floor(Math.random() * ids.length)].id
  const bookmark = await base().andWhere("b.id = :id", { id }).getOne()
  return NextResponse.json({ kind: "random", count: 1, bookmark: await veilOne(bookmark, view) })
}
