import { randomUUID } from "node:crypto"
import type { EntityManager } from "typeorm"
import { getDB } from "./db"
import { parseBookmarkFile, type ParsedLink } from "./netscape"
import { suggestedSite } from "./nsfw-sites"
import { plumeQuota, plumeRefusal, type Refusal } from "./plan"
import { BlockedUrlError, checkPublicUrlSyntax } from "./safe-fetch"
import type { SessionUser } from "./session"
import { getSetting } from "./settings"
import { nextColor } from "./utils"

/**
 * Importing a bookmark file (Netscape format, lib/netscape.ts) into one
 * account: what it would do (`previewImport`), then doing it (`runImport`).
 * Both read the whole file again: nothing is kept on the server between the
 * preview and the import, so there is nothing to clean up when the person
 * walks away from the preview.
 *
 * - Folders become collections (« Cuisine / Desserts » for a nested one,
 *   the browser's own roots such as the bookmarks bar left out), or every
 *   plume goes into one collection « Import du JJ/MM », or none.
 * - TAGS become tags, ADD_DATE the date the plume was added, the <DD> its
 *   notes (the page's own description is read afterwards).
 * - A link already in the account (same address, trimmed, as POST
 *   /api/bookmarks compares) is not added again, and counted. The same link
 *   twice in the file is one plume, with the tags and collections of both.
 * - Only http and https addresses on the public internet are kept: an
 *   internal address (127.0.0.1, 192.168.x, a .local name), file:,
 *   javascript:, place: are refused and listed. The check is the DNS-free one
 *   (lib/safe-fetch.ts): a name that resolves inside is caught when its page
 *   is read, every hop, like any other.
 * - The free plan's limit applies (lib/plan.ts): past the room left, only the
 *   first plumes of the file are added, and the preview says how many. With
 *   no room at all the import is refused like any other new plume (402).
 * - Sensitive marks are never weakened: existing tags and collections keep
 *   theirs, new ones take the file's (a Muninn export marks them), and a
 *   plume the file marks sensitive (a sensitive tag, folder, or the link
 *   itself) that would arrive without any sensitive tag or collection is
 *   marked sensitive on its own (bookmarks.nsfw).
 * - Links on known adult sites (lib/nsfw-sites.ts, decided here, nothing
 *   asked over the network) are counted in the preview: « Marquer comme
 *   sensible ? ». Accepted (`markAdult`), they are marked like the above.
 *   Links on the account's own sensitive sites need nothing: the gate covers
 *   them already.
 *
 * Pages are not read here: each new plume is queued for lib/import-queue.ts,
 * which fills image, description and icon in the background, a few at a time.
 */

/** Largest file accepted: under the 10 MB the proxy buffers (proxy.ts), multipart included. */
export const MAX_IMPORT_BYTES = 10_000_000
/** Most links read from one file. */
export const MAX_IMPORT_LINKS = 20_000

export type FolderMode = "folders" | "single" | "none"

export function parseFolderMode(raw: unknown): FolderMode {
  return raw === "single" || raw === "none" ? raw : "folders"
}

/** The collection every plume goes into with « single »: « Import du 03/12 ». */
export function singleCollectionName(now = new Date()): string {
  const d = now.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" })
  return `Import du ${d}`
}

interface Candidate {
  url: string
  title: string
  /** The title is the file's; false when it is made from the address and may be replaced. */
  titled: boolean
  createdAt: Date | null
  tags: string[]
  nsfwTags: Set<string>
  collections: { name: string; nsfw: boolean }[]
  notes: string | null
  description: string | null
  /** The file marks it sensitive (a sensitive tag, folder or link of a Muninn export). */
  sensitive: boolean
  /** The known adult site its link is on, for the suggestion; null otherwise. */
  adultSite: string | null
}

export interface Refused {
  url: string
  title: string
  reason: string
}

export interface ImportAnalysis {
  recognised: boolean
  encoding: string
  /** Links read in the file (every <A>). */
  found: number
  candidates: Candidate[]
  duplicatesInAccount: number
  duplicateSamples: { url: string; title: string }[]
  duplicatesInFile: number
  refused: Refused[]
  /** Collections the import files into, with how many plumes and whether they already exist. */
  collections: { name: string; count: number; exists: boolean; nsfw: boolean }[]
  tags: { name: string; count: number; exists: boolean }[]
  sensitive: number
  /** Links on known adult sites, by site (the suggestion). */
  adultSites: { domain: string; count: number }[]
}

export class ImportFileError extends Error {
  readonly status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

const lower = (s: string) => s.toLocaleLowerCase("fr")

function fallbackTitle(url: URL): string {
  const path = url.pathname === "/" ? "" : decodeURIComponentSafe(url.pathname)
  return `${url.hostname.replace(/^www\./, "")}${path}`.slice(0, 300)
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

function collectionsOf(link: ParsedLink, mode: FolderMode, single: string): { name: string; nsfw: boolean }[] {
  if (mode === "none") return []
  if (mode === "single") return [{ name: single, nsfw: false }]
  // A Muninn export names every collection; the folder is only the first.
  if (link.collections?.length) return link.collections
  if (!link.folder.length) return []
  return [{ name: link.folder.join(" / ").slice(0, 100), nsfw: link.nsfwFolder }]
}

/**
 * Read the file and sort its links against the account: what would be
 * added, what is already there, what is refused. Throws ImportFileError for
 * a file that cannot be imported at all.
 */
export async function analyseImport(
  m: EntityManager,
  userId: string,
  bytes: Uint8Array,
  mode: FolderMode,
  now = new Date()
): Promise<ImportAnalysis> {
  if (bytes.byteLength > MAX_IMPORT_BYTES) {
    throw new ImportFileError(`Fichier trop gros : ${Math.round(bytes.byteLength / 1e6)} Mo, la limite est de ${MAX_IMPORT_BYTES / 1e6} Mo.`, 413)
  }
  const parsed = parseBookmarkFile(bytes, MAX_IMPORT_LINKS)
  if (parsed.truncated) {
    throw new ImportFileError(
      `Ce fichier contient plus de ${MAX_IMPORT_LINKS.toLocaleString("fr-FR")} liens. Exporte un dossier à la fois depuis ton navigateur.`,
      413
    )
  }
  if (!parsed.recognised || parsed.links.length === 0) {
    throw new ImportFileError(
      "Ce fichier ne ressemble pas à un export de favoris (format « Netscape », le fichier .html que proposent Chrome, Firefox, Safari, Edge, Pinboard ou Raindrop)."
    )
  }
  // The « Marquer comme sensible ? » suggestion, unless the account turned it
  // off; a link already on one of its own sensitive sites needs none.
  const [suggest, ownSites]: [boolean, string[]] = await Promise.all([
    getSetting(userId, "nsfwSuggest"),
    m.query(`SELECT domain FROM nsfw_sites WHERE "userId" = $1`, [userId]).then((rows: { domain: string }[]) => rows.map((r) => r.domain)),
  ])

  const single = singleCollectionName(now)
  const refused: Refused[] = []
  const byUrl = new Map<string, Candidate>()
  let duplicatesInFile = 0

  for (const link of parsed.links) {
    const label = link.title || link.href
    if (!link.href) {
      refused.push({ url: "", title: label, reason: "Pas d'adresse." })
      continue
    }
    let parsedUrl: URL
    try {
      parsedUrl = checkPublicUrlSyntax(link.href).parsed
    } catch (e) {
      refused.push({ url: link.href.slice(0, 300), title: label.slice(0, 200), reason: e instanceof BlockedUrlError ? e.message : "Adresse invalide." })
      continue
    }
    // Stored as written (trimmed), compared the same way as POST /api/bookmarks.
    const url = link.href
    const collections = collectionsOf(link, mode, single)
    const nsfwTags = new Set(link.nsfwTags.map(lower))
    const sensitive = link.nsfw || collections.some((c) => c.nsfw) || link.tags.some((t) => nsfwTags.has(lower(t)))
    const existing = byUrl.get(url)
    if (existing) {
      // The same link twice in the file: one plume, filed in both places.
      duplicatesInFile++
      for (const t of link.tags) if (!existing.tags.some((x) => lower(x) === lower(t))) existing.tags.push(t)
      for (const t of nsfwTags) existing.nsfwTags.add(t)
      for (const c of collections) {
        const there = existing.collections.find((x) => lower(x.name) === lower(c.name))
        if (!there) existing.collections.push(c)
        else there.nsfw ||= c.nsfw
      }
      existing.sensitive ||= sensitive
      if (!existing.notes && link.description && link.descriptionIs !== "description") existing.notes = link.description
      continue
    }
    byUrl.set(url, {
      url,
      title: (link.title || fallbackTitle(parsedUrl)).slice(0, 1000),
      titled: !!link.title,
      createdAt: link.addDate,
      tags: link.tags.slice(0, 50),
      nsfwTags,
      collections,
      notes: link.description && link.descriptionIs !== "description" ? link.description : null,
      description: link.description && link.descriptionIs === "description" ? link.description : null,
      sensitive,
      adultSite: suggest ? suggestedSite(url, ownSites) : null,
    })
  }

  // Already in the account: the same address, as POST /api/bookmarks compares it.
  const urls = [...byUrl.keys()]
  const present = new Set<string>()
  for (let i = 0; i < urls.length; i += 5000) {
    const rows: { url: string }[] = await m.query(`SELECT url FROM bookmarks WHERE "userId" = $1 AND url = ANY($2::text[])`, [userId, urls.slice(i, i + 5000)])
    for (const r of rows) present.add(r.url)
  }
  const candidates: Candidate[] = []
  const duplicateSamples: { url: string; title: string }[] = []
  for (const c of byUrl.values()) {
    if (present.has(c.url)) {
      if (duplicateSamples.length < 5) duplicateSamples.push({ url: c.url, title: c.title })
      continue
    }
    candidates.push(c)
  }

  const [existingCollections, existingTags]: [{ name: string; nsfw: boolean }[], { name: string }[]] = await Promise.all([
    m.query(`SELECT name, nsfw FROM collections WHERE "userId" = $1`, [userId]),
    m.query(`SELECT name FROM tags WHERE "userId" = $1`, [userId]),
  ])
  const collectionNsfw = new Map(existingCollections.map((c) => [lower(c.name), c.nsfw]))
  const tagNames = new Set(existingTags.map((t) => lower(t.name)))

  return {
    recognised: parsed.recognised,
    encoding: parsed.encoding,
    found: parsed.links.length,
    candidates,
    duplicatesInAccount: present.size,
    duplicateSamples,
    duplicatesInFile,
    refused,
    collections: summarise(candidates.flatMap((c) => c.collections.map((x) => ({ key: x.name, nsfw: x.nsfw })))).map((s) => ({
      name: s.key,
      count: s.count,
      exists: collectionNsfw.has(lower(s.key)),
      // An existing collection keeps its own mark, whatever the file says.
      nsfw: collectionNsfw.get(lower(s.key)) ?? s.nsfw,
    })),
    tags: summarise(candidates.flatMap((c) => c.tags.map((t) => ({ key: t, nsfw: false })))).map((s) => ({
      name: s.key,
      count: s.count,
      exists: tagNames.has(lower(s.key)),
    })),
    sensitive: candidates.filter((c) => c.sensitive).length,
    adultSites: summarise(candidates.filter((c) => c.adultSite && !c.sensitive).map((c) => ({ key: c.adultSite!, nsfw: true }))).map((s) => ({
      domain: s.key,
      count: s.count,
    })),
  }
}

/** Names counted case-insensitively, in order of first appearance, the first spelling kept. */
function summarise(items: { key: string; nsfw: boolean }[]): { key: string; count: number; nsfw: boolean }[] {
  const out = new Map<string, { key: string; count: number; nsfw: boolean }>()
  for (const it of items) {
    const k = lower(it.key)
    const s = out.get(k)
    if (s) {
      s.count++
      s.nsfw ||= it.nsfw
    } else out.set(k, { key: it.key, count: 1, nsfw: it.nsfw })
  }
  return [...out.values()]
}

export interface ImportPreview {
  found: number
  importable: number
  /** What the import would add now: `importable`, or fewer past the free plan's limit. */
  willImport: number
  /** Left out by the free plan's limit (the last ones of the file). */
  overLimit: number
  /** Room left on the free plan; null when unlimited. */
  remaining: number | null
  limit: number
  duplicatesInAccount: number
  duplicateSamples: { url: string; title: string }[]
  duplicatesInFile: number
  refused: number
  refusedSamples: Refused[]
  collections: { name: string; count: number; exists: boolean; nsfw: boolean }[]
  tags: { total: number; new: number }
  sensitive: number
  /** Links on known adult sites, by site: « Marquer comme sensible ? » (`markAdult`). */
  adultSites: { domain: string; count: number }[]
  mode: FolderMode
  singleCollection: string
  encoding: string
}

function previewOf(a: ImportAnalysis, remaining: number | null, limit: number, mode: FolderMode, now: Date): ImportPreview {
  const willImport = remaining === null ? a.candidates.length : Math.min(remaining, a.candidates.length)
  return {
    found: a.found,
    importable: a.candidates.length,
    willImport,
    overLimit: a.candidates.length - willImport,
    remaining,
    limit,
    duplicatesInAccount: a.duplicatesInAccount,
    duplicateSamples: a.duplicateSamples,
    duplicatesInFile: a.duplicatesInFile,
    refused: a.refused.length,
    refusedSamples: a.refused.slice(0, 50),
    collections: a.collections.slice(0, 200),
    tags: { total: a.tags.length, new: a.tags.filter((t) => !t.exists).length },
    sensitive: a.sensitive,
    adultSites: a.adultSites,
    mode,
    singleCollection: singleCollectionName(now),
    encoding: a.encoding,
  }
}

/** What the import of this file would do, without changing anything. */
export async function previewImport(user: SessionUser, bytes: Uint8Array, mode: FolderMode): Promise<ImportPreview> {
  const db = await getDB()
  const now = new Date()
  const analysis = await analyseImport(db.manager, user.id, bytes, mode, now)
  const quota = await plumeQuota(user)
  return previewOf(analysis, quota.remaining, quota.limit, mode, now)
}

export interface ImportReport extends ImportPreview {
  importId: string | null
  created: number
  collectionsCreated: number
  tagsCreated: number
  /** Plumes marked sensitive on their own, to stay hidden (the file's marks, the suggestion accepted). */
  markedSensitive: number
  fileName: string | null
}

/**
 * Import the file. One transaction: everything or nothing. Imports of one
 * account run one at a time (an advisory lock), so two at once cannot both
 * take the last free places or create the same collection twice.
 */
export async function runImport(
  user: SessionUser,
  bytes: Uint8Array,
  mode: FolderMode,
  fileName: string | null,
  markAdult = false
): Promise<{ report: ImportReport } | { refusal: Refusal }> {
  const db = await getDB()
  const now = new Date()
  const result = await db.transaction(async (m): Promise<{ report: ImportReport } | { refusal: Refusal }> => {
    await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`muninn-import:${user.id}`])
    const a = await analyseImport(m, user.id, bytes, mode, now)
    const quota = await plumeQuota(user)
    if (quota.remaining === 0 && a.candidates.length > 0) {
      const refusal = await plumeRefusal(user, a.candidates.length)
      if (refusal) return { refusal }
    }
    const preview = previewOf(a, quota.remaining, quota.limit, mode, now)
    // The first ones of the file, in its order: what the preview announced.
    const take = a.candidates.slice(0, preview.willImport)

    // Collections: found by name, whatever the case; created last in the grid.
    const collectionRows: { id: string; name: string; nsfw: boolean; position: number }[] = await m.query(
      `SELECT id, name, nsfw, position FROM collections WHERE "userId" = $1`,
      [user.id]
    )
    const collectionByName = new Map(collectionRows.map((c) => [lower(c.name), c]))
    let position = collectionRows.reduce((max, c) => Math.max(max, c.position), -1)
    let collectionsCreated = 0
    // What the file marks sensitive, for the collections and tags it creates.
    const nsfwCollectionKeys = new Set(take.flatMap((x) => x.collections.filter((y) => y.nsfw).map((y) => lower(y.name))))
    const nsfwTagKeys = new Set(take.flatMap((x) => x.tags.filter((t) => x.nsfwTags.has(lower(t))).map(lower)))
    for (const c of take.flatMap((x) => x.collections)) {
      const key = lower(c.name)
      const there = collectionByName.get(key)
      if (there) continue
      const wantNsfw = nsfwCollectionKeys.has(key)
      const [row]: { id: string }[] = await m.query(
        `INSERT INTO collections ("userId", name, nsfw, position) VALUES ($1, $2, $3, $4) RETURNING id`,
        [user.id, c.name, wantNsfw, ++position]
      )
      collectionByName.set(key, { id: row.id, name: c.name, nsfw: wantNsfw, position })
      collectionsCreated++
    }

    // Tags: the same, with the next colour of the palette as POST /api/tags does.
    const tagRows: { id: string; name: string; nsfw: boolean; color: string }[] = await m.query(
      `SELECT id, name, nsfw, color FROM tags WHERE "userId" = $1`,
      [user.id]
    )
    const tagByName = new Map(tagRows.map((t) => [lower(t.name), t]))
    const colors = tagRows.map((t) => t.color)
    let tagsCreated = 0
    const ensureTag = async (name: string, nsfw: boolean) => {
      const key = lower(name)
      const there = tagByName.get(key)
      if (there) return there
      const color = nextColor(colors)
      colors.push(color)
      const [row]: { id: string }[] = await m.query(
        `INSERT INTO tags ("userId", name, color, nsfw) VALUES ($1, $2, $3, $4) RETURNING id`,
        [user.id, name, color, nsfw]
      )
      const created = { id: row.id, name, nsfw, color }
      tagByName.set(key, created)
      tagsCreated++
      return created
    }
    for (const c of take) {
      for (const t of c.tags) await ensureTag(t, nsfwTagKeys.has(lower(t)))
    }

    // Never weaker than the file: a plume it marks sensitive (or on an adult
    // site, the suggestion accepted), filed only under tags and collections
    // this account does not mark, is marked sensitive on its own.
    let markedSensitive = 0
    const marked = new Set<Candidate>()
    for (const c of take) {
      if (!c.sensitive && !(markAdult && c.adultSite)) continue
      const covered =
        c.tags.some((t) => tagByName.get(lower(t))?.nsfw) || c.collections.some((x) => collectionByName.get(lower(x.name))?.nsfw)
      if (covered) continue
      marked.add(c)
      markedSensitive++
    }

    // The plumes, by batches, with ids made here so the links need no RETURNING order.
    const ids = take.map(() => randomUUID())
    const BATCH = 2000
    for (let i = 0; i < take.length; i += BATCH) {
      const part = take.slice(i, i + BATCH)
      const partIds = ids.slice(i, i + BATCH)
      await m.query(
        `INSERT INTO bookmarks (id, "userId", url, title, notes, description, type, "createdAt", "updatedAt", nsfw)
         SELECT u.id, $2::uuid, u.url, u.title, u.notes, u.description, 'link', COALESCE(u.created, now()), now(), u.nsfw
           FROM unnest($1::uuid[], $3::text[], $4::text[], $5::text[], $6::text[], $7::timestamp[], $8::boolean[]) AS u(id, url, title, notes, description, created, nsfw)`,
        [
          partIds,
          user.id,
          part.map((c) => c.url),
          part.map((c) => c.title),
          part.map((c) => c.notes),
          part.map((c) => c.description),
          part.map((c) => c.createdAt ?? null),
          part.map((c) => marked.has(c)),
        ]
      )
    }
    const tagLinks: [string, string][] = []
    const collectionLinks: [string, string][] = []
    take.forEach((c, i) => {
      const tagIds = new Set(c.tags.map((t) => tagByName.get(lower(t))!.id))
      for (const t of tagIds) tagLinks.push([ids[i], t])
      for (const id of new Set(c.collections.map((x) => collectionByName.get(lower(x.name))!.id))) collectionLinks.push([ids[i], id])
    })
    for (let i = 0; i < tagLinks.length; i += 10_000) {
      const part = tagLinks.slice(i, i + 10_000)
      await m.query(`INSERT INTO bookmark_tags ("bookmarksId", "tagsId") SELECT * FROM unnest($1::uuid[], $2::uuid[])`, [part.map((p) => p[0]), part.map((p) => p[1])])
    }
    for (let i = 0; i < collectionLinks.length; i += 10_000) {
      const part = collectionLinks.slice(i, i + 10_000)
      await m.query(`INSERT INTO bookmark_collections ("bookmarksId", "collectionsId") SELECT * FROM unnest($1::uuid[], $2::uuid[])`, [
        part.map((p) => p[0]),
        part.map((p) => p[1]),
      ])
    }

    const report: ImportReport = {
      ...preview,
      importId: null,
      created: take.length,
      collectionsCreated,
      tagsCreated,
      markedSensitive,
      fileName,
    }
    if (take.length) {
      const [row]: { id: string }[] = await m.query(
        `INSERT INTO bookmark_imports ("userId", "fileName", report, "enrichTotal") VALUES ($1, $2, $3, $4) RETURNING id`,
        [user.id, fileName?.slice(0, 255) ?? null, JSON.stringify(storedReport(report)), take.length]
      )
      report.importId = row.id
      for (let i = 0; i < take.length; i += 5000) {
        const n = Math.min(5000, take.length - i)
        await m.query(
          `INSERT INTO import_queue ("bookmarkId", "importId", position, "replaceTitle")
           SELECT u.id, $2::uuid, u.pos, u.replace FROM unnest($1::uuid[], $3::int[], $4::boolean[]) AS u(id, pos, replace)`,
          [ids.slice(i, i + n), row.id, Array.from({ length: n }, (_, k) => i + k), take.slice(i, i + n).map((c) => !c.titled)]
        )
      }
    }
    return { report }
  })
  if ("report" in result && result.report.importId) {
    const { kickImportQueue } = await import("./import-queue")
    kickImportQueue()
  }
  return result
}

/** What is kept of a report in bookmark_imports: the counts, not the samples. */
function storedReport(r: ImportReport) {
  return {
    found: r.found,
    created: r.created,
    overLimit: r.overLimit,
    duplicatesInAccount: r.duplicatesInAccount,
    duplicatesInFile: r.duplicatesInFile,
    refused: r.refused,
    collectionsCreated: r.collectionsCreated,
    tagsCreated: r.tagsCreated,
    markedSensitive: r.markedSensitive,
    sensitive: r.sensitive,
    mode: r.mode,
  }
}

export interface ImportProgress {
  id: string
  fileName: string | null
  createdAt: string
  report: ReturnType<typeof storedReport>
  /** Pages still to read, read, failed. */
  pending: number
  done: number
  failed: number
  total: number
  finished: boolean
  stopped: boolean
}

/** The account's last imports and where their background reading is. */
export async function importProgress(userId: string, limit = 5): Promise<ImportProgress[]> {
  const db = await getDB()
  const rows: {
    id: string
    fileName: string | null
    createdAt: Date
    report: ReturnType<typeof storedReport>
    enrichTotal: number
    enrichDone: number
    enrichFailed: number
    stoppedAt: Date | null
    finishedAt: Date | null
    pending: string
  }[] = await db.query(
    `SELECT i.*, (SELECT count(*) FROM import_queue q WHERE q."importId" = i.id) AS pending
       FROM bookmark_imports i WHERE i."userId" = $1 ORDER BY i."createdAt" DESC LIMIT $2`,
    [userId, limit]
  )
  return rows.map((r) => ({
    id: r.id,
    fileName: r.fileName,
    createdAt: new Date(r.createdAt).toISOString(),
    report: r.report,
    pending: Number(r.pending),
    done: r.enrichDone,
    failed: r.enrichFailed,
    total: r.enrichTotal,
    finished: !!r.finishedAt || Number(r.pending) === 0,
    stopped: !!r.stoppedAt,
  }))
}

/** Stop reading the pages of an import: its plumes stay as imported. */
export async function stopImport(userId: string, importId: string): Promise<boolean> {
  const db = await getDB()
  return db.transaction(async (m) => {
    const [, affected]: [unknown, number] = await m.query(
      `UPDATE bookmark_imports SET "stoppedAt" = now(), "finishedAt" = COALESCE("finishedAt", now()) WHERE id = $1 AND "userId" = $2`,
      [importId, userId]
    )
    if (!affected) return false
    await m.query(`DELETE FROM import_queue WHERE "importId" = $1`, [importId])
    return true
  })
}
