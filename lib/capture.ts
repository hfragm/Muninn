import { NextResponse } from "next/server"
import { bearerUser, currentUser, type SessionUser } from "./session"

/**
 * Who may call /api/capture, and how.
 *
 * Three kinds of caller reach it:
 *
 *   - the /capture window, on Muninn's own origin: the usual session cookie;
 *   - the browser extension, from `chrome-extension://…` or `moz-extension://…`:
 *     a bearer token from /api/mobile/token, and nothing else. The answers carry
 *     CORS headers for that origin only, and never `Allow-Credentials`: a cookie
 *     the browser might attach is not looked at;
 *   - anything else with an Origin header — some web page: refused outright,
 *     with no CORS header, so it can neither act nor read.
 *
 * An extension origin is not a secret and cannot be pinned (Firefox gives each
 * install a random one), so it opens nothing by itself: the token does.
 */

const EXTENSION_ORIGIN = /^(chrome-extension|moz-extension):\/\/[a-z0-9-]{1,64}$/i

export function isExtensionOrigin(origin: string | null): origin is string {
  return !!origin && EXTENSION_ORIGIN.test(origin)
}

/** The host this request was addressed to, as the browser saw it (behind a reverse proxy too). */
export function requestHost(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
  return forwarded || request.headers.get("host") || null
}

export function isSameOrigin(request: Request, origin: string): boolean {
  // Set by the browser itself, which a page cannot forge: right even behind
  // a reverse proxy that rewrites Host without saying so.
  if (request.headers.get("sec-fetch-site") === "same-origin") return true
  try {
    return new URL(origin).host === requestHost(request)
  } catch {
    return false
  }
}

export function corsHeaders(origin: string | null): Record<string, string> {
  if (!isExtensionOrigin(origin)) return {}
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  }
}

export type CaptureCaller =
  | { ok: true; user: SessionUser; origin: string | null }
  | { ok: false; response: Response }

/** JSON answer, with the CORS headers this caller is entitled to. */
export function reply(origin: string | null, body: unknown, status = 200): NextResponse {
  const res = NextResponse.json(body, { status })
  for (const [k, v] of Object.entries(corsHeaders(origin))) res.headers.set(k, v)
  return res
}

export async function captureCaller(request: Request): Promise<CaptureCaller> {
  const origin = request.headers.get("origin")
  if (isExtensionOrigin(origin)) {
    const user = await bearerUser(request.headers.get("authorization"))
    if (!user) return { ok: false, response: reply(origin, { error: "Unauthorized" }, 401) }
    return { ok: true, user, origin }
  }
  // A web page elsewhere (or a sandboxed one, Origin "null"): no CORS, no
  // cookie, no work done.
  if (origin && !isSameOrigin(request, origin)) {
    return { ok: false, response: NextResponse.json({ error: "Origine refusée" }, { status: 403 }) }
  }
  const user = await currentUser()
  if (!user) return { ok: false, response: reply(null, { error: "Unauthorized" }, 401) }
  return { ok: true, user, origin: null }
}

/** The preflight: answered for extension origins only. */
export function preflight(request: Request): Response {
  const origin = request.headers.get("origin")
  if (!isExtensionOrigin(origin)) return new Response(null, { status: 403 })
  return new Response(null, { status: 204, headers: corsHeaders(origin) })
}

// ---------------------------------------------------------------------------
// The payload

export const MAX_IMAGES = 20
export const MAX_FILES = 10
/** Videos per capture: each is a copy of up to 2 GB, made while the person waits. */
export const MAX_VIDEOS = 5
/** A whole request: ten images of 10 MB would be too much for one save; this is plenty for a few. */
export const MAX_BODY_BYTES = 25 * 1024 * 1024
const MAX_URL = 2048

export interface CaptureImage {
  /** The image's address on the page, when it has one: downloaded by the server, or kept as is. */
  url: string | null
  /** Multipart field holding its bytes, read by the browser. */
  file: string | null
}

export interface CaptureVideo {
  /** The video file's address, as the browser played it: copied by the server. */
  url: string
  /** Its poster's address, when the page names one. */
  poster: string | null
  /** Multipart field holding a poster the browser read (the poster's bytes, or a frame of the video). */
  posterFile: string | null
}

export interface CapturePayload {
  url: string
  title: string
  description: string | null
  images: CaptureImage[]
  /** Video files of the page to keep: one plume each, after the images. */
  videos: CaptureVideo[]
  collectionIds: string[]
  tagIds: string[]
  /** Tag names, created in the account when missing. */
  tags: string[]
  listIds: string[]
  /** When the link is already a plume: put that one into `listIds` instead of answering 409. */
  addExistingToLists: boolean
  /** Every plume of this capture marked « Sensible » on its own (lib/nsfw.ts). */
  nsfw: boolean
}

export class PayloadError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

/**
 * An absolute http(s) address, or null. Returned as sent (trimmed), not
 * re-serialised: duplicates are found by comparing the link exactly, as
 * POST /api/bookmarks does, and `new URL()` would add a slash here and there.
 */
export function httpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const v = raw.trim()
  if (!v || v.length > MAX_URL) return null
  try {
    const u = new URL(v)
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname ? v : null
  } catch {
    return null
  }
}

const UUID = /^[0-9a-f-]{36}$/i

function ids(raw: unknown, what: string): string[] {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw) || raw.length > 50 || !raw.every((x) => typeof x === "string" && UUID.test(x))) {
    throw new PayloadError(`${what} : identifiants invalides`)
  }
  return [...new Set(raw as string[])]
}

function text(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null
  // Control characters out, whitespace folded: this is a title, not a document.
  const v = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim()
  return v ? v.slice(0, max) : null
}

export function parsePayload(body: unknown, fileFields: Set<string>): CapturePayload {
  if (!body || typeof body !== "object") throw new PayloadError("Corps de requête illisible")
  const b = body as Record<string, unknown>

  const url = httpUrl(b.url)
  if (!url) throw new PayloadError("Adresse de la page invalide (http ou https attendu)")

  const rawImages = b.images === undefined ? (b.image ? [b.image] : []) : b.images
  if (!Array.isArray(rawImages)) throw new PayloadError("images : liste attendue")
  if (rawImages.length > MAX_IMAGES) throw new PayloadError(`Au plus ${MAX_IMAGES} images par capture`)
  const images: CaptureImage[] = rawImages.map((entry) => {
    const o = typeof entry === "string" ? { url: entry } : (entry as Record<string, unknown> | null)
    if (!o || typeof o !== "object") throw new PayloadError("images : entrée invalide")
    const file = typeof o.file === "string" && o.file ? o.file : null
    if (file && !fileFields.has(file)) throw new PayloadError(`images : fichier « ${file.slice(0, 40)} » absent`)
    let imageUrl: string | null = null
    if (o.url !== undefined && o.url !== null && o.url !== "") {
      imageUrl = httpUrl(o.url)
      if (!imageUrl) throw new PayloadError("Adresse d'image invalide (http ou https attendu)")
    }
    if (!imageUrl && !file) throw new PayloadError("images : ni adresse ni fichier")
    return { url: imageUrl, file }
  })

  const rawVideos = b.videos === undefined || b.videos === null ? [] : b.videos
  if (!Array.isArray(rawVideos)) throw new PayloadError("videos : liste attendue")
  if (rawVideos.length > MAX_VIDEOS) throw new PayloadError(`Au plus ${MAX_VIDEOS} vidéos par capture`)
  const videos: CaptureVideo[] = rawVideos.map((entry) => {
    const o = typeof entry === "string" ? { url: entry } : (entry as Record<string, unknown> | null)
    if (!o || typeof o !== "object") throw new PayloadError("videos : entrée invalide")
    const videoUrl = httpUrl(o.url)
    if (!videoUrl) throw new PayloadError("Adresse de vidéo invalide (http ou https attendu)")
    let poster: string | null = null
    if (o.poster !== undefined && o.poster !== null && o.poster !== "") {
      poster = httpUrl(o.poster)
      if (!poster) throw new PayloadError("Adresse d'affiche invalide (http ou https attendu)")
    }
    const posterFile = typeof o.posterFile === "string" && o.posterFile ? o.posterFile : null
    if (posterFile && !fileFields.has(posterFile)) throw new PayloadError(`videos : fichier « ${posterFile.slice(0, 40)} » absent`)
    return { url: videoUrl, poster, posterFile }
  })

  const tagNames = b.tags === undefined ? [] : b.tags
  if (!Array.isArray(tagNames) || tagNames.length > 30 || !tagNames.every((t) => typeof t === "string")) {
    throw new PayloadError("tags : liste de noms attendue")
  }

  return {
    url,
    title: text(b.title, 500) ?? new URL(url).hostname,
    description: text(b.description, 2000),
    images,
    videos,
    collectionIds: ids(b.collectionIds, "Collections"),
    tagIds: ids(b.tagIds, "Tags"),
    tags: [...new Set((tagNames as string[]).map((t) => t.trim().slice(0, 100)).filter(Boolean))],
    listIds: ids(b.listIds, "Listes"),
    addExistingToLists: b.addExistingToLists === true,
    nsfw: b.nsfw === true,
  }
}

/**
 * The request body, read whole but never past `max` bytes: this route is left
 * out of proxy.ts (which would buffer and silently truncate at 10 MB), so it
 * bounds what it reads itself, declared length or not.
 */
export async function readBody(request: Request, max: number): Promise<Buffer> {
  const declared = Number(request.headers.get("content-length") ?? "0")
  if (declared > max) throw new PayloadError("Envoi trop lourd", 413)
  if (!request.body) return Buffer.alloc(0)
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel().catch(() => {})
      throw new PayloadError("Envoi trop lourd", 413)
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}
