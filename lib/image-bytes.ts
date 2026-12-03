import { readFile } from "fs/promises"
import path from "path"
import { BROWSER_HEADERS, maybeImage, sniffImageType } from "@/lib/fetch-meta"
import { MAX_IMAGE_BYTES, ResponseTooLargeError, readCapped, safeFetch } from "@/lib/safe-fetch"
import { readStoredObject } from "@/lib/storage"

/**
 * Why an image's bytes could not be read, not merely that they could not.
 *
 * "gone" is a statement about the image: the origin says it does not exist
 * (404, 410), the local file is not there, the address is not one we could ever
 * fetch, or it is too big for us. Asking again changes nothing.
 *
 * "transient" is a statement about this moment: a 5xx, a timeout, a refused
 * connection, a resolver blip, an HTML page served under a 200. The image is
 * most likely fine; the one mistake is to write that down as permanent.
 */
export type ImageLoadFailure = "gone" | "transient"
export type ImageLoad = { bytes: Buffer } | { failure: ImageLoadFailure }

/**
 * The bytes of a bookmark image, wherever it lives: a file in public/uploads,
 * our S3 bucket, or an http(s) URL (the original site), with the reason when
 * they cannot be read. The colour backfill needs the reason (see
 * app/api/bookmarks/colors/route.ts); other callers use loadImageBytes.
 */
export async function loadImageBytesWithReason(url: string): Promise<ImageLoad> {
  if (url.startsWith("/uploads/")) {
    const filename = url.slice("/uploads/".length)
    if (filename.includes("..") || filename.includes("\0")) return { failure: "gone" }
    try {
      return { bytes: await readFile(path.join(process.cwd(), "public", "uploads", filename)) }
    } catch (err) {
      // ENOENT is the local 404. Anything else (permissions, a volume not
      // mounted yet) is the disk having a bad moment.
      const code = (err as NodeJS.ErrnoException).code
      return { failure: code === "ENOENT" || code === "ENOTDIR" ? "gone" : "transient" }
    }
  }
  if (url.startsWith("http://") || url.startsWith("https://")) {
    const stored = await readStoredObject(url)
    if (stored) return { bytes: stored }
    return fetchRemote(url)
  }
  // A data: or blob: URI, a relative path from an old import: nothing fetchable.
  return { failure: "gone" }
}

/** As loadImageBytesWithReason, null when the bytes cannot be read, whatever the reason. */
export async function loadImageBytes(url: string): Promise<Buffer | null> {
  const loaded = await loadImageBytesWithReason(url)
  return "bytes" in loaded ? loaded.bytes : null
}

/**
 * Same request as fetchImageBuffer (lib/fetch-meta.ts), through safeFetch, but
 * keeping what fetchImageBuffer throws away: why it failed.
 */
async function fetchRemote(url: string): Promise<ImageLoad> {
  try {
    const res = await safeFetch(
      url,
      { headers: { ...BROWSER_HEADERS, Accept: "image/webp,image/avif,image/*,*/*;q=0.8" } },
      { timeoutMs: 10_000 }
    )
    if (!res.ok) {
      await res.body?.cancel().catch(() => {})
      // The origin saying the image does not exist is taken at its word. Any
      // other refusal (5xx, a 429, the 403 of a hotlink guard on a bad day) goes
      // through the attempt counter, so a permanent one still ends parked.
      return { failure: res.status === 404 || res.status === 410 ? "gone" : "transient" }
    }
    // A 200 carrying HTML: an interstitial, a captcha, an error page. Binary
    // without a type is read and judged on its signature.
    const declared = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase()
    if (!declared.startsWith("image/") && !maybeImage(declared)) {
      await res.body?.cancel().catch(() => {})
      return { failure: "transient" }
    }
    const buffer = await readCapped(res, MAX_IMAGE_BYTES, "L'image")
    if (buffer.byteLength === 0) return { failure: "transient" }
    if (!declared.startsWith("image/") && !sniffImageType(buffer)) return { failure: "transient" }
    return { bytes: buffer }
  } catch (err) {
    // Too big is the same answer every time. Timeouts, DNS, refused or reset
    // connections, and addresses refused today say nothing for sure about the
    // image: the counter decides.
    return { failure: err instanceof ResponseTooLargeError ? "gone" : "transient" }
  }
}
