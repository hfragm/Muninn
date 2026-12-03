/**
 * One-shot backfill: move every bookmark image/favicon that isn't already in
 * object storage into the S3 bucket, then point the DB at the CDN URL.
 *
 *   npm run migrate:images            # dry run, prints what it would do
 *   npm run migrate:images -- --apply # actually write
 *
 * Covers both cases:
 *   - `/uploads/<file>` — read from public/uploads on disk
 *   - `http(s)://…`     — still a hotlink to the origin, download it
 *
 * Safe to re-run: keys are content-addressed and already-migrated rows are skipped.
 */
import "reflect-metadata"
import { config } from "dotenv"
import { readFile } from "fs/promises"
import path from "path"
import { getDB } from "../lib/db"
import { BookmarkEntity } from "../lib/entities/bookmark.entity"
import { extFor, s3Settings, storeImage, type S3Settings } from "../lib/storage"
import { fetchImageBuffer } from "../lib/fetch-meta"

config({ path: ".env.local" })
config()

const APPLY = process.argv.includes("--apply")

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  bmp: "image/bmp",
}

interface Outcome {
  migrated: number
  skipped: number
  missing: number
  failed: number
}

/** Returns the new URL, or null when nothing should change. */
async function migrateOne(
  url: string | null | undefined,
  out: Outcome,
  cfg: S3Settings
): Promise<string | null> {
  if (!url) return null
  if (url.startsWith(cfg.publicBaseUrl)) {
    out.skipped++
    return null
  }

  let buffer: Buffer
  let mimeType: string

  if (url.startsWith("/uploads/")) {
    const filename = url.slice("/uploads/".length)
    if (filename.includes("..") || filename.includes("\0")) {
      out.failed++
      return null
    }
    try {
      buffer = await readFile(path.join(process.cwd(), "public", "uploads", filename))
    } catch {
      console.warn(`  missing on disk: ${url}`)
      out.missing++
      return null
    }
    const ext = filename.split(".").pop()?.toLowerCase() ?? ""
    mimeType = MIME_BY_EXT[ext] ?? "application/octet-stream"
  } else if (url.startsWith("http://") || url.startsWith("https://")) {
    const downloaded = await fetchImageBuffer(url)
    if (!downloaded) {
      console.warn(`  unreachable: ${url}`)
      out.failed++
      return null
    }
    buffer = downloaded.buffer
    mimeType = downloaded.mimeType
  } else {
    out.skipped++
    return null
  }

  if (!APPLY) {
    console.log(`  would upload ${url} (${buffer.byteLength} B, .${extFor(mimeType, url)})`)
    out.migrated++
    return null
  }

  const stored = await storeImage(buffer, mimeType, url)
  if (!stored || stored.startsWith("/uploads/")) {
    console.warn(`  upload failed: ${url}`)
    out.failed++
    return null
  }
  out.migrated++
  return stored
}

async function main() {
  // Resolves the env block first, then whatever was saved in Settings → Stockage.
  const cfg = await s3Settings()
  if (!cfg) {
    console.error(
      "S3 is not configured.\n" +
        "Either set S3_ENDPOINT / S3_BUCKET / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY,\n" +
        "or configure it in the app under Settings → Stockage."
    )
    process.exit(1)
  }

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)
  const bookmarks = await repo.find()

  console.log(`${bookmarks.length} bookmarks — ${APPLY ? "APPLYING" : "dry run (pass --apply to write)"}\n`)

  const images: Outcome = { migrated: 0, skipped: 0, missing: 0, failed: 0 }
  const favicons: Outcome = { migrated: 0, skipped: 0, missing: 0, failed: 0 }

  for (const bookmark of bookmarks) {
    const [newImage, newFavicon] = await Promise.all([
      migrateOne(bookmark.image, images, cfg),
      migrateOne(bookmark.favicon, favicons, cfg),
    ])

    if (!APPLY) continue
    if (!newImage && !newFavicon) continue

    if (newImage) bookmark.image = newImage
    if (newFavicon) bookmark.favicon = newFavicon
    await repo.save(bookmark)
    console.log(`  ✓ ${bookmark.title.slice(0, 60)}`)
  }

  console.log(`\nimages   → ${JSON.stringify(images)}`)
  console.log(`favicons → ${JSON.stringify(favicons)}`)
  if (!APPLY) console.log("\nDry run only. Re-run with --apply to write.")

  await db.destroy()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
