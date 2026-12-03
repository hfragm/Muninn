import { createHash, randomUUID } from "crypto"
import { createWriteStream } from "fs"
import { mkdir, rename, rm, stat } from "fs/promises"
import path from "path"
import { Readable, Transform } from "stream"
import { pipeline } from "stream/promises"

/**
 * Videos, kept on the server's own disk.
 *
 * Images go through lib/storage.ts (S3 when configured). Videos are far larger
 * and, for now, live in a directory on the host: MUNINN_MEDIA_DIR, which should
 * be a mounted volume in production, or ./data/media when unset. They are
 * served back by app/media/[name]/route.ts, with Range support so players can
 * seek.
 *
 * Names are content-addressed (sha256 of the bytes), like the images: sending
 * the same clip twice stores it once.
 */

export const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024

export const VIDEO_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  "3gp": "video/3gpp",
}

export function mediaDir(): string {
  return process.env.MUNINN_MEDIA_DIR || path.join(process.cwd(), "data", "media")
}

/**
 * The container from its first bytes: the ISO family (mp4, mov, 3gp) carries
 * "ftyp" at offset 4, WebM starts with the EBML magic. Anything else is refused.
 */
export function sniffVideo(head: Buffer): keyof typeof VIDEO_TYPES | null {
  if (head.length >= 12 && head.toString("latin1", 4, 8) === "ftyp") {
    const brand = head.toString("latin1", 8, 12)
    if (brand === "qt  ") return "mov"
    if (brand.startsWith("3g")) return "3gp"
    return "mp4"
  }
  if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return "webm"
  return null
}

export class VideoTooLarge extends Error {}
export class NotAVideo extends Error {}

/**
 * Stream a request body to disk, hashing as it goes, without ever holding the
 * whole file in memory. Returns the public path, e.g. /media/<sha>.mp4.
 */
export async function storeVideo(body: ReadableStream<Uint8Array>): Promise<string> {
  const dir = mediaDir()
  await mkdir(dir, { recursive: true })
  const tmp = path.join(dir, `.upload-${randomUUID()}`)
  const hash = createHash("sha256")
  let size = 0
  let head = Buffer.alloc(0)

  const meter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      size += chunk.length
      if (size > MAX_VIDEO_BYTES) return done(new VideoTooLarge())
      if (head.length < 16) head = Buffer.concat([head, chunk.subarray(0, 16 - head.length)])
      hash.update(chunk)
      done(null, chunk)
    },
  })

  try {
    await pipeline(Readable.fromWeb(body as never), meter, createWriteStream(tmp))
    const ext = sniffVideo(head)
    if (!ext || size === 0) throw new NotAVideo()
    const name = `${hash.digest("hex")}.${ext}`
    await rename(tmp, path.join(dir, name))
    return `/media/${name}`
  } catch (e) {
    await rm(tmp, { force: true })
    throw e
  }
}

/** Resolve a /media file name safely; null when it is not one of ours. */
export async function mediaFile(name: string): Promise<{ file: string; size: number; type: string } | null> {
  const m = /^([0-9a-f]{64})\.(mp4|mov|webm|3gp)$/.exec(name)
  if (!m) return null
  const file = path.join(mediaDir(), name)
  try {
    const st = await stat(file)
    return { file, size: st.size, type: VIDEO_TYPES[m[2]] }
  } catch {
    return null
  }
}

/** Accept only a path this server handed out; anything else becomes null. */
export function mediaPath(v: unknown): string | null {
  return typeof v === "string" && /^\/media\/[0-9a-f]{64}\.(mp4|mov|webm|3gp)$/.test(v) ? v : null
}
