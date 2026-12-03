import type { DataSource } from "typeorm"
import { loadImageBytesWithReason } from "./image-bytes"
import { measureImage } from "./image-analysis"

/**
 * Measure the images of plumes saved before their size was recorded (or by a
 * client that does not send it), so their cards can reserve the right box.
 *
 * Idempotent: only rows with an image and no width are picked, and every
 * outcome but a passing failure writes something. An image that is gone or
 * cannot be decoded is parked at 0×0 (read as "unknown" by the cards), so it
 * is not tried again on every pass. A passing failure (a 5xx, a timeout) is
 * left NULL and skipped for the rest of this run; the next start (or run of
 * the script) retries it.
 *
 * Run in the background by the server (instrumentation.ts) and by hand with
 * `npm run backfill:dimensions`.
 */

const BATCH = 50
const CONCURRENCY = 2

export interface DimensionFill {
  measured: number
  /** Gone or undecodable: parked at 0×0. */
  parked: number
  /** Failed for now, left for the next pass. */
  deferred: number
}

export async function fillImageDimensions(
  db: DataSource,
  options: { skip?: Set<string>; log?: (line: string) => void } = {}
): Promise<DimensionFill> {
  // `deferred` outlives the pass (the server keeps it, so a passing failure is
  // retried at the next start); `seen` is this pass only, so no row is read
  // twice in one pass whatever happens to its update.
  const deferred = options.skip ?? new Set<string>()
  const seen = new Set<string>(deferred)
  const result: DimensionFill = { measured: 0, parked: 0, deferred: 0 }

  for (;;) {
    const params: unknown[] = [BATCH]
    let notIn = ""
    if (seen.size) {
      params.push([...seen])
      notIn = `AND id <> ALL($2::uuid[])`
    }
    const rows: { id: string; image: string }[] = await db.query(
      `SELECT id, image FROM bookmarks
        WHERE image IS NOT NULL AND image <> '' AND "imageWidth" IS NULL ${notIn}
        ORDER BY "createdAt" DESC LIMIT $1`,
      params
    )
    if (rows.length === 0) break

    let cursor = 0
    const worker = async () => {
      while (cursor < rows.length) {
        const row = rows[cursor++]
        seen.add(row.id)
        const loaded = await loadImageBytesWithReason(row.image)
        let size: { imageWidth: number; imageHeight: number } | null = null
        if ("bytes" in loaded) {
          size = (await measureImage(loaded.bytes)) ?? { imageWidth: 0, imageHeight: 0 }
        } else if (loaded.failure === "gone") {
          size = { imageWidth: 0, imageHeight: 0 }
        }
        if (!size) {
          deferred.add(row.id)
          result.deferred++
          continue
        }
        // Only if still unmeasured and still the same image: a plume edited
        // meanwhile keeps what its own save wrote.
        await db.query(
          `UPDATE bookmarks SET "imageWidth" = $1, "imageHeight" = $2 WHERE id = $3 AND image = $4 AND "imageWidth" IS NULL`,
          [size.imageWidth, size.imageHeight, row.id, row.image]
        )
        if (size.imageWidth > 0) result.measured++
        else result.parked++
        options.log?.(`  ${size.imageWidth}×${size.imageHeight}  ${row.image}`)
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, worker))
  }
  return result
}

/** Between two background passes: new plumes from an app that does not measure wait this long at most. */
const INTERVAL_MS = 15 * 60 * 1000
/** After start, so the first requests are not competing with it. */
const FIRST_DELAY_MS = 20 * 1000

/**
 * The server's background fill: a first pass shortly after start, then one
 * every quarter of an hour. Never blocks or fails the start: errors are
 * logged and the next pass tries again. Passing failures are retried at the
 * next start, not every quarter of an hour.
 */
export function startDimensionFill(): void {
  if (globalThis._muninnDimensionFill) return
  globalThis._muninnDimensionFill = true
  const skip = new Set<string>()
  let running = false
  const pass = async () => {
    if (running) return
    running = true
    try {
      const { getDB } = await import("./db")
      const r = await fillImageDimensions(await getDB(), { skip })
      if (r.measured || r.parked || r.deferred) {
        console.log(`[dimensions] measured ${r.measured}, unreadable ${r.parked}, retry later ${r.deferred}`)
      }
    } catch (err) {
      console.error("[dimensions] background fill failed:", err instanceof Error ? err.message : err)
    } finally {
      running = false
    }
  }
  setTimeout(pass, FIRST_DELAY_MS).unref?.()
  setInterval(pass, INTERVAL_MS).unref?.()
}

declare global {
  var _muninnDimensionFill: boolean | undefined
}
