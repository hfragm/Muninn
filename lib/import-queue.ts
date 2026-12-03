import { getDB } from "./db"
import { fetchMeta } from "./fetch-meta"
import { BlockedUrlError } from "./safe-fetch"
import { isStoredImage } from "./storage"

/**
 * Reading the pages of imported plumes, in the background and politely.
 *
 * An import of 5,000 favourites must not become 5,000 requests at once: not
 * for this server (each read can download an image and analyse it), and not
 * for the sites, many of which the file names hundreds of times. So:
 *
 * - CONCURRENCY pages at most in flight for the whole server, every account
 *   together, and one at a time per site, HOST_GAP_MS apart;
 * - imports take turns: each claim takes the next plume of every pending
 *   import before the second of any, so a big import does not hold up a
 *   small one made after it;
 * - the queue is a table (import_queue): a restart resumes where it stopped
 *   (instrumentation.ts starts it), and a plume claimed by a process that
 *   died is taken again after LOCK_MS;
 * - a passing failure (timeout, 5xx) is retried once, RETRY_MS later; an
 *   address refused by safe-fetch is not. Either way the plume stays, as
 *   imported, with the title and notes of the file.
 *
 * What a read fills is what « Tout recharger » fills (api/bookmarks/
 * refetch-all): the image when none is stored, its colours, the site icon,
 * an empty description, and the title only when the file had none. A linked
 * video is not copied (fetchMeta copyVideo: false).
 *
 * At this pace 5,000 links take an hour or so; the import's progress is
 * shown in Réglages and in the app (GET /api/account/import).
 */

const CONCURRENCY = 2
const HOST_GAP_MS = 2_000
const CLAIM = 8
const LOCK_MS = 10 * 60_000
const RETRY_MS = 15 * 60_000
const MAX_ATTEMPTS = 2
/** When the queue is empty: how often to look again (an import also wakes it). */
const IDLE_MS = 5 * 60_000
const FIRST_DELAY_MS = 15_000

interface Job {
  bookmarkId: string
  importId: string
  replaceTitle: boolean
  attempts: number
}

interface QueueState {
  running: boolean
  wake: (() => void) | null
  hostFreeAt: Map<string, number>
  started: boolean
}

const state: QueueState = (globalThis._muninnImportQueue ??= { running: false, wake: null, hostFreeAt: new Map(), started: false })

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms).unref?.())

/** Take up to `n` waiting plumes, one per import in turn. Optimistic: another process may take some first. */
async function claim(n: number): Promise<Job[]> {
  const db = await getDB()
  const [rows]: [Job[], number] = await db.query(
    `UPDATE import_queue q SET "lockedAt" = now(), attempts = q.attempts + 1
      WHERE q."bookmarkId" IN (
        SELECT "bookmarkId" FROM (
          SELECT "bookmarkId", position, row_number() OVER (PARTITION BY "importId" ORDER BY position) AS turn
            FROM import_queue
           WHERE "notBefore" <= now() AND ("lockedAt" IS NULL OR "lockedAt" < now() - make_interval(secs => $2))
        ) s ORDER BY turn, position LIMIT $1
      )
      AND ("lockedAt" IS NULL OR "lockedAt" < now() - make_interval(secs => $2))
      RETURNING q."bookmarkId", q."importId", q."replaceTitle", q.attempts`,
    [n, LOCK_MS / 1000]
  )
  return rows
}

/** Wait until this site may be asked again, and book the next slot. */
async function politely(host: string) {
  for (;;) {
    const free = state.hostFreeAt.get(host) ?? 0
    const now = Date.now()
    if (free <= now) {
      state.hostFreeAt.set(host, now + HOST_GAP_MS)
      return
    }
    await sleep(free - now)
  }
}

async function finish(job: Job, outcome: "done" | "failed") {
  const db = await getDB()
  await db.transaction(async (m) => {
    await m.query(`DELETE FROM import_queue WHERE "bookmarkId" = $1`, [job.bookmarkId])
    await m.query(
      `UPDATE bookmark_imports SET ${outcome === "done" ? `"enrichDone" = "enrichDone" + 1` : `"enrichFailed" = "enrichFailed" + 1`},
         "finishedAt" = CASE WHEN NOT EXISTS (SELECT 1 FROM import_queue WHERE "importId" = $1) THEN now() ELSE "finishedAt" END
       WHERE id = $1`,
      [job.importId]
    )
  })
}

async function readOne(job: Job) {
  const db = await getDB()
  const [b]: { id: string; url: string | null; title: string; description: string | null; image: string | null; favicon: string | null; type: string }[] =
    await db.query(`SELECT id, url, title, description, image, favicon, type FROM bookmarks WHERE id = $1`, [job.bookmarkId])
  // Deleted meanwhile (the queue row went with it), or its link removed.
  if (!b?.url) {
    if (b) await finish(job, "done")
    return
  }
  let host: string
  try {
    host = new URL(b.url).hostname
  } catch {
    await finish(job, "failed")
    return
  }
  await politely(host)
  try {
    const meta = await fetchMeta(b.url, { copyVideo: false })
    const set: Record<string, unknown> = {}
    // As refetch-all: never replace an image we hold, nor a description.
    if (meta.image && meta.image !== b.image && !(await isStoredImage(b.image))) {
      Object.assign(set, {
        image: meta.image,
        colorHue: null, colorSat: null, colorLight: null, colorHues: null, dominantColor: null, phash: null,
        imageWidth: null, imageHeight: null, colorAttempts: null, colorAttemptedAt: null,
        ...(meta.analysis ?? {}),
      })
    }
    if (meta.favicon && !b.favicon) set.favicon = meta.favicon
    if (!b.description && meta.description) set.description = meta.description
    if (job.replaceTitle && meta.title) set.title = meta.title.slice(0, 1000)
    if (b.type === "link" && (meta.type === "article" || meta.type === "image")) set.type = meta.type
    if (Object.keys(set).length) {
      const keys = Object.keys(set)
      // Only what is still as imported: an edit made meanwhile wins.
      const guards = [`id = $${keys.length + 1}`, `image IS NOT DISTINCT FROM $${keys.length + 2}`]
      const params = [...keys.map((k) => set[k]), b.id, b.image]
      if ("title" in set) {
        guards.push(`title = $${keys.length + 3}`)
        params.push(b.title)
      }
      await db.query(`UPDATE bookmarks SET ${keys.map((k, i) => `"${k}" = $${i + 1}`).join(", ")}, "updatedAt" = now() WHERE ${guards.join(" AND ")}`, params)
    }
    await finish(job, "done")
  } catch (e) {
    if (!(e instanceof BlockedUrlError) && job.attempts < MAX_ATTEMPTS) {
      await db.query(`UPDATE import_queue SET "lockedAt" = NULL, "notBefore" = now() + make_interval(secs => $2) WHERE "bookmarkId" = $1`, [
        job.bookmarkId,
        RETRY_MS / 1000,
      ])
      return
    }
    await finish(job, "failed")
  }
}

async function loop() {
  if (state.running) return
  state.running = true
  try {
    for (;;) {
      let jobs: Job[]
      try {
        jobs = await claim(CLAIM)
      } catch (err) {
        console.error("[import] queue unavailable:", err instanceof Error ? err.message : err)
        jobs = []
      }
      if (!jobs.length) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, IDLE_MS)
          timer.unref?.()
          state.wake = () => {
            clearTimeout(timer)
            resolve()
          }
        })
        state.wake = null
        continue
      }
      let cursor = 0
      const worker = async () => {
        while (cursor < jobs.length) {
          const job = jobs[cursor++]
          try {
            await readOne(job)
          } catch (err) {
            console.error("[import] page read failed:", err instanceof Error ? err.message : err)
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker))
    }
  } finally {
    state.running = false
  }
}

/** Start the background reader (once per process): at server start, and by every import. */
export function startImportQueue(delayMs = FIRST_DELAY_MS): void {
  if (state.started) return
  state.started = true
  setTimeout(() => void loop(), delayMs).unref?.()
}

/** New plumes are queued: start reading now rather than at the next idle check. */
export function kickImportQueue(): void {
  if (!state.started) {
    startImportQueue(0)
    return
  }
  if (state.wake) state.wake()
  else if (!state.running) void loop()
}

declare global {
  var _muninnImportQueue: QueueState | undefined
}
