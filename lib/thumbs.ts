import { createHash } from "crypto"
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from "fs/promises"
import path from "path"
import sharp from "sharp"
import { readStoredObject, s3Settings, storedSize } from "./storage"
import { THUMB_WIDTHS } from "./thumb-url"

/**
 * Grid thumbnails: a stored image, shrunk to the width a card shows it at.
 *
 * The grid used to paint 4000 px originals of several megabytes into cards
 * 300 px wide. This makes, on first request, a webp of one of a few fixed
 * widths (lib/thumb-url.ts), keeps it on disk, and serves it from there after.
 *
 * Why not next/image (`/_next/image`): its host list (`remotePatterns`) is
 * fixed when the app is built, but the bucket can be set at run time in
 * Réglages → Stockage, and a published Docker image is built before anyone
 * knows its bucket. It also refuses, by default, to fetch from a private
 * address, which is exactly where a self-hosted MinIO lives. Here the bytes
 * are read the way the rest of the server reads them — the file on disk, or
 * the S3 API with the configured credentials — so any storage that works for
 * saving works for thumbnails, and nothing outside our storage is ever fetched.
 *
 * Only our own files: `/uploads/…` and objects under the bucket's public URL.
 * An image still hotlinked from its site is refused (the card falls back to
 * the original), so this can never be pointed at an arbitrary address.
 */

/** Where thumbnails live. Disposable: delete it and they are made again on demand. */
export function thumbsDir(): string {
  return process.env.MUNINN_THUMBS_DIR || path.join(process.cwd(), ".next", "cache", "thumbs")
}

/** Formats worth shrinking. SVG stays out: a document, not pixels, and tiny anyway. */
const RASTER = /\.(jpe?g|png|webp|gif|avif)$/i
const DIGEST = /[0-9a-f]{64}/

const UPLOADS = path.join(process.cwd(), "public", "uploads")

export type ThumbSource =
  | { kind: "local"; file: string; url: string }
  | { kind: "s3"; url: string }

/**
 * The stored image behind `src`, or null when it is not one of ours (or not a
 * raster). No I/O beyond reading the storage settings.
 */
export async function thumbSource(src: string): Promise<ThumbSource | null> {
  if (src.length > 2048 || src.includes("\0") || src.includes("\\")) return null
  const bare = src.split("?")[0]
  if (!RASTER.test(bare)) return null
  if (src.startsWith("/uploads/")) {
    const name = src.slice("/uploads/".length)
    if (src.includes("?") || name.split("/").some((s) => !s || s === "." || s === "..")) return null
    const file = path.resolve(UPLOADS, name)
    if (!file.startsWith(UPLOADS + path.sep)) return null
    return { kind: "local", file, url: src }
  }
  const cfg = await s3Settings()
  if (cfg && src.startsWith(`${cfg.publicBaseUrl}/`) && !src.slice(cfg.publicBaseUrl.length).includes("..")) {
    return { kind: "s3", url: src }
  }
  return null
}

/**
 * The cache name of a source. Our files are content-addressed, so the digest
 * in their name is the key, and the same picture saved twice shares its
 * thumbnails. A name without a digest (an old import) is keyed by its address
 * and, on disk, by its size and date too, so replacing the file is noticed.
 */
function cacheKey(source: ThumbSource, version: string): { key: string; immutable: boolean } {
  const digest = DIGEST.exec(source.url)?.[0]
  if (digest) return { key: digest, immutable: true }
  return { key: "u" + createHash("sha256").update(`${source.url}\n${version}`).digest("hex").slice(0, 40), immutable: false }
}

/**
 * Whether the original is still there, and its version. Asked on every
 * request, cached thumbnail or not: an image deleted from storage (a plume
 * removed and swept, an account deleted) must not live on as a thumbnail.
 */
async function original(source: ThumbSource): Promise<string | null> {
  if (source.kind === "local") {
    try {
      const st = await stat(source.file)
      return st.isFile() ? `${st.size}-${Math.round(st.mtimeMs)}` : null
    } catch {
      return null
    }
  }
  const size = await storedSize(source.url)
  return size === null ? null : String(size)
}

async function originalBytes(source: ThumbSource): Promise<Buffer | null> {
  if (source.kind === "local") {
    try {
      return await readFile(source.file)
    } catch {
      return null
    }
  }
  return readStoredObject(source.url)
}

/**
 * Decoding a 4000 px photo takes tens of megabytes. A grid page asks for two
 * dozen thumbnails at once; made all together they would take the memory of a
 * small server. A few at a time, the rest wait their turn.
 */
const MAX_RENDERS = 2
let running = 0
const waiting: (() => void)[] = []
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_RENDERS) await new Promise<void>((resolve) => waiting.push(resolve))
  running++
  try {
    return await work()
  } finally {
    running--
    waiting.shift()?.()
  }
}

/** One render per thumbnail, however many requests ask for it at once. */
const inflight = new Map<string, Promise<Buffer | null>>()

async function render(bytes: Buffer, width: number): Promise<Buffer | null> {
  try {
    // `animated`: a GIF keeps its motion (as an animated webp). rotate():
    // the EXIF orientation applied, since the thumbnail carries no EXIF.
    return await sharp(bytes, { animated: true, limitInputPixels: 100_000_000 })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 72, effort: 4 })
      .toBuffer()
  } catch {
    return null
  }
}

export interface Thumb {
  bytes: Buffer
  /** The source is content-addressed: the same URL always means the same picture. */
  immutable: boolean
}

/**
 * The thumbnail of `source` at `width` (one of THUMB_WIDTHS), from the disk
 * cache or made now. Null when the original is gone or cannot be decoded.
 */
export async function getThumb(source: ThumbSource, width: number): Promise<Thumb | null> {
  if (!THUMB_WIDTHS.includes(width as (typeof THUMB_WIDTHS)[number])) return null
  const version = await original(source)
  const { key, immutable } = cacheKey(source, version ?? "")
  const dir = path.join(thumbsDir(), key.slice(0, 2))
  const file = path.join(dir, `${key}-${width}.webp`)
  if (version === null) {
    // Gone from storage: its thumbnails go too.
    await removeThumbsByKey(key)
    return null
  }

  try {
    return { bytes: await readFile(file), immutable }
  } catch {
    // Not made yet.
  }

  const id = `${key}-${width}`
  let pending = inflight.get(id)
  if (!pending) {
    pending = slot(async () => {
      const bytes = await originalBytes(source)
      if (!bytes) return null
      const out = await render(bytes, width)
      if (!out) return null
      // Written aside then renamed: a reader never sees half a file.
      try {
        await mkdir(dir, { recursive: true })
        const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
        await writeFile(tmp, out)
        await rename(tmp, file)
      } catch (err) {
        // A read-only or full disk costs the cache, not the picture.
        console.warn("[thumbs] not cached:", err instanceof Error ? err.message : err)
      }
      return out
    }).finally(() => inflight.delete(id))
    inflight.set(id, pending)
  }
  const bytes = await pending
  return bytes ? { bytes, immutable } : null
}

async function removeThumbsByKey(key: string): Promise<void> {
  const dir = path.join(thumbsDir(), key.slice(0, 2))
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return
  }
  await Promise.all(names.filter((n) => n.startsWith(`${key}-`)).map((n) => unlink(path.join(dir, n)).catch(() => {})))
}

/** Forget the thumbnails of a stored file, by the digest in its name (deleteUnreferencedFiles). */
export async function removeThumbs(url: string): Promise<void> {
  const digest = DIGEST.exec(url)?.[0]
  if (digest) await removeThumbsByKey(digest)
}
