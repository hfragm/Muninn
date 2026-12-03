import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

/**
 * Fetching URLs the user typed, without fetching ourselves.
 *
 * Every preview in Muninn starts with an address a human pasted, and the server
 * dials it. That is a server-side request forgery primitive: the box running
 * Muninn usually sits somewhere a browser cannot reach, the docker network with
 * Postgres and MinIO on it, the LAN, and on a cloud VM the link-local metadata
 * endpoint at 169.254.169.254 that hands out credentials to anyone who asks.
 * `fetchMeta` puts the response body straight into `title`/`description`, so a
 * bookmark of `http://127.0.0.1:5432` is a read primitive with a display surface.
 *
 * Checking the scheme is not enough, and neither is checking the hostname of the
 * URL the user gave us: a public host is free to answer `302 Location:
 * http://169.254.169.254/`, and `redirect: "follow"` will walk right into it
 * without asking. So the guard has to run on *every* hop, which means we cannot
 * let fetch follow redirects for us.
 *
 * Two known limits, stated rather than hidden:
 *
 *   - There is a race between our DNS lookup and the one undici does when it
 *     opens the socket. A hostile resolver can answer "public" for the first and
 *     "127.0.0.1" for the second (DNS rebinding). Closing it properly means
 *     pinning the resolved address into the connection, which needs a custom
 *     undici dispatcher, undici is not a dependency here and node: core does not
 *     expose one. The window is small and the attacker must already control a
 *     nameserver; everything else is closed.
 *   - Anything we hand to an external renderer (see lib/screenshot.ts) follows
 *     its own redirects inside someone else's browser. We validate the URL we
 *     send; we cannot validate where that browser ends up. Run the renderer
 *     somewhere it cannot reach anything you care about.
 */

/** Base for every refusal this module raises, carrying the HTTP status it deserves. */
export class SafeFetchError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = new.target.name
    this.status = status
  }
}

/** The address is one we refuse to dial at all. The caller asked for the wrong thing: 400. */
export class BlockedUrlError extends SafeFetchError {
  constructor(message: string) {
    super(message, 400)
  }
}

/** The remote answered, but with more bytes than we are willing to hold. */
export class ResponseTooLargeError extends SafeFetchError {
  constructor(message: string) {
    super(message, 422)
  }
}

/** The remote failed to answer: timeout, DNS, connection refused, TLS. */
export class UpstreamError extends SafeFetchError {
  constructor(message: string) {
    super(message, 422)
  }
}

export function isSafeFetchError(err: unknown): err is SafeFetchError {
  return err instanceof SafeFetchError
}

/**
 * Body caps.
 *
 * The only limit before this was wall-clock, and a slow drip of gigabytes fits
 * inside a 12 second timeout comfortably. /api/bookmarks/refetch-all runs five of
 * these at once over the whole library, so "one big page" is really "five big
 * pages, on repeat", the heap is the thing that gives way first.
 *
 * HTML is capped far lower because metadata lives in <head>: past a few hundred
 * kilobytes we are buffering article text to throw it away. It doubles as the fix
 * for the meta-tag regexes in fetch-meta.ts, whose `[^>]+ ... [^"']+` shapes
 * backtrack badly on hostile markup, bounded input, bounded damage.
 */
export const MAX_HTML_BYTES = 512 * 1024
/**
 * How far an HTML page is read when its <head> has not closed yet. YouTube
 * closes it near 0.9 MB and Pinterest near 1.3 MB, after their inline
 * scripts: cut at MAX_HTML_BYTES, those pages had no title and no image.
 */
export const MAX_HTML_HEAD_BYTES = 4 * 1024 * 1024
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024

/**
 * Redirect chain length. Browsers allow twenty; ten covers the consent and
 * locale hops of large shops (AliExpress takes six) without inviting loops.
 */
const MAX_REDIRECTS = 10

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308])

/**
 * Host suffixes that are by definition not on the public internet.
 *
 * `.local` is mDNS, `.internal` is what cloud providers hand out for private
 * instance names, `.home.arpa` is the RFC 8375 residential equivalent. These are
 * checked by name because the answer depends on the resolver's point of view , 
 * on a machine that has none of them configured they simply fail to resolve, and
 * a nameserver that *does* know them will happily point us inside the network.
 */
const PRIVATE_SUFFIXES = [".local", ".localhost", ".internal", ".home.arpa", ".lan"]

/**
 * Which private range an IPv4 address falls in, in French, or null if it is public.
 *
 * Everything here is unreachable from the internet by design, so nothing legitimate
 * is lost by refusing it, a public page cannot live at 10.0.0.5.
 */
function ipv4Reason(ip: string): string | null {
  const o = ip.split(".").map(Number)
  if (o.length !== 4 || o.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return "adresse malformée"
  }
  const [a, b] = o

  if (a === 0) return "réseau « this host » (0.0.0.0/8)"
  if (a === 10) return "réseau privé (10.0.0.0/8)"
  if (a === 127) return "boucle locale (127.0.0.0/8)"
  if (a === 172 && b >= 16 && b <= 31) return "réseau privé (172.16.0.0/12)"
  if (a === 192 && b === 168) return "réseau privé (192.168.0.0/16)"
  // The metadata endpoint everyone forgets: 169.254.169.254 on AWS, GCP, Azure,
  // Hetzner, DigitalOcean. It is the whole reason this file exists.
  if (a === 169 && b === 254) return "lien-local (169.254.0.0/16)"
  if (a === 100 && b >= 64 && b <= 127) return "réseau opérateur CGNAT (100.64.0.0/10)"
  if (a === 192 && b === 0 && o[2] === 0) return "plage réservée IETF (192.0.0.0/24)"
  if (a === 192 && b === 0 && o[2] === 2) return "plage de documentation (192.0.2.0/24)"
  if (a === 198 && (b === 18 || b === 19)) return "plage de test (198.18.0.0/15)"
  if (a === 198 && b === 51 && o[2] === 100) return "plage de documentation (198.51.100.0/24)"
  if (a === 203 && b === 0 && o[2] === 113) return "plage de documentation (203.0.113.0/24)"
  if (a >= 224 && a <= 239) return "multicast (224.0.0.0/4)"
  if (a >= 240) return "plage réservée (240.0.0.0/4)"
  return null
}

/**
 * Expand an IPv6 literal into its eight 16-bit groups.
 *
 * Written by hand because the checks below are prefix tests, and prefix tests on
 * the *text* of an address are how you get fooled: `::1`, `0:0::1` and
 * `::0.0.0.1` are the same host spelled three ways, and a hostile URL will pick
 * whichever spelling the naive check missed.
 */
function expandIpv6(ip: string): number[] | null {
  const bare = ip.split("%")[0] // drop any zone index, e.g. fe80::1%eth0
  const [head, tail, ...rest] = bare.split("::")
  if (rest.length > 0) return null

  const parse = (part: string): number[] | null => {
    if (!part) return []
    const groups: number[] = []
    for (const piece of part.split(":")) {
      // A trailing dotted quad (::ffff:192.168.0.1) is two groups, not one.
      if (piece.includes(".")) {
        const octets = piece.split(".").map(Number)
        if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
          return null
        }
        groups.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3])
        continue
      }
      if (!/^[0-9a-f]{1,4}$/i.test(piece)) return null
      groups.push(parseInt(piece, 16))
    }
    return groups
  }

  const left = parse(head)
  const right = tail === undefined ? [] : parse(tail)
  if (!left || !right) return null

  if (tail === undefined) return left.length === 8 ? left : null
  const fill = 8 - left.length - right.length
  if (fill < 0) return null
  return [...left, ...Array(fill).fill(0), ...right]
}

/** Which private range an IPv6 address falls in, in French, or null if it is public. */
function ipv6Reason(ip: string): string | null {
  const g = expandIpv6(ip)
  if (!g) return "adresse malformée"

  const toV4 = () => `${g[6] >> 8}.${g[6] & 0xff}.${g[7] >> 8}.${g[7] & 0xff}`
  const zeroPrefix = (n: number) => g.slice(0, n).every((h) => h === 0)

  if (zeroPrefix(7) && g[7] === 1) return "boucle locale (::1)"
  if (zeroPrefix(8)) return "adresse non spécifiée (::)"

  // Addresses that carry an IPv4 inside them get judged as that IPv4, otherwise
  // ::ffff:127.0.0.1 walks straight past every IPv6 prefix test below.
  if (zeroPrefix(5) && g[5] === 0xffff) return ipv4Reason(toV4()) // ::ffff:0:0/96, v4-mapped
  if (zeroPrefix(4) && g[4] === 0xffff && g[5] === 0) return ipv4Reason(toV4()) // v4-translated
  if (zeroPrefix(6)) return ipv4Reason(toV4()) // ::a.b.c.d, deprecated v4-compatible
  if (g[0] === 0x0064 && g[1] === 0xff9b) return ipv4Reason(toV4()) // NAT64, 64:ff9b::/96
  if (g[0] === 0x2002) {
    // 6to4 embeds the IPv4 gateway in the two groups after the prefix.
    return ipv4Reason(`${g[1] >> 8}.${g[1] & 0xff}.${g[2] >> 8}.${g[2] & 0xff}`)
  }

  if ((g[0] & 0xffc0) === 0xfe80) return "lien-local (fe80::/10)"
  if ((g[0] & 0xfe00) === 0xfc00) return "adresse locale unique (fc00::/7)"
  if ((g[0] & 0xff00) === 0xff00) return "multicast (ff00::/8)"
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return "plage à jeter (100::/64)"
  if (g[0] === 0x2001 && g[1] === 0x0db8) return "plage de documentation (2001:db8::/32)"
  return null
}

/** Which private range this literal falls in, in French, or null if it is public. */
function ipReason(ip: string): string | null {
  const family = isIP(ip)
  if (family === 4) return ipv4Reason(ip)
  if (family === 6) return ipv6Reason(ip)
  return "adresse malformée"
}

/**
 * The part of `assertPublicUrl` that needs no DNS: the scheme, an internal IP
 * literal, a local network name. Throws BlockedUrlError like it, and returns
 * the parsed URL with its bare host name when the address may be public.
 *
 * Enough on its own where dialling is not about to happen and a lookup per
 * address would be too slow: the bookmark file import checks thousands of
 * links at once (lib/bookmark-import.ts). Anything actually fetched still goes
 * through `assertPublicUrl`, every hop.
 */
export function checkPublicUrlSyntax(raw: string | URL): { parsed: URL; host: string; literal: boolean } {
  let parsed: URL
  try {
    parsed = raw instanceof URL ? raw : new URL(raw)
  } catch {
    throw new BlockedUrlError("Ce n'est pas une adresse valide.")
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new BlockedUrlError(
      `Seules les adresses http et https sont acceptées, « ${parsed.protocol.replace(":", "")} » est refusé.`
    )
  }

  // hostname keeps the brackets around an IPv6 literal; nothing below wants them.
  const host = parsed.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase()
  if (!host) throw new BlockedUrlError("Cette adresse n'a pas de nom d'hôte.")

  if (isIP(host)) {
    const reason = ipReason(host)
    if (reason) {
      throw new BlockedUrlError(
        `Adresse refusée : ${host} est une adresse interne, ${reason}. Muninn ne va chercher que des pages publiques.`
      )
    }
    return { parsed, host, literal: true }
  }

  if (host === "localhost" || PRIVATE_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new BlockedUrlError(
      `Adresse refusée : « ${host} » est un nom de réseau local, pas une adresse publique.`
    )
  }

  // A name with no dot in it cannot be a public domain, but it is exactly what a
  // container gets called on a docker network, `http://postgres:5432`, and the
  // search domain in resolv.conf turns it into something real.
  if (!host.includes(".")) {
    throw new BlockedUrlError(
      `Adresse refusée : « ${host} » n'est pas un domaine public.`
    )
  }
  return { parsed, host, literal: false }
}

/**
 * Parse a user-supplied URL and refuse it unless it points at the public internet.
 *
 * Returns the parsed URL so callers do not re-parse, and throws BlockedUrlError , 
 * with a message meant for the person who typed the address, otherwise.
 *
 * Every address behind the hostname has to pass, not just the first: a name with
 * both an A and an AAAA record is fair game for either, and undici picks. One
 * private answer poisons the name.
 */
export async function assertPublicUrl(raw: string | URL): Promise<URL> {
  const { parsed, host, literal } = checkPublicUrlSyntax(raw)
  if (literal) return parsed

  let addresses: { address: string }[]
  try {
    addresses = await lookup(host, { all: true })
  } catch {
    throw new BlockedUrlError(`Impossible de résoudre « ${host} » : ce domaine n'existe pas.`)
  }
  if (addresses.length === 0) {
    throw new BlockedUrlError(`Impossible de résoudre « ${host} » : aucune adresse.`)
  }

  for (const { address } of addresses) {
    const reason = ipReason(address)
    if (reason) {
      throw new BlockedUrlError(
        `Adresse refusée : « ${host} » pointe vers une adresse interne, ${reason}. Muninn ne va chercher que des pages publiques.`
      )
    }
  }

  return parsed
}

export interface SafeFetchOptions {
  /** Wall-clock budget for the whole chain, redirects and body read included. */
  timeoutMs?: number
  maxRedirects?: number
}

/**
 * fetch(), with every hop of the redirect chain validated before it is dialled.
 *
 * `redirect: "manual"` is the point: undici will not follow anything on its own,
 * so each Location we choose to follow goes back through assertPublicUrl first.
 * Use this anywhere the URL came from a user; a bare fetch to an address they
 * control is the bug this module exists to prevent.
 *
 * The timeout is a deadline for the whole chain rather than per-request, and it
 * stays armed while the caller reads the body, five redirects that each take
 * eleven seconds should not add up to a minute of held connection.
 */
export async function safeFetch(
  url: string | URL,
  init: RequestInit = {},
  { timeoutMs = 10_000, maxRedirects = MAX_REDIRECTS }: SafeFetchOptions = {}
): Promise<Response> {
  const deadline = Date.now() + timeoutMs
  let target = await assertPublicUrl(url)
  let method = (init.method ?? "GET").toUpperCase()
  let body = init.body
  let headers = new Headers(init.headers)
  // Cookies set along the chain, as a browser keeps them for the next hop:
  // many sites set one and redirect to the same page, and loop without it.
  // Nothing is kept past this call.
  const jar: { domain: string; name: string; value: string }[] = []
  const callerCookie = headers.get("cookie")

  for (let hop = 0; ; hop++) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new UpstreamError("Le site n'a pas répondu à temps.")

    const timeout = AbortSignal.timeout(remaining)
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout

    let res: Response
    try {
      res = await fetch(target, { ...init, method, body, headers, redirect: "manual", signal })
    } catch (err) {
      // Undici hides the useful part in `cause`, and none of it is in French.
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        throw new UpstreamError("Le site n'a pas répondu à temps.")
      }
      throw new UpstreamError(`Impossible de joindre « ${target.hostname} ».`)
    }

    if (!REDIRECT_STATUS.has(res.status)) return res

    const location = res.headers.get("location")
    // A 3xx with nowhere to go is just a response; hand it back rather than guess.
    if (!location) return res

    // Free the socket: an unread body keeps the connection pinned open.
    await res.body?.cancel().catch(() => {})

    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";")
      const eq = pair.indexOf("=")
      if (eq <= 0) continue
      const name = pair.slice(0, eq).trim()
      const value = pair.slice(eq + 1).trim()
      // Domain=.example.com widens it to subdomains; anything else stays on this host.
      const declared = attrs.map((a) => a.trim()).find((a) => /^domain=/i.test(a))?.slice(7).replace(/^\./, "").toLowerCase()
      const host = target.hostname.toLowerCase()
      const domain = declared && (host === declared || host.endsWith(`.${declared}`)) ? declared : host
      const i = jar.findIndex((c) => c.domain === domain && c.name === name)
      if (i >= 0) jar.splice(i, 1)
      jar.push({ domain, name, value })
    }

    if (hop >= maxRedirects) {
      throw new UpstreamError(
        `Trop de redirections (plus de ${maxRedirects}) depuis cette adresse.`
      )
    }

    let next: URL
    try {
      next = new URL(location, target)
    } catch {
      throw new BlockedUrlError("Le site redirige vers une adresse invalide.")
    }

    // Credentials are scoped to the origin that was given them. Carrying them
    // across a redirect hands them to whoever the remote nominates.
    if (next.origin !== target.origin) {
      headers = new Headers(headers)
      headers.delete("authorization")
      headers.delete("cookie")
    }

    // Same method rewriting a browser does, so a 303 does not replay the body.
    if (res.status === 303 || ((res.status === 301 || res.status === 302) && method !== "GET" && method !== "HEAD")) {
      method = "GET"
      body = undefined
      headers.delete("content-type")
      headers.delete("content-length")
    }

    target = await assertPublicUrl(next)

    const host = target.hostname.toLowerCase()
    const cookies = jar.filter((c) => host === c.domain || host.endsWith(`.${c.domain}`)).map((c) => `${c.name}=${c.value}`)
    const sameOrigin = callerCookie && next.origin === new URL(url).origin ? [callerCookie] : []
    if (cookies.length || headers.has("cookie")) {
      headers = new Headers(headers)
      headers.delete("cookie")
      if (cookies.length || sameOrigin.length) headers.set("cookie", [...sameOrigin, ...cookies].join("; "))
    }
  }
}

/** Content-Length, when the remote declared one we can believe. */
function declaredLength(res: Response): number | null {
  const raw = res.headers.get("content-length")
  if (raw === null) return null
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/**
 * Read a response body, refusing to hold more than `maxBytes` of it.
 *
 * Streams and counts rather than calling arrayBuffer(), because arrayBuffer()
 * commits to the whole thing before it knows how big it is. Content-Length is
 * checked first as a courtesy, it saves the transfer when it is honest, but it
 * is a claim, not a fact, so the counter runs regardless.
 *
 * `what` names the thing in the error, e.g. "L'image".
 */
export async function readCapped(res: Response, maxBytes: number, what: string): Promise<Buffer> {
  const tooLarge = () =>
    new ResponseTooLargeError(
      `${what} dépasse la taille maximale de ${Math.round(maxBytes / 1024 / 1024) || 1} Mo.`
    )

  const declared = declaredLength(res)
  if (declared !== null && declared > maxBytes) {
    await res.body?.cancel().catch(() => {})
    throw tooLarge()
  }
  if (!res.body) return Buffer.alloc(0)

  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => {})
      throw tooLarge()
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

/**
 * Read a response body as text, stopping at `maxBytes` and keeping what arrived.
 *
 * Truncating rather than refusing, unlike readCapped, and deliberately: the only
 * thing we want out of an HTML document is its <head>, so the first few hundred
 * kilobytes contain the entire answer. A product page that ships 2 MB of markup
 * is ordinary, not hostile, and refusing it would mean no title for pages that
 * work fine today. The transfer is cut short either way, which is what protects
 * the heap and bounds the regexes.
 *
 * Decodes as UTF-8 regardless of the declared charset, exactly what Response.text()
 * does, so nothing changes for pages that already worked.
 */
export async function readCappedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return ""

  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (total + value.byteLength >= maxBytes) {
      chunks.push(value.subarray(0, maxBytes - total))
      await reader.cancel().catch(() => {})
      break
    }
    total += value.byteLength
    chunks.push(value)
  }
  return new TextDecoder().decode(Buffer.concat(chunks))
}

/**
 * Read an HTML page for its metadata: at least `minBytes` (the start of the
 * body, where a gallery's images are), and on until the page's image tag and
 * then the end of its <head> have gone by, which can come late, but never
 * past `maxBytes`. Truncates, like readCappedText, rather than refusing.
 *
 * Not simply « until </head> »: Pinterest writes that string inside a script
 * at 0.7 MB, half a megabyte before its real one and before its og:image.
 * A page that declares no image is read to `maxBytes`, for the fallbacks.
 */
export async function readHtmlHead(res: Response, minBytes: number, maxBytes: number): Promise<string> {
  if (!res.body) return ""

  const reader = res.body.getReader()
  const decoder = new TextDecoder("latin1")
  const chunks: Uint8Array[] = []
  // A byte-for-byte latin1 view of what arrived: positions in it are byte offsets.
  let seen = ""
  let total = 0
  let imageAt = -1
  let headDone = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const room = maxBytes - total
    const part = value.byteLength > room ? value.subarray(0, room) : value
    chunks.push(part)
    total += part.byteLength
    // Each chunk is searched once, with a few bytes of overlap for a tag cut in two.
    const from = Math.max(0, seen.length - 16)
    seen += decoder.decode(part, { stream: true })
    if (imageAt < 0) {
      const m = /og:image|twitter:image/i.exec(seen.slice(from))
      if (m) imageAt = from + m.index
    }
    if (!headDone && imageAt >= 0) headDone = /<\/head\s*>/i.test(seen.slice(Math.max(from, imageAt)))
    if (total >= maxBytes || (headDone && total >= minBytes)) {
      await reader.cancel().catch(() => {})
      break
    }
  }
  return decodeHtml(Buffer.concat(chunks), res.headers.get("content-type"))
}

/**
 * HTML bytes as text, in the page's own encoding: the HTTP header's charset,
 * else the <meta charset> or http-equiv near the top, else UTF-8. A page in
 * ISO-8859-1 read as UTF-8 had « R�sum� » for a title.
 */
export function decodeHtml(bytes: Buffer, contentType: string | null): string {
  const fromHeader = contentType?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]
  const head = bytes.subarray(0, 4096).toString("latin1")
  const fromMeta =
    head.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1]
  for (const label of [fromHeader, fromMeta]) {
    if (!label) continue
    try {
      return new TextDecoder(label).decode(bytes)
    } catch {
      // An encoding the runtime does not know: try the next declaration.
    }
  }
  return new TextDecoder().decode(bytes)
}
