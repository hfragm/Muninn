import { currentUser, unauthorized } from "@/lib/session"
import { analyzeImage } from "@/lib/image-analysis"
import { storeImage } from "@/lib/storage"
import { NextResponse } from "next/server"
import sharp from "sharp"

/**
 * Store an image sent from a device — a photo or screenshot shared to the
 * phone app — and fingerprint it, exactly like an image fetched from a page:
 * same content-addressed storage, same colour and perceptual hash.
 *
 * multipart/form-data with one `file` field. Returns `{ image, analysis }`,
 * the same shape as /api/fetch-meta/image, ready for POST /api/bookmarks.
 *
 * `?store=0` analyses without storing and returns `{ analysis }` only. The
 * phone app uses it to read the colour of something seen through the camera:
 * a throwaway photo that must not end up in the bucket.
 */

/**
 * proxy.ts buffers request bodies up to Next's default 10 MB and silently
 * truncates beyond it. The app scales images down before sending, so a larger
 * body is a client bug: refuse it plainly rather than parse half a file.
 */
const MAX_BYTES = 10 * 1024 * 1024

/**
 * Raster formats only. SVG is refused on purpose: it is a document that can
 * carry script, and stored images are served back from our own origin.
 */
const MIME_BY_FORMAT: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  heif: "image/heif",
  tiff: "image/tiff",
}

export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const declared = Number(request.headers.get("content-length") ?? "0")
  if (declared > MAX_BYTES) {
    return NextResponse.json({ error: "Image trop lourde (10 Mo maximum)" }, { status: 413 })
  }

  let file: FormDataEntryValue | null
  try {
    file = (await request.formData()).get("file")
  } catch {
    return NextResponse.json({ error: "Envoi illisible" }, { status: 400 })
  }
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "Champ « file » manquant" }, { status: 400 })
  }

  const buffer = Buffer.from(await file.arrayBuffer())
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
    return NextResponse.json({ error: "Image vide ou trop lourde" }, { status: 413 })
  }

  // Trust the bytes, not the declared type: decode them.
  let format: string | undefined
  try {
    format = (await sharp(buffer).metadata()).format
  } catch {
    format = undefined
  }
  const mimeType = format ? MIME_BY_FORMAT[format] : undefined
  if (!mimeType) {
    return NextResponse.json({ error: "Ce fichier n'est pas une image prise en charge" }, { status: 415 })
  }

  if (new URL(request.url).searchParams.get("store") === "0") {
    const analysis = await analyzeImage(buffer)
    if (!analysis) return NextResponse.json({ error: "Analyse impossible" }, { status: 422 })
    return NextResponse.json({ analysis })
  }

  // Drop the metadata before storing: a phone photo's EXIF can carry the GPS
  // position where it was taken, and stored images are served to anyone who
  // has the URL. The orientation is applied first so nothing turns sideways.
  // A plume's place, when wanted, lives in the database, private. GIFs keep
  // their animation untouched; HEIF and TIFF become JPEG, which every
  // browser can show.
  let clean = buffer
  let outFormat = format!
  if (format !== "gif") {
    const out = format === "heif" || format === "tiff" ? "jpeg" : (format as "jpeg" | "png" | "webp" | "avif")
    try {
      clean = await sharp(buffer).rotate().toFormat(out, out === "jpeg" ? { quality: 92, mozjpeg: true } : {}).toBuffer()
      outFormat = out
    } catch {
      return NextResponse.json({ error: "Image illisible" }, { status: 415 })
    }
  }
  const ext = outFormat === "jpeg" ? "jpg" : outFormat
  const [image, analysis] = await Promise.all([storeImage(clean, MIME_BY_FORMAT[outFormat], `upload.${ext}`), analyzeImage(clean)])
  if (!image) return NextResponse.json({ error: "Stockage impossible" }, { status: 500 })

  return NextResponse.json({ image, analysis }, { status: 201 })
}
