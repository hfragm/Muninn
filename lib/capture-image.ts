import sharp from "sharp"
import { analyzeImage, type ImageAnalysis } from "./image-analysis"
import { storeImage } from "./storage"

/**
 * Image bytes sent by a browser with a capture (app/api/capture): the
 * extension downloads a picture the server cannot reach — a shop behind
 * Cloudflare answers the server 403 and the browser 200 — and sends the bytes
 * themselves.
 *
 * Same treatment as /api/upload/image, the phone's upload: decode to trust
 * the bytes rather than their declared type, raster formats only (an SVG is a
 * document that can carry script, and stored images are served from our own
 * origin), metadata stripped, then stored content-addressed and fingerprinted
 * for colour navigation. Kept here rather than imported, since that route's
 * helpers are not exported.
 */

export const MAX_CAPTURE_IMAGE_BYTES = 10 * 1024 * 1024

const MIME_BY_FORMAT: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  heif: "image/heif",
  tiff: "image/tiff",
}

export type StoreBytesResult =
  | { ok: true; image: string; analysis: ImageAnalysis | null }
  | { ok: false; status: number; error: string }

export async function storeImageBytes(buffer: Buffer): Promise<StoreBytesResult> {
  if (buffer.byteLength === 0) return { ok: false, status: 400, error: "Image vide" }
  if (buffer.byteLength > MAX_CAPTURE_IMAGE_BYTES) return { ok: false, status: 413, error: "Image trop lourde (10 Mo maximum)" }

  let format: string | undefined
  try {
    format = (await sharp(buffer).metadata()).format
  } catch {
    format = undefined
  }
  if (!format || !MIME_BY_FORMAT[format]) {
    return { ok: false, status: 415, error: "Ce fichier n'est pas une image prise en charge" }
  }

  // GIFs keep their animation untouched; HEIF and TIFF become JPEG, which
  // every browser can show. Everything else is re-encoded, which drops EXIF.
  let clean = buffer
  let outFormat = format
  if (format !== "gif") {
    const out = format === "heif" || format === "tiff" ? "jpeg" : (format as "jpeg" | "png" | "webp" | "avif")
    try {
      clean = await sharp(buffer).rotate().toFormat(out, out === "jpeg" ? { quality: 92, mozjpeg: true } : {}).toBuffer()
      outFormat = out
    } catch {
      return { ok: false, status: 415, error: "Image illisible" }
    }
  }
  const ext = outFormat === "jpeg" ? "jpg" : outFormat
  // The name only gives the extension; the content decides the address.
  const [image, analysis] = await Promise.all([
    storeImage(clean, MIME_BY_FORMAT[outFormat], `capture.${ext}`),
    analyzeImage(clean),
  ])
  if (!image) return { ok: false, status: 500, error: "Stockage impossible" }
  return { ok: true, image, analysis }
}
