/**
 * Sensitive sites: domains whose every plume is sensitive, and the short list
 * of adult sites behind the « Marquer comme sensible ? » suggestion.
 *
 * Pure functions, no import: the server (the gate's SQL is built to agree
 * with them, lib/nsfw.ts), the browser (the add form, the capture window) and
 * the phone (mobile/src/lib/nsfwSites.ts is a copy) all decide the same way,
 * and none of them asks anything over the network to decide.
 *
 * Comparison rules, the same everywhere:
 *   - lower case, trailing dot dropped (« OnlyFans.com. » is onlyfans.com);
 *   - international names compared in their ASCII form (punycode, RFC 3492):
 *     « bücher.example » and « xn--bcher-kva.example » are one site;
 *   - a domain covers itself and its subdomains, on a label boundary:
 *     onlyfans.com covers www.onlyfans.com and fans.onlyfans.com, never
 *     notonlyfans.com or onlyfans.com.evil.example;
 *   - « www. » is dropped from what people type, so the list reads clean.
 */

/**
 * Adult sites suggested at the add, the capture and the import. Short on
 * purpose: a suggestion, never a filter — nothing is marked without a click.
 * Edit it freely (and its copy in mobile/src/lib/nsfwSites.ts).
 */
export const ADULT_SITES: readonly string[] = [
  "onlyfans.com",
  "fansly.com",
  "manyvids.com",
  "clips4sale.com",
  "pornhub.com",
  "xvideos.com",
  "xnxx.com",
  "xhamster.com",
  "redtube.com",
  "youporn.com",
  "spankbang.com",
  "eporner.com",
  "motherless.com",
  "erome.com",
  "chaturbate.com",
  "stripchat.com",
  "bongacams.com",
  "livejasmin.com",
  "cam4.com",
  "fetlife.com",
  "rule34.xxx",
  "nhentai.net",
  "e-hentai.org",
  "f95zone.to",
  "literotica.com",
]

/** Top-level domains that are adult by definition: every site under them is suggested. */
export const ADULT_TLDS: readonly string[] = ["xxx", "porn", "adult", "sex"]

/** Longest list an account may keep: enough for anyone, small enough for the gate's SQL. */
export const MAX_SITES = 200

// No lookbehind: the phone's JavaScript engine is the same code.
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/**
 * A domain as typed (« OnlyFans.com », « https://www.onlyfans.com/x »,
 * « *.bücher.example ») in its stored form: ASCII, lower case, no « www. »,
 * no trailing dot. Null when it is not a domain with at least two labels.
 */
export function normalizeDomain(input: string): string | null {
  let v = input.trim()
  if (!v) return null
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) {
    const host = hostOf(v)
    if (!host) return null
    v = host
  } else {
    v = v.replace(/^\*\./, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "")
  }
  const ascii = toAsciiHost(v)
  if (!ascii) return null
  const bare = ascii.replace(/^www\./, "")
  const labels = bare.split(".")
  if (labels.length < 2 || bare.length > 253 || !labels.every((l) => LABEL.test(l))) return null
  if (/^\d+$/.test(labels[labels.length - 1])) return null // an IPv4 address is not a site
  return bare
}

/** The host of an address, ASCII and lower case, without trailing dot. Null without one. */
export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null
  const m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(url.trim())
  if (!m) return null
  return toAsciiHost(m[1])
}

/** Whether `host` is `domain` or one of its subdomains, on a label boundary. Both already normalised. */
export function siteCovers(domain: string, host: string): boolean {
  return host === domain || host.endsWith("." + domain)
}

/** The first of `domains` covering this address, or null. */
export function matchingSite(url: string | null | undefined, domains: readonly string[]): string | null {
  const host = hostOf(url)
  if (!host) return null
  for (const d of domains) if (siteCovers(d, host)) return d
  return null
}

/**
 * The adult site this address belongs to, for the « Marquer comme
 * sensible ? » suggestion, or null. `own`: the account's sensitive sites,
 * already covering the address (no need to suggest then).
 */
export function suggestedSite(url: string | null | undefined, own: readonly string[] = []): string | null {
  const host = hostOf(url)
  if (!host || own.some((d) => siteCovers(d, host))) return null
  const listed = ADULT_SITES.find((d) => siteCovers(d, host))
  if (listed) return listed
  const tld = host.slice(host.lastIndexOf(".") + 1)
  return ADULT_TLDS.includes(tld) ? host.replace(/^www\./, "") : null
}

/** Lower case, trailing dot dropped, each non-ASCII label as « xn--… ». Null when unusable. */
export function toAsciiHost(raw: string): string | null {
  // The ideographic and full-width full stops are dots too (IDNA).
  const host = (typeof raw.normalize === "function" ? raw.normalize("NFC") : raw).toLowerCase().replace(/[。．｡]/g, ".").replace(/\.+$/, "")
  if (!host || host.length > 253) return null
  const labels = host.split(".")
  const out: string[] = []
  for (const label of labels) {
    if (!label) return null
    if (/^[\x00-\x7f]*$/.test(label)) {
      out.push(label)
      continue
    }
    const encoded = punycodeEncode(label)
    if (!encoded) return null
    out.push("xn--" + encoded)
  }
  return out.join(".")
}

/** RFC 3492 encoding of one label (without the « xn-- » prefix). */
function punycodeEncode(input: string): string | null {
  const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700
  const codePoints = Array.from(input).map((c) => c.codePointAt(0)!)
  let n = 128
  let delta = 0
  let bias = 72
  let output = codePoints.filter((c) => c < 128).map((c) => String.fromCharCode(c)).join("")
  const basicLength = output.length
  let handled = basicLength
  if (basicLength) output += "-"
  const digit = (d: number) => String.fromCharCode(d + 22 + 75 * (d < 26 ? 1 : 0))
  const adapt = (d: number, points: number, first: boolean) => {
    let k = 0
    d = first ? Math.floor(d / damp) : d >> 1
    d += Math.floor(d / points)
    for (; d > ((base - tMin) * tMax) >> 1; k += base) d = Math.floor(d / (base - tMin))
    return Math.floor(k + ((base - tMin + 1) * d) / (d + skew))
  }
  while (handled < codePoints.length) {
    const m = Math.min(...codePoints.filter((c) => c >= n))
    if (m - n > Math.floor((0x7fffffff - delta) / (handled + 1))) return null
    delta += (m - n) * (handled + 1)
    n = m
    for (const c of codePoints) {
      if (c < n) delta++
      if (c === n) {
        let q = delta
        for (let k = base; ; k += base) {
          const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias
          if (q < t) break
          output += digit(t + ((q - t) % (base - t)))
          q = Math.floor((q - t) / (base - t))
        }
        output += digit(q)
        bias = adapt(delta, handled + 1, handled === basicLength)
        delta = 0
        handled++
      }
    }
    delta++
    n++
  }
  return output
}
