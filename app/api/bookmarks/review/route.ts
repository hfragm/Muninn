import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { excludeNsfw, ownBookmarksReachNsfw, resolveNsfwView, veilBookmarks } from "@/lib/nsfw"
import { NextResponse } from "next/server"

/**
 * The pruning ritual.
 *
 * Most bookmark tools are built to make you accumulate. Self-hosted has no such
 * incentive, so this surfaces the opposite: a small batch of things you saved and
 * never came back to, with an explicit keep / drop / snooze decision.
 *
 * Deliberately capped small — a queue of 200 gets ignored, a queue of 5 gets done.
 */

const BATCH = 5

/** Ignore anything younger than this; you haven't had a fair chance to read it yet. */
const MIN_AGE_DAYS = 30

/** How long a snooze buys the bookmark. */
const SNOOZE_DAYS = 90

export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { searchParams } = new URL(request.url)
  const now = new Date()
  const cutoff = new Date(now.getTime() - MIN_AGE_DAYS * 86400_000)

  // The queue tops itself up one card at a time as you decide, so it asks for a
  // single replacement and passes the ids already on screen. Without `exclude`,
  // a decision that's still in flight could come back as a duplicate.
  const limit = Math.min(BATCH, Math.max(1, Number(searchParams.get("limit") ?? BATCH)))
  const exclude = (searchParams.get("exclude") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)

  const db = await getDB()
  const qb = db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .leftJoinAndSelect("b.tags", "tag")
    .where("b.userId = :userId", { userId: user.id })
    .andWhere("b.createdAt < :cutoff", { cutoff })
    .andWhere("b.openCount = 0")
    .andWhere("(b.reviewSnoozedUntil IS NULL OR b.reviewSnoozedUntil < :now)", { now })
    // Oldest-and-coldest first: the things most likely to be genuinely dead.
    .orderBy("b.createdAt", "ASC")
    .take(limit)

  if (exclude.length > 0) qb.andWhere("b.id NOT IN (:...exclude)", { exclude })
  const view = await resolveNsfwView(user.id, searchParams)
  // Two gated queries, both over this account's own plumes: skip the filter
  // when it has nothing to remove (see ownBookmarksReachNsfw).
  const gated = view === "hide" && (await ownBookmarksReachNsfw(user.id, searchParams))
  if (gated) excludeNsfw(qb, "b")

  // Same predicate, gated the same way — a count that includes hidden bookmarks
  // promises work the queue will never hand you.
  const countQb = db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .where("b.userId = :userId", { userId: user.id })
    .andWhere("b.createdAt < :cutoff", { cutoff })
    .andWhere("b.openCount = 0")
    .andWhere("(b.reviewSnoozedUntil IS NULL OR b.reviewSnoozedUntil < :now)", { now })
  if (gated) excludeNsfw(countQb, "b")

  const [items, totalStale] = await Promise.all([qb.getMany(), countQb.getCount()])

  return NextResponse.json({ items: await veilBookmarks(items, view), totalStale, batch: BATCH })
}

/**
 * Resolve one review decision.
 *   keep   — mark as opened, so it leaves the queue for good
 *   snooze — hide it for SNOOZE_DAYS
 * Dropping is a plain DELETE on /api/bookmarks/[id]; it is not folded in here so
 * that deletion always goes through one code path.
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id, action } = await request.json()
  if (typeof id !== "string" || !id) {
    return NextResponse.json({ error: "id required" }, { status: 400 })
  }
  if (action !== "keep" && action !== "snooze") {
    return NextResponse.json({ error: "action must be keep or snooze" }, { status: 400 })
  }

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)
  const bookmark = await repo.findOne({ where: { id, userId: user.id } })
  if (!bookmark) return NextResponse.json({ error: "Not found" }, { status: 404 })

  if (action === "keep") {
    bookmark.openCount = Math.max(1, bookmark.openCount)
    bookmark.lastOpenedAt = new Date()
    bookmark.reviewSnoozedUntil = null
  } else {
    bookmark.reviewSnoozedUntil = new Date(Date.now() + SNOOZE_DAYS * 86400_000)
  }

  await repo.save(bookmark)
  return NextResponse.json({ success: true, action })
}
