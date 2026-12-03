import { analyzeImage, type ImageAnalysis } from "./image-analysis"
import {
  assertPublicUrl,
  MAX_HTML_BYTES,
  MAX_HTML_HEAD_BYTES,
  MAX_IMAGE_BYTES,
  readCapped,
  readHtmlHead,
  safeFetch,
} from "./safe-fetch"
import { isStoredImage, storeImage } from "./storage"
import { MAX_VIDEO_BYTES, NotAVideo, storeVideo, VideoTooLarge } from "./media"

export const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7",
  "Accept-Encoding": "gzip, deflate, br",
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
}

/**
 * Named entities worth knowing in titles and descriptions. Numeric ones
 * (&#39; &#x2019;) are decoded generically below.
 */
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0",
  laquo: "«", raquo: "»", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  ndash: "–", mdash: "—", hellip: "…", middot: "·", euro: "€", copy: "©", reg: "®",
  agrave: "à", acirc: "â", aelig: "æ", ccedil: "ç", egrave: "è", eacute: "é", ecirc: "ê", euml: "ë",
  icirc: "î", iuml: "ï", ocirc: "ô", oelig: "œ", ugrave: "ù", ucirc: "û", uuml: "ü", yuml: "ÿ",
  Agrave: "À", Acirc: "Â", Ccedil: "Ç", Egrave: "È", Eacute: "É", Ecirc: "Ê", Icirc: "Î", Ocirc: "Ô", Ucirc: "Û",
}

/** Turn `l&#39;hiver &amp; co` into `l'hiver & co`. Unknown entities are left as written. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole
    }
    return NAMED_ENTITIES[code] ?? whole
  })
}

/** One <meta> tag, quoted values allowed to hold a `>`. Linear: no backtracking across tags. */
const META_TAG = /<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi
/** One attribute of a tag: name, then a double-quoted, single-quoted or bare value. */
const ATTR = /([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/g

/** Longest title and description kept: past this it is page text, not metadata. */
const MAX_META_CHARS = 2000

/**
 * The attributes of every <meta> tag on the page, read tag by tag.
 *
 * A value runs exactly to its own closing quote, so an apostrophe inside a
 * double-quoted title stays, and a value can never run on into the next tags.
 * The previous single regex could: with `content` first (Pinterest's order),
 * a lazy match grew past its quote and swallowed scripts until it met the
 * wanted name, filling titles with code and backtracking over the whole page.
 */
function metaTags(html: string): Record<string, string>[] {
  const tags: Record<string, string>[] = []
  for (const tag of html.matchAll(META_TAG)) {
    const attrs: Record<string, string> = {}
    for (const a of tag[0].slice(5).matchAll(ATTR)) {
      attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? ""
    }
    tags.push(attrs)
  }
  return tags
}

/** The `content` of the first <meta> matching one of the given attribute pairs, in the order given. */
function extractMeta(html: string, ...attrs: [string, string][]): string | null {
  const tags = metaTags(html)
  for (const [attrName, attrValue] of attrs) {
    const want = attrValue.toLowerCase()
    for (const t of tags) {
      if ((t[attrName] ?? "").toLowerCase() !== want) continue
      const value = decodeEntities((t.content ?? "").trim())
      if (value) return value.slice(0, MAX_META_CHARS)
    }
  }
  return null
}

export function extractTitle(html: string): string | null {
  const og = extractMeta(html, ["property", "og:title"], ["name", "twitter:title"])
  if (og) return og
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i)
  return m ? decodeEntities(m[1].trim()).slice(0, MAX_META_CHARS) : null
}

export function extractDescription(html: string): string | null {
  return extractMeta(
    html,
    ["property", "og:description"],
    ["name", "twitter:description"],
    ["name", "description"]
  )
}

/** Obvious non-content: tracking pixels, sprites, spacers, UI chrome. */
const JUNK_IMAGE = /(sprite|pixel|spacer|blank|1x1|tracking|beacon|analytics|badge|logo|avatar|icon|favicon|placeholder)/i

/** Pull the largest URL out of a srcset, which is where the usable resolution is. */
function largestFromSrcset(srcset: string): string | null {
  const best = srcset
    .split(",")
    .map((part) => {
      const [url, descriptor] = part.trim().split(/\s+/)
      // « 800w » is a width; « 2x » a density, ranked as a thousand pixels per x.
      const width = descriptor?.endsWith("w")
        ? parseInt(descriptor)
        : descriptor?.endsWith("x")
          ? parseFloat(descriptor) * 1000
          : 0
      return { url, width: Number.isFinite(width) ? width : 0 }
    })
    .filter((c) => c.url)
    .sort((a, b) => b.width - a.width)[0]
  return best?.url ?? null
}

/**
 * Every plausible content image on the page, best first.
 *
 * Returns absolute URLs and does **not** download anything. A gallery page can
 * carry dozens of images; fetching and storing them all to show a chooser would
 * cost far more than it saves, so only the one you pick is ever persisted.
 *
 * Ordering matters more than completeness here: og:image is the page's own
 * declaration of what it is about, so it leads, and the rest follow in document
 * order. Junk is dropped rather than ranked low — a chooser full of tracking
 * pixels is worse than a short list.
 */
export function extractAllImages(html: string, baseUrl: string, limit = 40): string[] {
  const seen = new Set<string>()
  const out: string[] = []

  const push = (raw: string | null | undefined) => {
    if (!raw || out.length >= limit) return
    const trimmed = raw.trim()
    if (!trimmed || trimmed.startsWith("data:")) return

    let abs: string
    try {
      abs = new URL(trimmed, baseUrl).toString()
    } catch {
      return
    }
    if (seen.has(abs) || JUNK_IMAGE.test(abs)) return
    seen.add(abs)
    out.push(abs)
  }

  // The page's own pick first.
  for (const re of [
    /<meta[^>]+property=["']og:image(?::url)?["'][^>]+content=["']([^"']+)["']/gi,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::url)?["']/gi,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/gi,
  ]) {
    for (const m of html.matchAll(re)) push(m[1])
  }

  // <img>, preferring srcset's largest over src.
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0]

    // Skip anything the markup itself declares as small — thumbnails and icons.
    const w = tag.match(/\bwidth=["']?(\d+)/i)
    const h = tag.match(/\bheight=["']?(\d+)/i)
    if ((w && parseInt(w[1]) < 200) || (h && parseInt(h[1]) < 200)) continue

    // Lazy loading keeps the real address in a data- attribute and puts a
    // placeholder in src: the data- ones first, the largest of a srcset first.
    const attr = (name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1]
    const srcset = attr("data-srcset") ?? attr("data-lazy-srcset") ?? attr("srcset")
    const fromSet = srcset ? largestFromSrcset(srcset) : null
    push(
      fromSet ??
        attr("data-old-hires") ??
        attr("data-src") ??
        attr("data-lazy-src") ??
        attr("data-original") ??
        attr("data-lazy") ??
        attr("src")
    )
  }

  // <picture><source srcset>
  for (const m of html.matchAll(/<source\b[^>]*\bsrcset=["']([^"']+)["'][^>]*>/gi)) {
    push(largestFromSrcset(m[1]))
  }

  return out
}

/** A video found on a page: a file we can copy, and its poster when the page names one. */
export interface VideoCandidate {
  /** Absolute address of the file itself (mp4, webm, mov, m4v, 3gp). */
  url: string
  /** Absolute address of its still image, when the page declares one. */
  poster: string | null
}

/** File extensions of videos the store accepts (lib/media.ts sniffs mp4, mov, webm, 3gp). */
const VIDEO_FILE = /\.(mp4|m4v|webm|mov|3gp)$/i
/** Declared types of those same containers. */
const VIDEO_MIME_OK = /^video\/(mp4|webm|quicktime|3gpp|x-m4v)$/i
/** Streams (HLS, DASH) and players: lists of segments or pages, not one file to copy. */
const VIDEO_STREAM = /\.(m3u8|mpd|f4m|ism)(\/|$)|\/manifest(\(|\.)/i
const STREAM_MIME = /mpegurl|dash\+xml|x-shockwave-flash|text\/html/i

/** At most this many videos are offered per page. */
const MAX_PAGE_VIDEOS = 10

/**
 * Whether an address (and its declared type, if any) is a video file we can
 * copy as is. A declared video type is enough for an address without an
 * extension (CDNs); an extension is enough when no type is given. Streams
 * (.m3u8, .mpd), Ogg (not in the store's formats) and anything declared as
 * a page or a player are refused.
 */
export function isCopyableVideo(address: string, declaredType?: string | null): boolean {
  let u: URL
  try {
    u = new URL(address)
  } catch {
    return false
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false
  const path = u.pathname
  if (VIDEO_STREAM.test(path)) return false
  const type = (declaredType ?? "").split(";")[0].trim().toLowerCase()
  if (type) {
    if (STREAM_MIME.test(type)) return false
    if (VIDEO_MIME_OK.test(type)) return true
    // video/ogg, video/x-flv…: not a container the store keeps.
    if (type.startsWith("video/")) return false
    // application/octet-stream and the like: the extension decides.
  }
  return VIDEO_FILE.test(path)
}

/** The first image address in a schema.org value: a string, a list, or an ImageObject. */
function jsonLdUrl(v: unknown): string | null {
  if (!v) return null
  if (typeof v === "string") return v
  if (Array.isArray(v)) {
    for (const x of v) {
      const found = jsonLdUrl(x)
      if (found) return found
    }
    return null
  }
  if (typeof v === "object") {
    const o = v as Record<string, unknown>
    return jsonLdUrl(o.url ?? o.contentUrl)
  }
  return null
}

/** The attributes of one tag's opening text, names lower-cased, entities decoded. */
function tagAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (const a of tag.replace(/^<[a-z0-9]+/i, "").matchAll(ATTR)) {
    attrs[a[1].toLowerCase()] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? "")
  }
  return attrs
}

/**
 * Every video file on the page that can be copied, best first, with its
 * poster when known. Nothing is downloaded here.
 *
 * Read, in this order:
 *   - og:video:secure_url / og:video:url / og:video, with og:video:type when
 *     given; og:image is its poster;
 *   - twitter:player:stream (with its content_type); twitter:image is its poster;
 *   - each <video>: its `src`, else the first copyable <source> (one video
 *     per element, not one per format), and its `poster`; players the markup
 *     declares as thumbnails (under 200 × 100) are skipped;
 *   - schema.org VideoObject (JSON-LD, also inside @graph or as an article's
 *     `video`): contentUrl, with thumbnailUrl as poster.
 *
 * Left out, by design: blob: and data: addresses (they exist only inside the
 * page that made them), HLS and DASH streams (.m3u8, .mpd — a playlist of
 * segments, not a file), and embedded players (YouTube, Vimeo iframes,
 * og:video pointing at an HTML player): there is no file to copy behind them.
 */
export function extractVideos(html: string, baseUrl: string, limit = MAX_PAGE_VIDEOS): VideoCandidate[] {
  const out: VideoCandidate[] = []
  const index = new Map<string, number>()
  const push = (raw: string | null | undefined, type: string | null | undefined, poster: string | null | undefined) => {
    if (out.length >= limit) return
    const abs = absolutize(raw ? decodeEntities(raw) : raw, baseUrl)
    if (!abs || !isCopyableVideo(abs, type)) return
    const still = absolutize(poster ? decodeEntities(poster) : poster, baseUrl)
    // og:video and og:video:secure_url often name one file over http and https.
    const key = abs.replace(/^https?:/, "")
    const known = index.get(key)
    if (known !== undefined) {
      // The same file named twice (og:video and the <video> tag): keep a poster if one has it.
      if (!out[known].poster && still) out[known].poster = still
      return
    }
    index.set(key, out.length)
    out.push({ url: abs, poster: still })
  }

  const tags = metaTags(html)
  const metaValue = (key: string, ...names: string[]) => {
    for (const name of names) {
      const t = tags.find((m) => (m[key] ?? "").toLowerCase() === name)
      const v = t?.content?.trim()
      if (v) return v
    }
    return null
  }
  const ogType = metaValue("property", "og:video:type") ?? metaValue("name", "og:video:type")
  const ogPoster = metaValue("property", "og:image", "og:image:url", "og:image:secure_url") ?? metaValue("name", "twitter:image", "twitter:image:src")
  for (const name of ["og:video:secure_url", "og:video:url", "og:video"]) {
    for (const t of tags) {
      if ((t.property ?? t.name ?? "").toLowerCase() === name) push(t.content, ogType, ogPoster)
    }
  }
  push(
    metaValue("name", "twitter:player:stream") ?? metaValue("property", "twitter:player:stream"),
    metaValue("name", "twitter:player:stream:content_type") ?? metaValue("property", "twitter:player:stream:content_type"),
    metaValue("name", "twitter:image", "twitter:image:src") ?? ogPoster
  )

  // <video …>…</video>, or a <video> left unclosed: up to the next <video.
  for (const m of html.matchAll(/<video\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)(?=<\/video>|<video\b|$)/gi)) {
    const attrs = tagAttrs(`<video${m[1]}>`)
    // A player drawn as a thumbnail (a file history, a playlist row) is a
    // copy of a larger one on the page, as small images are skipped.
    if (parseInt(attrs.width) < 200 || parseInt(attrs.height) < 100) continue
    const before = out.length
    if (attrs.src) push(attrs.src, attrs.type, attrs.poster)
    if (out.length === before) {
      for (const s of m[2].matchAll(/<source\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
        const a = tagAttrs(s[0])
        const n = out.length
        push(a.src, a.type, attrs.poster)
        const seen = a.src ? absolutize(decodeEntities(a.src), baseUrl)?.replace(/^https?:/, "") : null
        if (out.length > n || (seen && index.has(seen))) break
      }
    }
  }

  // schema.org VideoObject.
  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 5 || out.length >= limit) return
    if (Array.isArray(node)) {
      for (const n of node) visit(n, depth + 1)
      return
    }
    const o = node as Record<string, unknown>
    const kind = o["@type"]
    const isVideo = kind === "VideoObject" || (Array.isArray(kind) && kind.includes("VideoObject"))
    if (isVideo && typeof o.contentUrl === "string") {
      push(o.contentUrl, typeof o.encodingFormat === "string" ? o.encodingFormat : null, jsonLdUrl(o.thumbnailUrl) ?? jsonLdUrl(o.thumbnail) ?? jsonLdUrl(o.image))
    }
    visit(o["@graph"], depth + 1)
    visit(o.video, depth + 1)
    visit(o.mainEntity, depth + 1)
    visit(o.associatedMedia, depth + 1)
  }
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(m[1].trim()), 0)
    } catch {
      // Hand-written JSON-LD is often invalid; the next block may not be.
    }
  }

  return out
}

export function extractImage(html: string): string | null {
  return extractMeta(
    html,
    ["property", "og:image"],
    ["name", "twitter:image"],
    ["name", "twitter:image:src"],
    ["property", "og:image:url"],
    ["itemprop", "image"]
  )
}

/** The page's own image declarations that are not <meta>: <link rel="image_src">. */
export function extractLinkImage(html: string): string | null {
  for (const m of html.matchAll(/<link\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const tag = m[0]
    if (!/\brel\s*=\s*["']?image_src\b/i.test(tag)) continue
    const href = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
    const value = href?.[1] ?? href?.[2] ?? href?.[3]
    if (value) return decodeEntities(value.trim())
  }
  return null
}

/**
 * The image of a schema.org description (<script type="application/ld+json">),
 * which product, recipe and article pages often carry instead of og:image:
 * `image` as a string, a list, or an ImageObject, at the top or in @graph.
 */
export function extractJsonLdImage(html: string): string | null {
  const pick = (v: unknown): string | null => {
    if (!v) return null
    if (typeof v === "string") return v
    if (Array.isArray(v)) {
      for (const x of v) {
        const found = pick(x)
        if (found) return found
      }
      return null
    }
    if (typeof v === "object") {
      const o = v as Record<string, unknown>
      return pick(o.url ?? o.contentUrl ?? o.thumbnailUrl)
    }
    return null
  }
  const visit = (node: unknown, depth: number): string | null => {
    if (!node || typeof node !== "object" || depth > 4) return null
    if (Array.isArray(node)) {
      for (const n of node) {
        const found = visit(n, depth + 1)
        if (found) return found
      }
      return null
    }
    const o = node as Record<string, unknown>
    return pick(o.image) ?? pick(o.thumbnailUrl) ?? visit(o["@graph"], depth + 1) ?? visit(o.mainEntity, depth + 1)
  }
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const found = visit(JSON.parse(m[1].trim()), 0)
      if (found) return found
    } catch {
      // Hand-written JSON-LD is often invalid; the next block may not be.
    }
  }
  return null
}

/**
 * oEmbed providers that answer without a key, for pages that draw everything
 * in JavaScript (TikTok) or that we may not read. Discovery through the page's
 * own <link type="application/json+oembed"> covers the rest.
 */
const OEMBED_PROVIDERS: { host: RegExp; endpoint: string }[] = [
  { host: /(^|\.)(youtube\.com|youtu\.be)$/i, endpoint: "https://www.youtube.com/oembed?format=json&url=" },
  { host: /(^|\.)vimeo\.com$/i, endpoint: "https://vimeo.com/api/oembed.json?url=" },
  { host: /(^|\.)tiktok\.com$/i, endpoint: "https://www.tiktok.com/oembed?url=" },
  { host: /(^|\.)dailymotion\.com$|(^|\.)dai\.ly$/i, endpoint: "https://www.dailymotion.com/services/oembed?format=json&url=" },
  { host: /(^|\.)soundcloud\.com$/i, endpoint: "https://soundcloud.com/oembed?format=json&url=" },
  { host: /(^|\.)spotify\.com$/i, endpoint: "https://open.spotify.com/oembed?url=" },
  { host: /(^|\.)flickr\.com$|(^|\.)flic\.kr$/i, endpoint: "https://www.flickr.com/services/oembed/?format=json&url=" },
]

/** The oEmbed address for a page: declared by the page, else a known provider. */
export function oembedEndpoint(pageUrl: string, html: string | null): string | null {
  if (html) {
    for (const m of html.matchAll(/<link\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
      const tag = m[0]
      if (!/application\/json\+oembed/i.test(tag)) continue
      const href = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i)
      const value = href?.[1] ?? href?.[2]
      if (value) {
        try {
          return new URL(decodeEntities(value), pageUrl).toString()
        } catch {
          // fall through to the known providers
        }
      }
    }
  }
  let host: string
  try {
    host = new URL(pageUrl).hostname
  } catch {
    return null
  }
  const provider = OEMBED_PROVIDERS.find((p) => p.host.test(host))
  return provider ? provider.endpoint + encodeURIComponent(pageUrl) : null
}

/** Title and thumbnail from oEmbed, or nothing. Never throws. */
export async function fetchOembed(pageUrl: string, html: string | null): Promise<{ title: string | null; image: string | null } | null> {
  const endpoint = oembedEndpoint(pageUrl, html)
  if (!endpoint) return null
  try {
    const res = await safeFetch(endpoint, { headers: { ...BROWSER_HEADERS, Accept: "application/json" } }, { timeoutMs: 6_000 })
    if (!res.ok) {
      await res.body?.cancel().catch(() => {})
      return null
    }
    const data = JSON.parse((await readCapped(res, 256 * 1024, "La réponse oEmbed")).toString("utf8")) as Record<string, unknown>
    const title = typeof data.title === "string" && data.title.trim() ? decodeEntities(data.title.trim()).slice(0, MAX_META_CHARS) : null
    const image = typeof data.thumbnail_url === "string" && data.thumbnail_url ? data.thumbnail_url : typeof data.url === "string" && data.type === "photo" ? data.url : null
    return { title, image }
  } catch {
    return null
  }
}

/**
 * The image type of these bytes, from their signature, or null. For CDNs that
 * serve images as application/octet-stream (or with no type at all).
 */
export function sniffImageType(b: Buffer): string | null {
  if (b.length < 12) return null
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg"
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png"
  if (b.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif"
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp"
  if (b.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = b.subarray(8, 12).toString("latin1")
    // HEIC is left out on purpose: browsers do not draw it.
    if (brand === "avif" || brand === "avis") return "image/avif"
  }
  return null
}

/** A response type that may hide an image: binary, or not declared. Never text, HTML or JSON. */
export function maybeImage(type: string): boolean {
  return !type || /^(application\/octet-stream|binary\/octet-stream|application\/x-|application\/download)/i.test(type)
}

/** The numeric id of a Pinterest pin address (pinterest.fr/pin/123…/), or null. */
export function pinterestPinId(address: string): string | null {
  try {
    const u = new URL(address)
    if (!/(^|\.)pinterest\.[a-z.]+$/i.test(u.hostname)) return null
    return u.pathname.match(/^\/pin\/(\d{5,25})(\/|$)/)?.[1] ?? null
  } catch {
    return null
  }
}

/**
 * A pin's image and title from Pinterest's public embed service, the one its
 * own « Pin it » widget reads. Many pin pages are an empty shell that their
 * JavaScript fills afterwards: no og:image, no title, nothing for us to read.
 * Images come largest first (the original, then the sizes the service lists).
 */
export async function fetchPinterestPin(pinId: string): Promise<{ title: string | null; images: string[] } | null> {
  try {
    const res = await safeFetch(
      `https://widgets.pinterest.com/v3/pidgets/pins/info/?pin_ids=${pinId}`,
      { headers: { ...BROWSER_HEADERS, Accept: "application/json" } },
      { timeoutMs: 8_000 }
    )
    if (!res.ok) {
      await res.body?.cancel().catch(() => {})
      return null
    }
    const body = JSON.parse((await readCapped(res, 512 * 1024, "La réponse de Pinterest")).toString("utf8"))
    const pin = Array.isArray(body?.data) ? body.data[0] : null
    if (!pin || typeof pin !== "object") return null
    const sizes = Object.values((pin.images ?? {}) as Record<string, { url?: string; width?: number }>)
      .filter((i) => typeof i?.url === "string")
      .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))
      .map((i) => i.url as string)
    // The listed sizes stop at 564 px; the same file exists as « originals » and « 736x ».
    const largest = sizes[0]
    const upgraded = largest
      ? [largest.replace(/\/\d+x\//, "/originals/"), largest.replace(/\/\d+x\//, "/736x/")]
      : []
    const text = (v: unknown) => (typeof v === "string" && v.trim() ? decodeEntities(v.trim()).slice(0, MAX_META_CHARS) : null)
    const title = text(pin.title) ?? text(pin.grid_title) ?? text(pin.description) ?? text(pin.board?.name)
    return { title, images: [...new Set([...upgraded, ...sizes])] }
  } catch {
    return null
  }
}

/** Download image bytes. Returns null if the response isn't a usable image. */
export async function fetchImageBuffer(
  imageUrl: string,
  referer?: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const attempt = async (withReferer: boolean) => {
    // Never a bare fetch on an address from a page or a user: see lib/safe-fetch.ts.
    const res = await safeFetch(
      imageUrl,
      {
        headers: {
          ...BROWSER_HEADERS,
          Accept: "image/webp,image/avif,image/*,*/*;q=0.8",
          "Sec-Fetch-Dest": "image",
          "Sec-Fetch-Mode": "no-cors",
          ...(withReferer && referer ? { Referer: referer, "Sec-Fetch-Site": "cross-site" } : {}),
        },
      },
      { timeoutMs: 10_000 }
    )
    if (!res.ok) {
      await res.body?.cancel().catch(() => {})
      return { status: res.status, image: null }
    }
    const declared = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase()
    if (!declared.startsWith("image/") && !maybeImage(declared)) {
      await res.body?.cancel().catch(() => {})
      return { status: res.status, image: null }
    }
    const buffer = await readCapped(res, MAX_IMAGE_BYTES, "L'image")
    if (buffer.byteLength === 0) return { status: res.status, image: null }
    const mimeType = declared.startsWith("image/") ? declared : sniffImageType(buffer)
    return { status: res.status, image: mimeType ? { buffer, mimeType } : null }
  }
  try {
    const first = await attempt(true)
    if (first.image || !referer) return first.image
    // Some image hosts refuse a Referer they do not know (and some, one they do):
    // a second try without it, as when the image is opened on its own.
    if (first.status === 401 || first.status === 403) return (await attempt(false)).image
    return null
  } catch {
    return null
  }
}

/**
 * Copy a remote image into our own storage. Returns the stored URL, or the
 * original URL when the download/upload fails so the card still renders.
 */
export async function persistImage(imageUrl: string, referer?: string): Promise<string> {
  return (await persistAndAnalyzeImage(imageUrl, referer)).url
}

/**
 * As persistImage, but also fingerprints the bytes for colour navigation while
 * we hold them — re-downloading later just to compute a hash would be wasteful.
 * `analysis` is null when the image couldn't be fetched or decoded.
 */
export async function persistAndAnalyzeImage(
  imageUrl: string,
  referer?: string
): Promise<{ url: string; analysis: ImageAnalysis | null }> {
  if (await isStoredImage(imageUrl)) return { url: imageUrl, analysis: null }

  const downloaded = await fetchImageBuffer(imageUrl, referer)
  if (!downloaded) return { url: imageUrl, analysis: null }

  const [stored, analysis] = await Promise.all([
    storeImage(downloaded.buffer, downloaded.mimeType, imageUrl),
    analyzeImage(downloaded.buffer),
  ])

  return { url: stored ?? imageUrl, analysis }
}

export interface FetchedMeta {
  title: string
  description: string | null
  image: string | null
  favicon: string
  type: string
  /** Visual fingerprint of `image`. Null when there is no image, or it failed to decode. */
  analysis: ImageAnalysis | null
  /**
   * Every content image found on the page, best first, as original remote URLs.
   * Nothing here has been downloaded — persisting happens only for what the user
   * actually chooses. `image` above is the default pick, already stored.
   */
  candidates: string[]
  /**
   * The address is a video file itself (.mp4, .webm, .mov, or served as
   * video/*): a copy stored like an uploaded one, a /media/... path for
   * POST /api/bookmarks. `image` is then null: the server has no decoder,
   * the client cuts the poster from this copy.
   */
  video?: string | null
  /** Something the person should know about what was (not) kept, in French. */
  notice?: string | null
  /**
   * Video files found on the page (og:video, <video>, schema.org), best
   * first, with their poster when the page names one. Nothing downloaded:
   * the one chosen is copied by POST /api/fetch-meta/video. Absent on
   * answers that are not a page; older clients simply ignore it.
   */
  videos?: VideoCandidate[]
}

/** A link that names a video file by its extension. */
const VIDEO_LINK = /\.(mp4|m4v|webm|mov|3gp)$/i

/**
 * Time allowed to copy a linked video. A direct link is copied while the
 * person waits in the add window, so the 2 GB upload limit is not the only
 * bound: a slow host that can't deliver in this time leaves a plain link.
 */
const VIDEO_LINK_TIMEOUT_MS = 10 * 60_000

/** Whether this response is a video file rather than a page. */
export function isVideoResponse(pathname: string, contentType: string): boolean {
  const mime = contentType.split(";")[0].trim().toLowerCase()
  if (mime.startsWith("video/")) return true
  // Raw file hosts (GitHub, S3 buckets) often say application/octet-stream.
  return VIDEO_LINK.test(pathname) && maybeImage(mime)
}

/** "/clips/Mon%20film.mp4" → "Mon film.mp4". */
function fileNameOf(parsed: URL): string {
  const last = parsed.pathname.split("/").filter(Boolean).pop() ?? ""
  try {
    return decodeURIComponent(last) || parsed.hostname
  } catch {
    return last || parsed.hostname
  }
}

/** Why a linked video was not copied, in French: the plume then stays a plain link. */
const VIDEO_NOTICE = {
  failed: "La vidéo n'a pas pu être téléchargée : seul le lien est gardé.",
  tooLarge: "Vidéo de plus de 2 Go : elle n'est pas copiée, seul le lien est gardé.",
  notVideo: "Ce fichier n'est pas une vidéo lisible (MP4, MOV, WebM ou 3GP) : seul le lien est gardé.",
  slow: "La vidéo n'a pas pu être copiée en entier (trop longue à télécharger ?) : seul le lien est gardé.",
}

/**
 * Copy a video file at a public address into the video store, as if it had
 * been uploaded: same 2 GB limit, same content check, same content-addressed
 * name. Its own request, with a deadline long enough for a large file (a
 * page's short deadline would cut it), and always through safeFetch.
 *
 * Used for a link that is itself a video, and for a video chosen among those
 * found on a page (POST /api/fetch-meta/video). Never throws: `video` is the
 * /media/... path, or null with `notice` saying why the copy was not made.
 */
export async function copyLinkedVideo(
  address: string | URL,
  referer?: string
): Promise<{ video: string; notice: null } | { video: null; notice: string }> {
  const fail = (notice: string) => ({ video: null, notice }) as const
  let res: Response
  try {
    res = await safeFetch(
      address,
      {
        headers: {
          ...BROWSER_HEADERS,
          Accept: "video/*,*/*;q=0.8",
          "Sec-Fetch-Dest": "video",
          ...(referer ? { Referer: referer, "Sec-Fetch-Site": "cross-site" } : {}),
        },
      },
      { timeoutMs: VIDEO_LINK_TIMEOUT_MS }
    )
  } catch {
    return fail(VIDEO_NOTICE.failed)
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {})
    return fail(VIDEO_NOTICE.failed)
  }
  const declared = Number(res.headers.get("content-length") ?? "")
  if (Number.isFinite(declared) && declared > MAX_VIDEO_BYTES) {
    await res.body.cancel().catch(() => {})
    return fail(VIDEO_NOTICE.tooLarge)
  }
  // A page or a JSON answer where a file was expected: not worth reading.
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase()
  if (/^(text\/|application\/(json|xml|xhtml))/.test(type)) {
    await res.body.cancel().catch(() => {})
    return fail(VIDEO_NOTICE.notVideo)
  }
  try {
    return { video: await storeVideo(res.body), notice: null }
  } catch (e) {
    if (e instanceof VideoTooLarge) return fail(VIDEO_NOTICE.tooLarge)
    if (e instanceof NotAVideo) return fail(VIDEO_NOTICE.notVideo)
    return fail(VIDEO_NOTICE.slow)
  }
}

/**
 * A link that is a video file: copied into the video store (copyLinkedVideo).
 * Beyond the limit, or when the copy fails, the plume stays a plain link and
 * `notice` says why.
 */
async function fetchVideoLink(parsed: URL, favicon: Promise<string>): Promise<FetchedMeta> {
  const base = {
    title: fileNameOf(parsed),
    description: null,
    image: null,
    analysis: null,
    candidates: [],
  }
  const copied = await copyLinkedVideo(parsed)
  return { ...base, favicon: await favicon, type: copied.video ? "video" : "link", video: copied.video, notice: copied.notice }
}

export interface FetchMetaOptions {
  /**
   * Copy a link that is a video file into the video store (the default, as
   * for a link added by hand). False keeps it a plain link: the bookmark file
   * import reads thousands of links in the background, and must not download
   * gigabytes for them.
   */
  copyVideo?: boolean
}

export async function fetchMeta(url: string, options: FetchMetaOptions = {}): Promise<FetchedMeta> {
  // The address the user typed: refused before anything is dialled if it points inside.
  const parsed = await assertPublicUrl(url)
  const faviconSource = `https://www.google.com/s2/favicons?domain=${parsed.hostname}&sz=64`
  // Mirror the favicon too — hotlinking Google means the icon dies with their
  // service or any egress block, and it dedupes to one object per icon anyway.
  const faviconPromise = persistImage(faviconSource).catch(() => faviconSource)

  const res = await safeFetch(parsed, { headers: BROWSER_HEADERS }, { timeoutMs: 12_000 })

  // A Pinterest pin, wherever the link led (pin.it short links redirect to it).
  const pinId = pinterestPinId(res.url || url) ?? pinterestPinId(url)

  if (!res.ok) {
    await res.body?.cancel().catch(() => {})
    // A page that will not let us read it (a 403 from an anti-bot wall, a
    // login page) can still have an oEmbed answer.
    const pin = pinId ? await fetchPinterestPin(pinId) : null
    const oembed = pin ? null : await fetchOembed(url, null)
    const sources = pin?.images.length ? pin.images : oembed?.image ? [oembed.image] : []
    const persisted = sources.length ? await firstStoredImage(sources.slice(0, 4), url) : null
    return {
      title: pin?.title ?? oembed?.title ?? parsed.hostname,
      description: null,
      image: persisted?.url ?? null,
      favicon: await faviconPromise,
      type: "link",
      analysis: persisted?.analysis ?? null,
      candidates: persisted ? [persisted.url] : [],
    }
  }

  const contentType = res.headers.get("content-type") ?? ""

  // The URL is a video file: copied, like an upload, rather than read as a page.
  if (isVideoResponse(parsed.pathname, contentType)) {
    await res.body?.cancel().catch(() => {})
    if (options.copyVideo === false) {
      return { title: fileNameOf(parsed), description: null, image: null, favicon: await faviconPromise, type: "link", analysis: null, candidates: [] }
    }
    return fetchVideoLink(parsed, faviconPromise)
  }

  // The URL is the image itself
  if (contentType.startsWith("image/")) {
    const buffer = await readCapped(res, MAX_IMAGE_BYTES, "L'image")
    const [stored, analysis] = await Promise.all([
      storeImage(buffer, contentType, url),
      analyzeImage(buffer),
    ])
    const title = url.split("/").pop()?.split("?")[0] ?? url
    return {
      title,
      description: null,
      image: stored ?? url,
      favicon: await faviconPromise,
      type: "image",
      analysis,
      candidates: [url],
    }
  }

  // The whole <head> (where the title and image are), however late it
  // closes, and the start of the body for the gallery. Capped and truncated.
  const html = await readHtmlHead(res, MAX_HTML_BYTES, MAX_HTML_HEAD_BYTES)
  let title = extractTitle(html)
  const description = extractDescription(html)
  const candidates = extractAllImages(html, url)
  const videos = extractVideos(html, url)

  // The page's image, from its most deliberate declaration to its least:
  // og:image and twitter:image, <link rel="image_src">, schema.org, oEmbed,
  // then the first content image of the page.
  const declared = [extractImage(html), extractLinkImage(html), extractJsonLdImage(html)]
    .map((raw) => absolutize(raw, url))
    .filter((u): u is string => !!u)
  // A pin page that is still an empty shell: ask Pinterest's embed service.
  const pin = pinId && declared.length === 0 ? await fetchPinterestPin(pinId) : null
  if (pin?.title && (!title || /^pinterest$/i.test(title.trim()))) title = pin.title
  const needOembed = !pin?.images.length && (declared.length === 0 || !title)
  const oembed = needOembed ? await fetchOembed(url, html) : null
  // A page drawn in JavaScript has a generic <title> (« TikTok - Make Your Day »):
  // when it declares no image either, the oEmbed title is the better one.
  if (oembed?.title && (!title || declared.length === 0)) title = oembed.title
  const ordered = [...declared, ...(pin?.images ?? []), absolutize(oembed?.image, url), ...candidates].filter((u): u is string => !!u)

  // Several tries: an og:image that answers 403 to anyone but a browser on
  // the site should not leave the plume without an image when the page has others.
  const persisted = await firstStoredImage([...new Set(ordered)].slice(0, 4), url)
  const image = persisted?.url ?? ordered[0] ?? null
  const analysis = persisted?.analysis ?? null

  const favicon = await faviconPromise
  const ogType = extractMeta(html, ["property", "og:type"]) ?? ""
  const type = url.match(/\.(png|jpg|jpeg|gif|webp|svg|avif)(\?|$)/i)
    ? "image"
    : ogType.includes("article") || ogType.includes("blog")
      ? "article"
      : "link"

  // The chosen image is already stored, so surface its stored URL in the list
  // rather than the origin one — otherwise picking the default re-downloads it.
  const list = [...new Set([...declared, ...candidates])]
  if (image) {
    const i = persisted ? list.indexOf(persisted.source) : -1
    if (i >= 0) list.splice(i, 1)
    list.unshift(image)
  }

  return { title: title ?? parsed.hostname, description, image, favicon, type, analysis, candidates: list.slice(0, 40), videos }
}

/** An address from a page, made absolute against it; null if unusable. */
function absolutize(raw: string | null | undefined, base: string): string | null {
  if (!raw) return null
  const v = raw.trim()
  if (!v || v.startsWith("data:")) return null
  try {
    return new URL(v.startsWith("//") ? `https:${v}` : v, base).toString()
  } catch {
    return null
  }
}

/** Store the first of `urls` that downloads as an image; null if none does. */
async function firstStoredImage(
  urls: string[],
  referer: string
): Promise<{ url: string; source: string; analysis: ImageAnalysis | null } | null> {
  for (const source of urls) {
    if (await isStoredImage(source)) return { url: source, source, analysis: null }
    const downloaded = await fetchImageBuffer(source, referer)
    if (!downloaded) continue
    const [stored, analysis] = await Promise.all([
      storeImage(downloaded.buffer, downloaded.mimeType, source),
      analyzeImage(downloaded.buffer),
    ])
    return { url: stored ?? source, source, analysis }
  }
  return null
}
