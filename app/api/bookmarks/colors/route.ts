import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity, type Bookmark } from "@/lib/entities/bookmark.entity"
import { loadImageBytesWithReason, type ImageLoadFailure } from "@/lib/image-bytes"
import { analyzeImage } from "@/lib/image-analysis"
import { NextResponse } from "next/server"
import type { Repository } from "typeorm"

/**
 * Colour-fingerprint coverage, and an in-app way to fill the gaps.
 *
 * Bookmarks saved before colour navigation existed have a NULL colorHue, and the
 * hue filter necessarily excludes them — which looked like "you have no
 * bookmarks". The UI needs to know the difference between "nothing matches this
 * colour" and "nothing has been analysed yet", so it can say so and offer to fix it.
 *
 * The npm script (`npm run backfill:colors`) does the same job from a shell; this
 * exists because reaching a shell on a deployed container is a nuisance.
 */

/**
 * Waiting for analysis: never analysed, or analysed before an image's every
 * colour was kept (colorHues null) — those still match on one hue only.
 */
const WAITING = "b.image IS NOT NULL AND b.image != '' AND (b.colorHue IS NULL OR b.colorHues IS NULL)"

/**
 * How stubborn the backfill is about an image it cannot read (from dev
 * ef2e8e5). A failure used to park the row as grey (0/0/0) on the first try,
 * and the queue only picks colorHue IS NULL: a CDN answering 503 for five
 * minutes cost those plumes the colour filter for good, and the fake grey
 * answered the filter with a lie. Now a failure is counted: four attempts half
 * an hour apart outlive an incident of that shape and still end; an image that
 * is really gone (404, missing file, undecodable) is parked at once.
 */
const MAX_ATTEMPTS = 4
const RETRY_AFTER_MS = 30 * 60 * 1000

/**
 * The rows a run would attempt right now: waiting, not given up on, not tried
 * within the cooldown. GET and POST share it: the clients loop on POST until
 * `pending` reads 0, so a row counted but never attempted would spin them.
 */
function attemptable(repo: Repository<Bookmark>, userId: string) {
  return repo
    .createQueryBuilder("b")
    .where("b.userId = :userId", { userId })
    .andWhere(WAITING)
    .andWhere("(b.colorAttempts IS NULL OR b.colorAttempts < :max)", { max: MAX_ATTEMPTS })
    .andWhere("(b.colorAttemptedAt IS NULL OR b.colorAttemptedAt < :before)", { before: new Date(Date.now() - RETRY_AFTER_MS) })
}

/** A failure written as a count and a time, in SQL so two tabs cannot lose one; "gone" goes straight to the limit. */
async function recordFailure(repo: Repository<Bookmark>, id: string, failure: ImageLoadFailure) {
  await repo
    .createQueryBuilder()
    .update()
    .set({
      colorAttempts: failure === "gone" ? MAX_ATTEMPTS : () => 'COALESCE("colorAttempts", 0) + 1',
      colorAttemptedAt: new Date(),
    })
    .where("id = :id", { id })
    .execute()
}

/** Images are fetched over the network, so a request handles a bounded batch. */
const BATCH = 25
const CONCURRENCY = 4

export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)

  const [withImage, waiting, parked, pending, total] = await Promise.all([
    repo.createQueryBuilder("b").where("b.userId = :userId", { userId: user.id }).andWhere("b.image IS NOT NULL AND b.image != ''").getCount(),
    repo.createQueryBuilder("b").where("b.userId = :userId", { userId: user.id }).andWhere(WAITING).getCount(),
    repo
      .createQueryBuilder("b")
      .where("b.userId = :userId", { userId: user.id })
      .andWhere(WAITING)
      .andWhere("b.colorAttempts >= :max", { max: MAX_ATTEMPTS })
      .getCount(),
    attemptable(repo, user.id).getCount(),
    repo.count({ where: { userId: user.id } }),
  ])

  // `pending` is what a run would attempt now. The rest of `waiting` is either
  // given up on (`parked`) or in its cooldown, retried by a later run.
  return NextResponse.json({
    total,
    withImage,
    fingerprinted: withImage - waiting,
    pending,
    parked,
    retryLater: waiting - parked - pending,
  })
}


/**
 * Fingerprint the next batch of un-analysed images. Returns how many remain so
 * the client can call again until `pending` reaches zero.
 */
export async function POST() {
  const user = await currentUser()
  if (!user) return unauthorized()

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)

  const queue = await attemptable(repo, user.id).orderBy("b.createdAt", "DESC").take(BATCH).getMany()

  let done = 0
  let failed = 0
  let deferred = 0
  let cursor = 0

  async function worker() {
    while (cursor < queue.length) {
      const bookmark = queue[cursor++]
      const loaded = await loadImageBytesWithReason(bookmark.image!)
      if ("failure" in loaded) {
        await recordFailure(repo, bookmark.id, loaded.failure)
        if (loaded.failure === "gone") failed++
        else deferred++
        continue
      }

      const analysis = await analyzeImage(loaded.bytes)
      if (!analysis) {
        // We hold the bytes and they cannot be decoded: the same every time.
        await recordFailure(repo, bookmark.id, "gone")
        failed++
        continue
      }

      // A row that failed before and now worked carries no trail into a later re-analysis.
      await repo.update({ id: bookmark.id }, { ...analysis, colorAttempts: null, colorAttemptedAt: null })
      done++
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker))

  const pending = await attemptable(repo, user.id).getCount()

  // unreadable: given up on (gone); retryLater: failed for now, tried again after the cooldown.
  return NextResponse.json({ analyzed: done, unreadable: failed, retryLater: deferred, pending })
}
