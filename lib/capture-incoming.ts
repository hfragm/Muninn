/**
 * What the /capture window receives from the page it was opened on.
 *
 * The bookmarklet reads the page in the visitor's own browser and opens
 * /capture with the result in the URL fragment: `#d=<JSON, URI-encoded>`.
 *
 * Why the fragment, and not the query string or postMessage:
 *
 *   - the fragment never leaves the browser. A query string travels to the
 *     server — where Node refuses a request line past 16 KB, which forty image
 *     addresses from a shop page can exceed — and into its logs;
 *   - postMessage needs `window.opener`, which a page sending
 *     `Cross-Origin-Opener-Policy: same-origin` severs (shops behind
 *     Cloudflare often do), and a handshake whose timing can fail. The
 *     fragment is in the URL the window opens with: nothing to wait for.
 *
 * It is data typed into an address bar, as far as this page is concerned: any
 * page can open /capture with a fragment of its choosing. So everything is
 * checked here (http/https addresses only, lengths capped), nothing in it is
 * ever executed or put in the DOM as HTML, and nothing is saved until the
 * person presses « Enregistrer » with the link in front of them.
 */

export interface Incoming {
  url: string
  title: string
  description: string
  /** Candidate images, best first: the page's declared image, then large visible ones. */
  images: string[]
  /**
   * Video files the page played or declared (og:video, <video>), with their
   * poster. Streams and blob: addresses never get here: the browser cannot
   * hand those over as one file.
   */
  videos: { url: string; poster: string | null }[]
}

export const MAX_INCOMING_IMAGES = 40
export const MAX_INCOMING_VIDEOS = 10
/** HLS and DASH playlists: segments, not a file to copy. */
const STREAM = /\.(m3u8|mpd)(\?|$)/i

export function httpAddress(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const v = raw.trim()
  if (!v || v.length > 2048) return null
  try {
    const u = new URL(v)
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname ? v : null
  } catch {
    return null
  }
}

function str(raw: unknown, max: number): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, max) : ""
}

/** A checked Incoming from untrusted input, or null when there is no usable page address. */
export function parseIncoming(raw: unknown): Incoming | null {
  if (!raw || typeof raw !== "object") return null
  const o = raw as Record<string, unknown>
  const url = httpAddress(o.url)
  if (!url) return null
  const images: string[] = []
  const list = Array.isArray(o.images) ? o.images : []
  for (const candidate of [o.image, ...list]) {
    const u = httpAddress(candidate)
    if (u && !images.includes(u)) images.push(u)
    if (images.length >= MAX_INCOMING_IMAGES) break
  }
  const videos: Incoming["videos"] = []
  for (const candidate of Array.isArray(o.videos) ? o.videos : []) {
    const v: Record<string, unknown> = candidate && typeof candidate === "object" ? (candidate as Record<string, unknown>) : { url: candidate }
    const u = httpAddress(v.url)
    if (!u || STREAM.test(u) || videos.some((x) => x.url === u)) continue
    videos.push({ url: u, poster: httpAddress(v.poster) })
    if (videos.length >= MAX_INCOMING_VIDEOS) break
  }
  return { url, title: str(o.title, 500), description: str(o.description, 2000), images, videos }
}

/** From `#d=…`, or from `?url=&title=&image=` for a link typed or shared by hand. */
export function readIncoming(location: { hash: string; search: string }): Incoming | null {
  if (location.hash.startsWith("#d=")) {
    try {
      return parseIncoming(JSON.parse(decodeURIComponent(location.hash.slice(3))))
    } catch {
      return null
    }
  }
  const q = new URLSearchParams(location.search)
  if (!q.get("url")) return null
  return parseIncoming({ url: q.get("url"), title: q.get("title"), description: q.get("description"), image: q.get("image") })
}
