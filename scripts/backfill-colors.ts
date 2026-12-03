/**
 * Compute the visual fingerprint (dominant colour + dHash) for bookmarks saved
 * before colour navigation existed.
 *
 *   npm run backfill:colors            # dry run
 *   npm run backfill:colors -- --apply
 *   npm run backfill:colors -- --apply --force   # recompute even if already set
 *
 * Reads each image from wherever it currently lives — local public/uploads or a
 * remote/CDN URL. Safe to re-run; already-fingerprinted rows are skipped unless
 * --force is passed.
 */
import "reflect-metadata"
import { config } from "dotenv"
import { readFile } from "fs/promises"
import path from "path"
import { getDB } from "../lib/db"
import { BookmarkEntity } from "../lib/entities/bookmark.entity"
import { analyzeImage } from "../lib/image-analysis"
import { fetchImageBuffer } from "../lib/fetch-meta"

config({ path: ".env.local" })
config()

const APPLY = process.argv.includes("--apply")
const FORCE = process.argv.includes("--force")

/** Images are fetched over the network — a few at a time, not one by one. */
const CONCURRENCY = 4

async function loadBytes(url: string): Promise<Buffer | null> {
  if (url.startsWith("/uploads/")) {
    const filename = url.slice("/uploads/".length)
    if (filename.includes("..") || filename.includes("\0")) return null
    try {
      return await readFile(path.join(process.cwd(), "public", "uploads", filename))
    } catch {
      return null
    }
  }
  if (url.startsWith("http://") || url.startsWith("https://")) {
    const downloaded = await fetchImageBuffer(url)
    return downloaded?.buffer ?? null
  }
  return null
}

async function main() {
  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)

  const qb = repo
    .createQueryBuilder("b")
    .where("b.image IS NOT NULL AND b.image != ''")
  // colorHues null: analysed before every colour of an image was kept.
  if (!FORCE) qb.andWhere("(b.phash IS NULL OR b.colorHues IS NULL)")

  const queue = await qb.getMany()
  console.log(
    `${queue.length} bookmarks to fingerprint — ${APPLY ? "APPLYING" : "dry run (pass --apply to write)"}` +
      `${FORCE ? " [--force: recomputing existing]" : ""}\n`
  )

  let done = 0
  let unreachable = 0
  let undecodable = 0
  let cursor = 0

  async function worker() {
    while (cursor < queue.length) {
      const bookmark = queue[cursor++]
      const bytes = await loadBytes(bookmark.image!)
      if (!bytes) {
        console.warn(`  unreachable: ${bookmark.image}`)
        unreachable++
        continue
      }

      const analysis = await analyzeImage(bytes)
      if (!analysis) {
        console.warn(`  undecodable: ${bookmark.image}`)
        undecodable++
        continue
      }

      done++
      console.log(`  ${analysis.dominantColor}  h=${String(Math.round(analysis.colorHue)).padStart(3)}°  ${bookmark.title.slice(0, 50)}`)

      if (!APPLY) continue
      Object.assign(bookmark, analysis)
      await repo.save(bookmark)
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker))

  console.log(`\nfingerprinted: ${done}   unreachable: ${unreachable}   undecodable: ${undecodable}`)
  if (!APPLY) console.log("\nDry run only. Re-run with --apply to write.")

  await db.destroy()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
