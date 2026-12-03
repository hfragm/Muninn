import { getDB } from "./db"
import { BookmarkEntity } from "./entities/bookmark.entity"
import { SnapshotEntity, type Snapshot } from "./entities/snapshot.entity"
import { analyzeImage, hammingDistance } from "./image-analysis"
import { captureScreenshot } from "./screenshot"
import { storeImage } from "./storage"

/**
 * Bits of dHash difference that count as the page having genuinely changed.
 *
 * Lower than the "visually similar" threshold on purpose: there we're asking
 * "are these the same subject", here "is this the same page". Ads and rotating
 * hero images move a few bits on every load, so the bar can't be at zero.
 */
export const DRIFT_THRESHOLD = 12

export interface CaptureOutcome {
  ok: boolean
  snapshot?: Snapshot
  /** Set when the capture succeeded but the bytes matched the previous one. */
  unchanged?: boolean
  error?: string
}

/**
 * Capture a bookmark's URL, store it, and compare against the previous capture.
 *
 * Storage is content-addressed, so an unchanged page resolves to the object that
 * is already there and costs nothing. A row is still written each time — the
 * point of the timeline is knowing *when* it was verified, not just when it moved.
 */
export async function captureSnapshot(bookmarkId: string): Promise<CaptureOutcome> {
  const db = await getDB()
  const bookmark = await db.getRepository(BookmarkEntity).findOne({ where: { id: bookmarkId } })

  if (!bookmark) return { ok: false, error: "Bookmark not found" }
  if (!bookmark.url) return { ok: false, error: "Bookmark has no URL to capture" }

  let rendered
  try {
    rendered = await captureScreenshot(bookmark.url)
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }

  const [storedUrl, analysis] = await Promise.all([
    storeImage(rendered.buffer, rendered.mimeType, `${bookmark.url}#snapshot`),
    analyzeImage(rendered.buffer),
  ])

  if (!storedUrl) return { ok: false, error: "Could not store the capture" }

  const repo = db.getRepository(SnapshotEntity)
  const previous = await repo.findOne({
    where: { bookmarkId },
    order: { capturedAt: "DESC" },
  })

  let distanceFromPrevious: number | null = null
  if (previous?.phash && analysis?.phash) {
    distanceFromPrevious = hammingDistance(previous.phash, analysis.phash)
  }

  const snapshot = repo.create({
    bookmarkId,
    imageUrl: storedUrl,
    phash: analysis?.phash ?? null,
    distanceFromPrevious,
    changed: distanceFromPrevious !== null && distanceFromPrevious >= DRIFT_THRESHOLD,
    height: null,
  })
  await repo.save(snapshot)

  return {
    ok: true,
    snapshot,
    unchanged: previous?.imageUrl === storedUrl,
  }
}

/** Every capture for a bookmark, oldest first — the timeline order. */
export async function listSnapshots(bookmarkId: string): Promise<Snapshot[]> {
  const db = await getDB()
  return db.getRepository(SnapshotEntity).find({
    where: { bookmarkId },
    order: { capturedAt: "ASC" },
  })
}

/**
 * Bookmarks whose most recent capture crossed the drift threshold — the feed of
 * "something you saved has changed since you saved it".
 */
export async function listDrifted(userId: string, limit = 50) {
  const db = await getDB()

  // One row per bookmark: its newest snapshot, keeping only those flagged changed.
  return db
    .getRepository(SnapshotEntity)
    .createQueryBuilder("s")
    .distinctOn(["s.bookmarkId"])
    .innerJoinAndSelect("s.bookmark", "b")
    .where("b.userId = :userId", { userId })
    .orderBy("s.bookmarkId")
    .addOrderBy("s.capturedAt", "DESC")
    .getMany()
    .then((rows) => rows.filter((r) => r.changed).slice(0, limit))
}
