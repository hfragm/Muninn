/**
 * Capture a full-page snapshot of every bookmark with a URL, then report which
 * pages drifted since their last capture.
 *
 *   npm run snapshot:all                 # only bookmarks not captured in 30 days
 *   npm run snapshot:all -- --max-age 7  # ...in 7 days
 *   npm run snapshot:all -- --all        # everything, regardless of last capture
 *   npm run snapshot:all -- --limit 25   # cap the batch
 *
 * Designed to be run from cron. Each capture drives a real browser, so this is
 * slow and deliberately serial-ish; the concurrency cap is low.
 *
 * Requires SCREENSHOT_MODE (see docs/self-hosting.md). Exits 0 with an
 * explanation if snapshots aren't configured, so a cron entry doesn't alarm.
 */
import "reflect-metadata"
import { config } from "dotenv"
import { getDB } from "../lib/db"
import { BookmarkEntity } from "../lib/entities/bookmark.entity"
import { SnapshotEntity } from "../lib/entities/snapshot.entity"
import { screenshotMode, snapshotUnavailableReason } from "../lib/screenshot"
import { captureSnapshot, DRIFT_THRESHOLD } from "../lib/snapshots"

config({ path: ".env.local" })
config()

function numericArg(flag: string, fallback: number): number {
  const i = process.argv.indexOf(flag)
  if (i === -1) return fallback
  const v = Number(process.argv[i + 1])
  return Number.isFinite(v) && v > 0 ? v : fallback
}

const CAPTURE_ALL = process.argv.includes("--all")
const MAX_AGE_DAYS = numericArg("--max-age", 30)
const LIMIT = numericArg("--limit", Number.MAX_SAFE_INTEGER)

/** Browsers are heavy. Two at a time is plenty and keeps memory predictable. */
const CONCURRENCY = 2

async function main() {
  const reason = snapshotUnavailableReason()
  if (reason) {
    console.log(`Snapshots not configured — nothing to do.\n  ${reason}`)
    console.log("\nSee docs/self-hosting.md#snapshots to enable them.")
    return
  }

  console.log(`Renderer: ${screenshotMode()}`)

  const db = await getDB()
  const bookmarks = await db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .where("b.url IS NOT NULL AND b.url != ''")
    .orderBy("b.createdAt", "ASC")
    .getMany()

  const snapshotRepo = db.getRepository(SnapshotEntity)
  const cutoff = new Date(Date.now() - MAX_AGE_DAYS * 86400_000)

  // Skip anything captured recently, unless --all.
  const queue: typeof bookmarks = []
  for (const bookmark of bookmarks) {
    if (queue.length >= LIMIT) break
    if (!CAPTURE_ALL) {
      const latest = await snapshotRepo.findOne({
        where: { bookmarkId: bookmark.id },
        order: { capturedAt: "DESC" },
      })
      if (latest && latest.capturedAt > cutoff) continue
    }
    queue.push(bookmark)
  }

  console.log(
    `${queue.length} of ${bookmarks.length} bookmarks to capture` +
      (CAPTURE_ALL ? " (--all)" : ` (not captured in ${MAX_AGE_DAYS} days)`) +
      "\n"
  )
  if (queue.length === 0) return

  let captured = 0
  let failed = 0
  let cursor = 0
  const drifted: { title: string; url: string; distance: number }[] = []

  async function worker() {
    while (cursor < queue.length) {
      const bookmark = queue[cursor++]
      const outcome = await captureSnapshot(bookmark.id)

      if (!outcome.ok) {
        failed++
        console.warn(`  ✗ ${bookmark.title.slice(0, 50)} — ${outcome.error}`)
        continue
      }

      captured++
      const d = outcome.snapshot?.distanceFromPrevious
      if (outcome.snapshot?.changed && typeof d === "number") {
        drifted.push({ title: bookmark.title, url: bookmark.url!, distance: d })
        console.log(`  ⚠ ${bookmark.title.slice(0, 50)} — CHANGED (${d}/64 bits)`)
      } else {
        const note = d === null || d === undefined ? "first capture" : `${d}/64 bits`
        console.log(`  ✓ ${bookmark.title.slice(0, 50)} — ${note}`)
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker))

  console.log(`\ncaptured: ${captured}   failed: ${failed}`)

  if (drifted.length > 0) {
    console.log(`\n${drifted.length} page(s) changed since the last capture (threshold ${DRIFT_THRESHOLD}/64):`)
    for (const d of drifted.sort((a, b) => b.distance - a.distance)) {
      console.log(`  ${String(d.distance).padStart(2)}/64  ${d.title.slice(0, 60)}`)
      console.log(`         ${d.url}`)
    }
  }

  await db.destroy()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
