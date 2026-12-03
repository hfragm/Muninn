import { createHash } from "crypto"
import { mkdir, stat, writeFile } from "fs/promises"
import path from "path"

/**
 * Image persistence.
 *
 * When the S3_* env block is present, fetched images go to the MinIO bucket and
 * the DB stores the public CDN URL. Otherwise they land in public/uploads and
 * the DB stores a /uploads/... path — which only survives as long as the
 * container filesystem does.
 *
 * Keys are content-addressed (sha256 of the bytes), so re-running a fetch on an
 * unchanged image is a no-op instead of a new object, and identical images
 * across bookmarks (default favicons especially) are stored once.
 */

const IMAGE_EXTS = ["jpg", "jpeg", "png", "webp", "gif", "avif", "svg", "ico", "bmp"]

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "image/bmp": "bmp",
}

export interface S3Settings {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  publicBaseUrl: string
  prefix: string
  forcePathStyle: boolean
}

/** Where the active configuration came from. */
export type S3Source = "env" | "database" | null

function normalize(raw: {
  endpoint: string
  region?: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  publicBaseUrl?: string
  prefix?: string
  forcePathStyle?: boolean
}): S3Settings {
  const endpoint = raw.endpoint.replace(/\/+$/, "")
  return {
    endpoint,
    region: raw.region || "us-east-1",
    bucket: raw.bucket,
    accessKeyId: raw.accessKeyId,
    secretAccessKey: raw.secretAccessKey,
    publicBaseUrl: (raw.publicBaseUrl || `${endpoint}/${raw.bucket}`).replace(/\/+$/, ""),
    prefix: (raw.prefix ?? "").replace(/^\/+|\/+$/g, ""),
    forcePathStyle: raw.forcePathStyle !== false,
  }
}

/** Environment configuration, if complete. */
export function s3SettingsFromEnv(): S3Settings | null {
  const endpoint = process.env.S3_ENDPOINT
  const bucket = process.env.S3_BUCKET
  const accessKeyId = process.env.S3_ACCESS_KEY_ID
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null

  return normalize({
    endpoint,
    region: process.env.S3_REGION,
    bucket,
    accessKeyId,
    secretAccessKey,
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL,
    prefix: process.env.S3_PREFIX,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
  })
}

/**
 * Cached so image handling doesn't hit the database once per file. Settings
 * writes call invalidateS3Cache(); the TTL is a backstop for multi-process
 * deployments where the write happened in another worker.
 */
const CACHE_TTL_MS = 30_000
let cache: { value: S3Settings | null; source: S3Source; at: number } | null = null

export function invalidateS3Cache() {
  cache = null
  // The endpoint may have changed, so the pooled client is no longer valid.
  global._s3Client = undefined
}

/**
 * Active configuration. Environment wins over the database so an ops-managed
 * deployment can't be silently redirected by a stale settings row; the UI
 * surfaces the config as read-only in that case.
 */
export async function resolveS3(): Promise<{ config: S3Settings | null; source: S3Source }> {
  const now = Date.now()
  if (cache && now - cache.at < CACHE_TTL_MS) {
    return { config: cache.value, source: cache.source }
  }

  const fromEnv = s3SettingsFromEnv()
  if (fromEnv) {
    cache = { value: fromEnv, source: "env", at: now }
    return { config: fromEnv, source: "env" }
  }

  let config: S3Settings | null = null
  let source: S3Source = null
  try {
    // Imported lazily: storage must stay usable from scripts that never touch the DB.
    const { getStoredS3Config } = await import("./settings")
    const stored = await getStoredS3Config()
    if (stored) {
      config = normalize(stored)
      source = "database"
    }
  } catch {
    // No database yet, or the settings table doesn't exist. Treated as unconfigured.
  }

  cache = { value: config, source, at: now }
  return { config, source }
}

export async function s3Settings(): Promise<S3Settings | null> {
  return (await resolveS3()).config
}

export async function isS3Enabled(): Promise<boolean> {
  return (await s3Settings()) !== null
}

declare global {
  var _s3Client: import("@aws-sdk/client-s3").S3Client | undefined
}

/** The pooled S3 client for this configuration. */
export async function getClient(cfg: S3Settings) {
  if (global._s3Client) return global._s3Client
  const { S3Client } = await import("@aws-sdk/client-s3")
  global._s3Client = new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    forcePathStyle: cfg.forcePathStyle,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  })
  return global._s3Client
}

export function extFor(mimeType: string, hintUrl: string): string {
  const fromUrl = hintUrl.split("?")[0].split("#")[0].split(".").pop()?.toLowerCase() ?? ""
  if (IMAGE_EXTS.includes(fromUrl)) return fromUrl === "jpeg" ? "jpg" : fromUrl
  const bare = mimeType.split(";")[0].trim().toLowerCase()
  return EXT_BY_MIME[bare] ?? "jpg"
}

/** True when the URL already points at our own storage — nothing to re-download. */
export async function isStoredImage(url: string | null | undefined): Promise<boolean> {
  if (!url) return false
  if (url.startsWith("/uploads/")) return true
  const cfg = await s3Settings()
  return cfg ? url.startsWith(`${cfg.publicBaseUrl}/`) : false
}

async function putToS3(
  cfg: S3Settings,
  buffer: Buffer,
  mimeType: string,
  hintUrl: string
): Promise<string | null> {
  const digest = createHash("sha256").update(buffer).digest("hex")
  const ext = extFor(mimeType, hintUrl)
  const key = [cfg.prefix, digest.slice(0, 2), `${digest}.${ext}`].filter(Boolean).join("/")
  const publicUrl = `${cfg.publicBaseUrl}/${key}`

  try {
    const client = await getClient(cfg)
    const { HeadObjectCommand, PutObjectCommand } = await import("@aws-sdk/client-s3")

    // Content-addressed: if the object exists the bytes are identical, skip the PUT.
    try {
      await client.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }))
      return publicUrl
    } catch {
      // Missing (or unreadable) — fall through and let the PUT report any real error.
    }

    await client.send(
      new PutObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
        Body: buffer,
        ContentType: mimeType.split(";")[0].trim() || "application/octet-stream",
        CacheControl: "public, max-age=31536000, immutable",
      })
    )
    return publicUrl
  } catch (err) {
    console.error("[storage] S3 upload failed:", err instanceof Error ? err.message : err)
    return null
  }
}

async function saveLocal(buffer: Buffer, mimeType: string, hintUrl: string): Promise<string | null> {
  try {
    const digest = createHash("sha256").update(buffer).digest("hex")
    const filename = `${digest}.${extFor(mimeType, hintUrl)}`
    const dir = path.join(process.cwd(), "public", "uploads")
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, filename), buffer)
    return `/uploads/${filename}`
  } catch (err) {
    console.error("[storage] local write failed:", err instanceof Error ? err.message : err)
    return null
  }
}

export interface S3TestResult {
  ok: boolean
  /** Human-readable outcome, safe to show in the UI. Never contains the secret. */
  message: string
  /** Set when the round-trip succeeded — the URL the browser would load. */
  sampleUrl?: string
}

/**
 * Round-trip a tiny object: PUT, HEAD, DELETE. Proves credentials, bucket
 * existence and write permission in one go, which is what actually goes wrong.
 *
 * Note this cannot verify that `publicBaseUrl` is reachable from a browser —
 * that depends on your reverse proxy and bucket policy, not on the S3 API.
 */
export async function testS3Connection(input: S3Settings): Promise<S3TestResult> {
  const cfg = normalize(input)
  const key = [cfg.prefix, ".muninn-connection-test"].filter(Boolean).join("/")

  try {
    const { S3Client, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand } =
      await import("@aws-sdk/client-s3")

    const client = new S3Client({
      endpoint: cfg.endpoint,
      region: cfg.region,
      forcePathStyle: cfg.forcePathStyle,
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    })

    await client.send(
      new PutObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
        Body: Buffer.from("muninn"),
        ContentType: "text/plain",
      })
    )
    await client.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }))
    await client.send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }))

    return {
      ok: true,
      message: `Écriture, lecture et suppression réussies sur « ${cfg.bucket} ».`,
      sampleUrl: `${cfg.publicBaseUrl}/${[cfg.prefix, "ab", "abcd….jpg"].filter(Boolean).join("/")}`,
    }
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err)
    return { ok: false, message: raw.slice(0, 300) }
  }
}

/** Persist image bytes and return the URL to store in the DB, or null on failure. */
export async function storeImage(
  buffer: Buffer,
  mimeType: string,
  hintUrl: string
): Promise<string | null> {
  const cfg = await s3Settings()
  if (cfg) {
    const url = await putToS3(cfg, buffer, mimeType, hintUrl)
    if (url) return url
    console.warn("[storage] falling back to local disk for", hintUrl)
  }
  return saveLocal(buffer, mimeType, hintUrl)
}

/**
 * Remove stored files (images under /uploads or in the bucket, videos under
 * /media) once nothing references them any more. Files are content-addressed,
 * so two accounts saving the same picture share one file: the caller deletes
 * the rows first, and each file goes only if nothing in the database still
 * mentions it — the same reference list the storage sweep uses
 * (lib/storage-refs.ts), favicons, snapshots and the login wallpaper included.
 * Best effort: a file that cannot be removed is logged and left, and if the
 * references cannot be read nothing is removed.
 */
export async function deleteUnreferencedFiles(urls: string[]): Promise<number> {
  const { getDB } = await import("./db")
  const { collectReferences } = await import("./storage-refs")
  const { mediaDir } = await import("./media")
  const { unlink } = await import("fs/promises")
  const cfg = await s3Settings()

  let refs: Awaited<ReturnType<typeof collectReferences>>["refs"]
  try {
    refs = (await collectReferences(await getDB(), cfg?.publicBaseUrl ?? null)).refs
  } catch (err) {
    console.error("[storage] could not read references, removing nothing:", err instanceof Error ? err.message : err)
    return 0
  }

  let removed = 0
  for (const url of [...new Set(urls.filter(Boolean))]) {
    const digest = /[0-9a-f]{64}/.exec(url)?.[0]
    if (!digest || refs.digests.has(digest)) continue
    try {
      if (/^\/uploads\/[0-9a-f]{64}\.[a-z0-9]+$/.test(url)) {
        await unlink(path.join(process.cwd(), "public", url))
      } else if (/^\/media\/[0-9a-f]{64}\.[a-z0-9]+$/.test(url)) {
        await unlink(path.join(mediaDir(), url.slice("/media/".length)))
      } else if (cfg && url.startsWith(`${cfg.publicBaseUrl}/`)) {
        const client = await getClient(cfg)
        const { DeleteObjectCommand } = await import("@aws-sdk/client-s3")
        await client.send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: url.slice(cfg.publicBaseUrl.length + 1) }))
      } else continue
      removed++
      // Its grid thumbnails too (lib/thumbs.ts): they would not be served any
      // more, the original being gone, but they would sit on the disk.
      const { removeThumbs } = await import("./thumbs")
      await removeThumbs(url)
    } catch (err) {
      console.error("[storage] could not remove", url, err instanceof Error ? err.message : err)
    }
  }
  return removed
}

/**
 * Size in bytes of a file this server stores (local upload or S3 object),
 * null when the URL is not ours (still on its original site) or the file is
 * gone. For the per-account storage figure.
 */
export async function storedSize(url: string): Promise<number | null> {
  if (url.startsWith("/uploads/")) {
    const name = url.slice("/uploads/".length)
    if (name.includes("..") || name.includes("/") || name.includes("\0")) return null
    try {
      return (await stat(path.join(process.cwd(), "public", "uploads", name))).size
    } catch {
      return null
    }
  }
  const cfg = await s3Settings()
  if (!cfg || !url.startsWith(`${cfg.publicBaseUrl}/`)) return null
  const key = url.slice(cfg.publicBaseUrl.length + 1).split("?")[0]
  try {
    const client = await getClient(cfg)
    const { HeadObjectCommand } = await import("@aws-sdk/client-s3")
    const head = await client.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }))
    return typeof head.ContentLength === "number" ? head.ContentLength : null
  } catch {
    return null
  }
}

/**
 * The bytes of an object this server stored on S3, read through the S3 client
 * rather than over HTTP: the public base URL may well be an internal address,
 * which the outbound guard (lib/safe-fetch.ts) rightly refuses. Null when the
 * URL is not ours or the object is gone.
 */
export async function readStoredObject(url: string): Promise<Buffer | null> {
  const cfg = await s3Settings()
  if (!cfg || !url.startsWith(`${cfg.publicBaseUrl}/`)) return null
  const key = url.slice(cfg.publicBaseUrl.length + 1).split("?")[0]
  try {
    const client = await getClient(cfg)
    const { GetObjectCommand } = await import("@aws-sdk/client-s3")
    const out = await client.send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }))
    const bytes = await out.Body?.transformToByteArray()
    return bytes ? Buffer.from(bytes) : null
  } catch {
    return null
  }
}

/** A wallpaper is one of our stored images, with nothing that could escape a CSS url(). */
export async function isSafeWallpaper(url: string): Promise<boolean> {
  return !/["'()\\\s<>]/.test(url) && !url.includes("..") && (await isStoredImage(url))
}
