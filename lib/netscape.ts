import { decodeEntities } from "./fetch-meta"

/**
 * The Netscape Bookmark File: the HTML every browser exports and imports
 * (Chrome, Firefox, Safari, Edge) and most bookmark services too (Pinboard,
 * Raindrop, Shaarli…). Reading and writing it, nothing else: no database
 * here, see lib/bookmark-import.ts and app/api/account/export/bookmarks.
 *
 * The format has no grammar to speak of. A folder is an <H3> followed by a
 * <DL> of entries, an entry is a <DT><A HREF…>, and a <DD> after it is its
 * description. <DT> and <p> are never closed, real files close <DL> one time
 * too many or too few, write attributes in capitals or not, and carry
 * megabytes of favicons in ICON="data:…". So it is read as a stream of tags,
 * never as a tree: a stray tag costs one entry at most, never the file.
 *
 * Muninn adds a few attributes of its own, which other programs ignore, so
 * that a file it wrote comes back exactly: MUNINN_COLLECTIONS (every
 * collection of the plume, as JSON, when there is more than the folder it is
 * in), MUNINN_NSFW_TAGS, MUNINN_NSFW on a folder or on a link (the plume is
 * sensitive whatever its tags: its own mark, or its site), MUNINN_DD (whether the <DD>
 * holds the plume's notes or the page's description).
 */

export interface ParsedLink {
  /** HREF as written, entities decoded, trimmed. Not validated here. */
  href: string
  title: string
  addDate: Date | null
  tags: string[]
  /** The <DD>, if any. */
  description: string | null
  /** Where the <DD> belongs, when a Muninn file says it. */
  descriptionIs: "notes" | "description" | null
  /** Folder names from the outside in, browser root folders left out. */
  folder: string[]
  /** Collections named by MUNINN_COLLECTIONS, with their sensitivity. */
  collections: { name: string; nsfw: boolean }[] | null
  /** Tags marked sensitive by the file (Muninn files only). */
  nsfwTags: string[]
  /** Whether a folder it sits in is marked sensitive (Muninn files only). */
  nsfwFolder: boolean
  /** The link itself is marked sensitive (MUNINN_NSFW on the <A>, Muninn files only). */
  nsfw: boolean
}

export interface ParsedFile {
  links: ParsedLink[]
  /** Whether it looked like a bookmark file at all (doctype, or <DL> and <A>). */
  recognised: boolean
  encoding: string
}

/** Folders that are a browser's own roots, not something the person made. */
const ROOT_FOLDER_NAMES = new Set(
  [
    "bookmarks bar", "bookmarks toolbar", "bookmarks menu", "other bookmarks", "mobile bookmarks",
    "barre de favoris", "barre des favoris", "autres favoris", "favoris sur mobile", "favoris mobiles",
    "barre personnelle", "menu des marque-pages", "barre des marque-pages", "autres marque-pages", "marque-pages mobiles",
    "favorites", "favourites", "favoris", "favorites bar", "bookmarksbar", "bookmarksmenu",
    "lesezeichenleiste", "weitere lesezeichen", "lesezeichen-menü",
  ].map((n) => n.toLowerCase())
)

/** One tag: closing slash, name, then attributes (quoted values may hold a `>`). */
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g
const ATTR = /([^\s=/>"']+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g

function attributes(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const a of raw.matchAll(ATTR)) {
    const key = a[1].toUpperCase()
    if (key in out) continue
    out[key] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? "")
  }
  return out
}

/** Text of an element: inner tags dropped, entities decoded, spaces folded. */
function text(raw: string, keepLines = false): string {
  const withBreaks = keepLines ? raw.replace(/<br\s*\/?>/gi, "\n") : raw
  const decoded = decodeEntities(withBreaks.replace(/<[^>]*>/g, ""))
  if (!keepLines) return decoded.replace(/\s+/g, " ").trim()
  return decoded
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t\f\v]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/**
 * ADD_DATE is seconds since 1970 in every browser; a few tools write
 * milliseconds or microseconds. Anything before 1990 or in the future is
 * dropped (the plume then dates from the import).
 */
export function parseAddDate(raw: string | undefined): Date | null {
  if (!raw) return null
  const n = Number(raw.trim())
  if (!Number.isFinite(n) || n <= 0) return null
  const ms = n > 1e14 ? n / 1000 : n > 1e11 ? n : n * 1000
  const d = new Date(ms)
  if (d.getTime() < Date.UTC(1990, 0, 1) || d.getTime() > Date.now() + 86_400_000) return null
  return d
}

function splitList(raw: string | undefined): string[] {
  if (!raw) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const piece of raw.split(",")) {
    const t = piece.replace(/\s+/g, " ").trim().slice(0, 100)
    if (!t || seen.has(t.toLowerCase())) continue
    seen.add(t.toLowerCase())
    out.push(t)
  }
  return out
}

function parseCollections(raw: string | undefined): { name: string; nsfw: boolean }[] | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return null
    const out: { name: string; nsfw: boolean }[] = []
    for (const v of value.slice(0, 50)) {
      if (!v || typeof v !== "object") continue
      const name = typeof (v as { name?: unknown }).name === "string" ? (v as { name: string }).name.trim().slice(0, 100) : ""
      if (name) out.push({ name, nsfw: (v as { nsfw?: unknown }).nsfw === true })
    }
    return out
  } catch {
    return null
  }
}

/**
 * The file's bytes as text: a byte order mark, else the declared charset
 * (<META … charset=…>), else UTF-8 if it decodes as such, else Windows-1252,
 * which is what an old Windows export without a declaration is.
 */
export function decodeBookmarkFile(bytes: Uint8Array): { text: string; encoding: string } {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { text: new TextDecoder("utf-8").decode(bytes.subarray(3)), encoding: "utf-8" }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(bytes.subarray(2)), encoding: "utf-16le" }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(bytes.subarray(2)), encoding: "utf-16be" }
  const head = Buffer.from(bytes.subarray(0, 4096)).toString("latin1")
  const declared = head.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1]
  if (declared) {
    try {
      const decoder = new TextDecoder(declared.toLowerCase())
      // A file that says UTF-8 and is not (edited by hand, concatenated):
      // the fallback below reads it better than replacement characters.
      if (decoder.encoding !== "utf-8") return { text: decoder.decode(bytes), encoding: decoder.encoding }
    } catch {
      // An encoding the runtime does not know: guess below.
    }
  }
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "utf-8" }
  } catch {
    return { text: new TextDecoder("windows-1252").decode(bytes), encoding: "windows-1252" }
  }
}

const CLOSE_H3 = /<\/h3\s*>/gi
const CLOSE_A = /<\/a\s*>/gi
const CLOSE_DD = /<\/dd\s*>/gi

interface Folder {
  /** Null: the file's own root, a browser root folder, or a <DL> without a title. */
  name: string | null
  nsfw: boolean
}

/** Where the text of an element ends when its closing tag is missing. */
const NEXT_ENTRY = /<\s*(?:dt|dl|\/dl|dd|h3|hr)\b/gi

/**
 * Every link of a bookmark file, in file order, with its folder path.
 * Never throws on a malformed file: what can be read is returned, and
 * `recognised` says whether it looked like a bookmark file at all.
 *
 * `limit` stops reading after that many <A>: the caller refuses the file
 * past it, without having parsed it all.
 */
export function parseBookmarkFile(bytes: Uint8Array, limit = Infinity): ParsedFile & { truncated: boolean } {
  const { text: raw, encoding } = decodeBookmarkFile(bytes)
  // Comments may hold anything, tags included.
  const html = raw.replace(/<!--[\s\S]*?-->/g, " ")
  const links: ParsedLink[] = []
  const stack: Folder[] = []
  let pending: { name: string; root: boolean; nsfw: boolean } | null = null
  let last: ParsedLink | null = null
  let sawDl = false
  let truncated = false

  /**
   * The text from `from` to the closing tag `close`, or to the next entry if
   * it is missing. Searched in place (lastIndex), never on a slice of the
   * rest: a 10 MB file with 20,000 links would be copied 20,000 times.
   */
  const until = (from: number, close: RegExp): { body: string; end: number } => {
    close.lastIndex = from
    NEXT_ENTRY.lastIndex = from
    const closing = close.exec(html)
    const next = NEXT_ENTRY.exec(html)
    if (closing && (!next || closing.index <= next.index)) {
      return { body: html.slice(from, closing.index), end: closing.index + closing[0].length }
    }
    if (next) return { body: html.slice(from, next.index), end: next.index }
    return { body: html.slice(from), end: html.length }
  }

  TAG.lastIndex = 0
  for (let m = TAG.exec(html); m; m = TAG.exec(html)) {
    const closing = m[1] === "/"
    const name = m[2].toLowerCase()
    const after = m.index + m[0].length

    if (name === "dl") {
      if (closing) {
        stack.pop()
        last = null
        continue
      }
      sawDl = true
      // The first <DL> is the file itself; one after an <H3> is that folder.
      if (pending) stack.push({ name: pending.root ? null : pending.name, nsfw: pending.nsfw })
      else stack.push({ name: null, nsfw: false })
      pending = null
      last = null
      continue
    }
    if (closing) continue

    if (name === "h3") {
      const a = attributes(m[3])
      const { body, end } = until(after, CLOSE_H3)
      const title = text(body).slice(0, 100)
      // A browser's own root folder (the bookmarks bar, « Autres favoris »):
      // its content is not filed anywhere. Marked by Chrome and Firefox; by
      // name for the others, and only at the top.
      const topLevel = stack.filter((f) => f.name !== null).length === 0 && stack.length <= 1
      const root =
        a.PERSONAL_TOOLBAR_FOLDER === "true" ||
        a.UNFILED_BOOKMARKS_FOLDER === "true" ||
        (topLevel && ROOT_FOLDER_NAMES.has(title.toLowerCase()))
      pending = { name: title || "Sans nom", root, nsfw: a.MUNINN_NSFW === "1" }
      last = null
      TAG.lastIndex = end
      continue
    }

    if (name === "a") {
      if (links.length >= limit) {
        truncated = true
        break
      }
      // An <H3> without its <DL>: an empty folder, nothing inside.
      pending = null
      const a = attributes(m[3])
      const { body, end } = until(after, CLOSE_A)
      const folder = stack.map((f) => f.name).filter((n): n is string => !!n)
      const link: ParsedLink = {
        href: (a.HREF ?? "").trim(),
        title: text(body).slice(0, 1000),
        addDate: parseAddDate(a.ADD_DATE),
        tags: splitList(a.TAGS),
        description: null,
        descriptionIs: a.MUNINN_DD === "notes" || a.MUNINN_DD === "description" ? a.MUNINN_DD : null,
        folder,
        collections: parseCollections(a.MUNINN_COLLECTIONS),
        nsfwTags: splitList(a.MUNINN_NSFW_TAGS),
        nsfwFolder: stack.some((f) => f.nsfw),
        nsfw: a.MUNINN_NSFW === "1",
      }
      links.push(link)
      last = link
      TAG.lastIndex = end
      continue
    }

    if (name === "dd") {
      const { body, end } = until(after, CLOSE_DD)
      const value = text(body, true).slice(0, 20_000)
      // A <DD> after a folder title describes the folder: not kept.
      if (last && value && last.description === null) last.description = value
      last = null
      TAG.lastIndex = end
      continue
    }
  }

  const recognised = /<!doctype\s+netscape-bookmark-file/i.test(html.slice(0, 2048)) || (sawDl && links.length > 0)
  return { links, recognised, encoding, truncated }
}

// --- writing ---------------------------------------------------------------

/** Text between tags. Control characters, which no title needs, are dropped. */
export function escapeText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

/** An attribute value, always written in double quotes. */
export function escapeAttr(value: string): string {
  return escapeText(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/[\r\n\t]/g, " ")
}

export interface WritableLink {
  url: string
  title: string
  createdAt: Date
  updatedAt?: Date | null
  tags: { name: string; nsfw: boolean }[]
  /** Every collection, the folder one first. */
  collections: { name: string; nsfw: boolean }[]
  notes: string | null
  description: string | null
  /** Sensitive whatever its tags (its own mark, or its site): MUNINN_NSFW on the link. */
  nsfw?: boolean
}

const seconds = (d: Date | null | undefined) => String(Math.floor((d?.getTime() ?? Date.now()) / 1000))

/** A tag name as it can sit in TAGS="a,b": the comma is the separator. */
const tagName = (n: string) => n.replace(/,/g, " ").replace(/\s+/g, " ").trim()

function writeLink(l: WritableLink, indent: string): string {
  const attrs = [`HREF="${escapeAttr(l.url)}"`, `ADD_DATE="${seconds(l.createdAt)}"`]
  if (l.updatedAt) attrs.push(`LAST_MODIFIED="${seconds(l.updatedAt)}"`)
  const tags = l.tags.map((t) => tagName(t.name)).filter(Boolean)
  if (tags.length) attrs.push(`TAGS="${escapeAttr(tags.join(","))}"`)
  const sensitiveTags = l.tags.filter((t) => t.nsfw).map((t) => tagName(t.name)).filter(Boolean)
  if (sensitiveTags.length) attrs.push(`MUNINN_NSFW_TAGS="${escapeAttr(sensitiveTags.join(","))}"`)
  if (l.nsfw) attrs.push('MUNINN_NSFW="1"')
  if (l.collections.length > 1) attrs.push(`MUNINN_COLLECTIONS="${escapeAttr(JSON.stringify(l.collections))}"`)
  const dd = l.notes?.trim() ? l.notes : l.description?.trim() ? l.description : null
  if (dd) attrs.push(`MUNINN_DD="${l.notes?.trim() ? "notes" : "description"}"`)
  let out = `${indent}<DT><A ${attrs.join(" ")}>${escapeText(l.title || l.url)}</A>\n`
  // Line breaks survive as <br>, which every reader turns back into text.
  if (dd) out += `${indent}<DD>${escapeText(dd.trim()).replace(/\r?\n/g, "<br>")}\n`
  return out
}

/**
 * A complete bookmark file. Each plume goes in the folder of its first
 * collection (`collections[0]`), plumes without one at the top; the others
 * are named in MUNINN_COLLECTIONS, read back by Muninn, ignored by browsers,
 * so a browser does not get the same link twice.
 */
export function writeBookmarkFile(
  links: WritableLink[],
  folders: { name: string; nsfw: boolean; createdAt?: Date | null }[],
  title = "Muninn"
): string {
  const byFolder = new Map<string, WritableLink[]>()
  const loose: WritableLink[] = []
  for (const l of links) {
    const first = l.collections[0]?.name
    if (!first) loose.push(l)
    else byFolder.set(first, [...(byFolder.get(first) ?? []), l])
  }
  let out =
    "<!DOCTYPE NETSCAPE-Bookmark-file-1>\n" +
    "<!-- This is an automatically generated file.\n     It will be read and overwritten.\n     DO NOT EDIT! -->\n" +
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n' +
    `<TITLE>${escapeText(title)}</TITLE>\n<H1>${escapeText(title)}</H1>\n<DL><p>\n`
  for (const f of folders) {
    const inside = byFolder.get(f.name)
    if (!inside?.length) continue
    const attrs = [`ADD_DATE="${seconds(f.createdAt ?? inside[0].createdAt)}"`]
    if (f.nsfw) attrs.push('MUNINN_NSFW="1"')
    out += `    <DT><H3 ${attrs.join(" ")}>${escapeText(f.name)}</H3>\n    <DL><p>\n`
    for (const l of inside) out += writeLink(l, "        ")
    out += "    </DL><p>\n"
  }
  for (const l of loose) out += writeLink(l, "    ")
  out += "</DL><p>\n"
  return out
}
