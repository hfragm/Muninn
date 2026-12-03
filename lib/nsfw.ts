import type { SelectQueryBuilder } from "typeorm"
import { BookmarkEntity, type Bookmark } from "./entities/bookmark.entity"
import { CollectionEntity } from "./entities/collection.entity"
import { TagEntity } from "./entities/tag.entity"
import { getSetting } from "./settings"

/**
 * The NSFW gate.
 *
 * A bookmark is hidden when the filter is on and it is marked sensitive on its
 * own (`bookmarks.nsfw`), carries an NSFW-marked tag, or sits in an
 * NSFW-marked collection. Collections matter because marking twelve tags one
 * by one is how people end up with a leak; the plume's own mark is for the one
 * picture that belongs nowhere sensitive.
 *
 * This is the single entry point. Every read path that can surface a bookmark —
 * lists, discover, graph, stats, the wall, collection covers, tag counts — must go
 * through it, because "hidden almost everywhere" is the same as not hidden.
 *
 * The one deliberate exception is the login wallpaper: it is chosen explicitly by
 * the user from any of their own images and is served pre-auth by
 * /api/settings/public. Choosing it is the consent.
 */

/**
 * How a request may see sensitive plumes:
 *
 *   hide — left out entirely (SQL filter, names and counts included).
 *   veil — included, but every sensitive plume is redacted on the server before
 *          the response leaves (see `veilBookmarks`): a placeholder with no
 *          title, address, notes, tags or real image. « Voilé » is a choice of
 *          the device, so it must not need the account to be unlocked, and it
 *          must not carry anything legible either: the phone keeps what it
 *          receives in its offline cache.
 *   show — included in clear.
 *
 * Precedence, highest first:
 *
 *   1. The 18+ notice. Before it is answered, nothing sensitive, whoever asks.
 *   2. An active lens with an `nsfwOverride`. A lens can be on a schedule — "hide
 *      NSFW during work hours" — and a rule the client could opt out of would be
 *      decoration. So the lens wins, and the UI shows the toggle as locked.
 *   3. `?nsfw=0|false` — always honoured: a client may always ask for less.
 *   4. `?nsfw=veil` — the veiled view, whatever the stored setting.
 *   5. `?nsfw=1|true` — clear text only when the account's stored setting is on;
 *      otherwise hidden. The client can no longer open the gate by asking:
 *      a stale tab, a bookmarked URL or a hand-written request used to be
 *      served everything with the setting off.
 *   6. No parameter — the stored setting.
 *
 * Wherever the answer would be `show` (2, 5, 6), the lock has the last word
 * (lib/nsfw-lock.ts): an account with a code or an inactivity timeout gets
 * `show` only from a request carrying an open window, and `hide` otherwise.
 * The client cannot open the gate by asking, nor keep it open by leaving a
 * tab running.
 */
export type NsfwView = "hide" | "veil" | "show"

export async function resolveNsfwView(userId: string, searchParams: URLSearchParams): Promise<NsfwView> {
  const { isAdult } = await import("./accounts")
  if (!(await isAdult(userId))) return "hide"

  // Everything that would answer « show » goes through the lock: with a code
  // or a timeout, only inside an open window (lib/nsfw-lock.ts). Outside it,
  // « hide », never « veil »: the window closing is the lock doing its job.
  const unlocked = async () => {
    const { showAllowed } = await import("./nsfw-lock")
    return (await showAllowed(userId, searchParams)) ? "show" : "hide"
  }

  const override = await activeNsfwOverride(userId, searchParams)
  if (override === "show") return unlocked()
  if (override === "hide") return "hide"

  const raw = searchParams.get("nsfw")
  if (raw === "0" || raw === "false") return "hide"
  if (raw === "veil") return "veil"

  // `?nsfw=1` and no parameter end up in the same place: the stored setting.
  // searchParams doubles as the request scope: one settings read per request,
  // shared with the lens resolution (lib/settings.ts).
  return (await getSetting(userId, "nsfwEnabled", searchParams)) === true ? unlocked() : "hide"
}

/**
 * The view for a single element asked with `reveal=1` (a click or a hold on its
 * veil): « show » from the veiled view; with a code, only inside an open
 * window (lib/nsfw-lock.ts), otherwise "locked", which the route answers with
 * 403 `{ pinRequired: true }` so the client can ask for the code. Without
 * `reveal=1`, the view unchanged.
 */
export async function revealedView(userId: string, searchParams: URLSearchParams, view: NsfwView): Promise<NsfwView | "locked"> {
  if (view !== "veil" || searchParams.get("reveal") !== "1") return view
  const { revealAllowed } = await import("./nsfw-lock")
  return (await revealAllowed(userId, searchParams)) ? "show" : "locked"
}

/** The answer to a reveal the lock refused (see `revealedView`). */
export const PIN_REQUIRED = { error: "Code requis pour afficher ce contenu.", pinRequired: true } as const

/**
 * Whether this request's SQL should include sensitive plumes at all (shown or
 * veiled). A route that includes them in the veiled view must pass what it
 * returns through `veilBookmarks`.
 */
export async function resolveIncludeNsfw(userId: string, searchParams: URLSearchParams): Promise<boolean> {
  return (await resolveNsfwView(userId, searchParams)) !== "hide"
}

/** What a veiled plume is called on every screen. */
export const VEILED_TITLE = "Contenu voilé"
export const VEILED_TAG = "Tag voilé"
export const VEILED_COLLECTION = "Collection voilée"

/**
 * The blurred stand-in for a plume's image: /api/veil makes a 16 px copy of it.
 * Addressed by the plume's id, not by the image's address, so the veiled JSON
 * does not carry the original URL either (an og:image address can say a lot).
 */
export function veilImageUrl(bookmarkId: string): string {
  return `/api/veil?id=${encodeURIComponent(bookmarkId)}`
}

/** One sensitive plume reduced to what a veiled card draws. */
export function veilBookmark<T extends { id: string; image?: string | null }>(b: T): T & { veiled: true; sensitive: true } {
  return {
    ...b,
    title: VEILED_TITLE,
    url: null,
    description: null,
    notes: null,
    image: b.image ? veilImageUrl(b.id) : null,
    video: null,
    favicon: null,
    icon: null,
    latitude: null,
    longitude: null,
    place: null,
    phash: null,
    sourceBookmarkId: null,
    tags: [],
    collections: [],
    nsfw: true,
    sensitive: true,
    veiled: true,
  }
}

/**
 * In the veiled view, redact every sensitive plume of `list`; in the shown
 * view, flag each sensitive one with `sensitive: true` (in clear); hidden,
 * return it unchanged. Every route that returns plumes calls this on its way
 * out. Context fields a route adds next to the plume (a list entry's `done`, a
 * similarity score, a shared plume's owner) are kept.
 *
 * The flag is what lets a client treat a plume as sensitive when nothing it
 * holds says so: a plume on a sensitive site has no NSFW tag and no mark of
 * its own, and the phone must still veil it before it goes to its offline
 * cache.
 *
 * `viewerId`: the reader, when the plumes may be another account's (their
 * sensitive sites count too, see `onSensitiveSite`).
 */
export async function veilBookmarks<T extends { id: string; image?: string | null }>(list: T[], view: NsfwView, viewerId?: string): Promise<T[]> {
  if (view === "hide" || !list.length) return list
  const sensitive = await sensitiveIds(list.map((b) => b.id), viewerId)
  if (!sensitive.size) return list
  if (view === "show") return list.map((b) => (sensitive.has(b.id) ? { ...b, sensitive: true } : b))
  return list.map((b) => (sensitive.has(b.id) ? veilBookmark(b) : b))
}

/** `veilBookmarks` for a single plume, or none. */
export async function veilOne<T extends { id: string; image?: string | null }>(b: T | null | undefined, view: NsfwView, viewerId?: string): Promise<T | null> {
  if (!b) return null
  return (await veilBookmarks([b], view, viewerId))[0]
}

/**
 * The NSFW override of whichever lens is in force, or null.
 *
 * Imported lazily to keep lib/lenses.ts and lib/nsfw.ts from forming a cycle:
 * lenses reads settings, nsfw reads lenses, and both are imported from routes.
 */
export async function activeNsfwOverride(
  userId: string,
  searchParams: URLSearchParams
): Promise<"show" | "hide" | null> {
  // No try/catch. This used to swallow every error as "no lenses table yet",
  // but the table comes with the initial migration, which runs before the
  // first query. What it really swallowed were connection drops and query
  // errors, each of them turning a lens that *forces* the gate closed (hide
  // NSFW during work hours) into no override at all. A lens failure fails the
  // request, it does not open the gate.
  const { resolveLens } = await import("./lenses")
  const lens = await resolveLens(userId, searchParams)
  const value = lens?.nsfwOverride
  return value === "show" || value === "hide" ? value : null
}

/**
 * Drop bookmarks marked sensitive themselves, or reachable through an NSFW
 * tag or an NSFW collection.
 *
 * Filtering in SQL rather than on the client keeps pagination honest (a page of
 * 24 is 24 visible cards) and stops hidden bookmarks going over the wire.
 * Subqueries are built from relation metadata so the generated junction-table
 * column names stay correct, and they use their own aliases so they never
 * interfere with a caller's `leftJoinAndSelect("b.tags", "tag")`.
 *
 * NOT EXISTS, not NOT IN. These were `id NOT IN (SELECT id FROM …)`: two
 * uncorrelated subqueries, which made Postgres collect every hidden bookmark
 * id of every account, twice, before testing each row against both lists.
 * Correlated NOT EXISTS is the same question asked per row, which the planner
 * runs as an anti-join. The two forms only differ when a compared value can be
 * NULL (`x NOT IN (…, NULL)` drops the row, NOT EXISTS keeps it); both sides
 * here are `bookmarks.id`, the primary key, so the filtered set is identical.
 *
 * The subqueries still look at tags and collections of any account, as
 * before: a plume in a shared list is hidden by its owner's flags. Sensitive
 * sites are the owner's, plus the reader's own when `viewerId` is given
 * (routes that show other accounts' plumes pass it).
 */
export function excludeNsfw<T extends Bookmark>(qb: SelectQueryBuilder<T>, alias: string, viewerId?: string) {
  // The correlation uses the caller's bare alias: TypeORM leaves it alone in
  // the subquery (unknown there) and escapes it against the outer query when
  // the whole condition is handed to andWhere below.
  const byTag = qb.connection
    .createQueryBuilder()
    .select("1")
    .from(BookmarkEntity, "nsfw_bt")
    .innerJoin("nsfw_bt.tags", "nsfw_t")
    .where("nsfw_t.nsfw = true")
    .andWhere(`nsfw_bt.id = ${alias}.id`)

  const byCollection = qb.connection
    .createQueryBuilder()
    .select("1")
    .from(BookmarkEntity, "nsfw_bc")
    .innerJoin("nsfw_bc.collections", "nsfw_c")
    .where("nsfw_c.nsfw = true")
    .andWhere(`nsfw_bc.id = ${alias}.id`)

  // The plume's own mark first: the cheapest test, no join.
  qb.andWhere(`${alias}.nsfw = false`)
  qb.andWhere(`NOT EXISTS (${byTag.getQuery()})`)
  qb.andWhere(`NOT EXISTS (${byCollection.getQuery()})`)
  qb.andWhere(`NOT ${onSensitiveSite(alias, viewerId)}`)
  return qb
}

/**
 * SQL: the plume `alias` has its link on a sensitive site of its owner (or
 * of `viewerId`, the account reading it: a friend's plume on a site I
 * declared sensitive is sensitive to me). Mirrors lib/nsfw-sites.ts: the host
 * is taken from the link, lower-cased, trailing dot dropped, and compared
 * with the domain and its subdomains on a label boundary, in both the ASCII
 * and the Unicode spelling (a link may be stored in either).
 *
 * `strpos` first: a cheap test that rules out nearly every row before the
 * regular expression runs.
 *
 * The bare `${alias}.url` / `${alias}.userId` are escaped by TypeORM against
 * the outer query, like the correlations above.
 */
export function onSensitiveSite(alias: string, viewerId?: string): string {
  const host = `lower(rtrim(substring(${alias}.url from '^[A-Za-z][A-Za-z0-9+.-]*://(?:[^/?#@]*@)?([^/?#:]+)'), '.'))`
  const owners = viewerId && UUID.test(viewerId) ? `(${alias}.userId, '${viewerId}'::uuid)` : `(${alias}.userId)`
  const covers = (col: string) => `(${host} = nsfw_s.${col} OR right(${host}, length(nsfw_s.${col}) + 1) = '.' || nsfw_s.${col})`
  return `EXISTS (SELECT 1 FROM nsfw_sites nsfw_s WHERE nsfw_s."userId" IN ${owners} AND ${alias}.url IS NOT NULL AND (strpos(lower(${alias}.url), nsfw_s.domain) > 0 OR strpos(lower(${alias}.url), nsfw_s.unicode) > 0) AND (${covers("domain")} OR ${covers("unicode")}))`
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Whether `excludeNsfw` can remove anything from a query over `userId`'s own
 * bookmarks. When it is false the caller may leave the filter out.
 *
 * The filter is a no-op when none of the account's bookmarks is marked
 * sensitive, carries an NSFW tag or sits in an NSFW collection. That is asked once per request (memoised
 * on the request scope, like the settings) and the answer is never kept beyond
 * it: no TTL, nothing shared between requests or accounts.
 *
 * Two rules keep the skip from ever letting a sensitive plume through:
 *
 *   - The question is the filter's own, not a shortcut: "is one of this
 *     account's bookmarks linked to a flagged tag or collection", whoever owns
 *     the tag. Asking only "has the account flagged anything" would be wrong
 *     the day a bookmark is linked to another account's flagged tag.
 *   - Only for queries restricted to `b.userId = userId`. Lists can hold
 *     friends' plumes, which this account's answer says nothing about: those
 *     routes call `excludeNsfw` unconditionally.
 *
 * The remaining window: the check and the query are two statements, so a tag
 * flagged in between is honoured from the next request, exactly as a tag
 * flagged just after the query would be.
 *
 * Worth it where a request runs several gated queries (stats, discover,
 * memory, review); a single gated query would pay one round-trip to save one.
 * Anything but an explicit "nothing reachable" keeps the filter.
 */
export function ownBookmarksReachNsfw(userId: string, scope: object): Promise<boolean> {
  let byUser = reachableByScope.get(scope)
  if (!byUser) reachableByScope.set(scope, (byUser = new Map()))
  let pending = byUser.get(userId)
  if (!pending) byUser.set(userId, (pending = loadOwnNsfwReachable(userId)))
  return pending
}

const reachableByScope = new WeakMap<object, Map<string, Promise<boolean>>>()

async function loadOwnNsfwReachable(userId: string): Promise<boolean> {
  const { getDB } = await import("./db")
  const db = await getDB()
  const [row] = await db.query(
    `SELECT EXISTS (
        SELECT 1 FROM tags t
        JOIN bookmark_tags bt ON bt."tagsId" = t.id
        JOIN bookmarks b ON b.id = bt."bookmarksId"
        WHERE t.nsfw = true AND b."userId" = $1
      ) OR EXISTS (
        SELECT 1 FROM collections c
        JOIN bookmark_collections bc ON bc."collectionsId" = c.id
        JOIN bookmarks b ON b.id = bc."bookmarksId"
        WHERE c.nsfw = true AND b."userId" = $1
      ) OR EXISTS (
        SELECT 1 FROM bookmarks b WHERE b.nsfw = true AND b."userId" = $1
      ) OR EXISTS (
        SELECT 1 FROM nsfw_sites s WHERE s."userId" = $1
      ) AS "reachable"`,
    [userId]
  )
  return row?.reachable !== false
}

/**
 * Ids of every bookmark the gate hides. For the few places that can't express
 * the filter as a query builder clause and have to post-filter in memory.
 */
export async function hiddenBookmarkIds(userId: string): Promise<Set<string>> {
  const { getDB } = await import("./db")
  const db = await getDB()

  const rows = await db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .select("b.id", "id")
    .leftJoin("b.tags", "t")
    .leftJoin("b.collections", "c")
    .where("b.userId = :userId", { userId })
    .andWhere(`(b.nsfw = true OR t.nsfw = true OR c.nsfw = true OR ${onSensitiveSite("b")})`)
    .getRawMany<{ id: string }>()

  return new Set(rows.map((r) => r.id))
}

/** The account's sensitive sites, alphabetical (lib/nsfw-sites.ts). */
export async function listSensitiveSites(userId: string): Promise<{ domain: string; unicode: string }[]> {
  const { getDB } = await import("./db")
  const { NsfwSiteEntity } = await import("./entities/nsfw-site.entity")
  const db = await getDB()
  const rows = await db.getRepository(NsfwSiteEntity).find({ where: { userId }, order: { domain: "ASC" } })
  return rows.map((r) => ({ domain: r.domain, unicode: r.unicode }))
}

/** Names of NSFW-marked tags — used to hide the tags themselves, not just their contents. */
export async function nsfwTagNames(userId: string): Promise<string[]> {
  const { getDB } = await import("./db")
  const db = await getDB()
  const tags = await db.getRepository(TagEntity).find({ where: { userId, nsfw: true } })
  return tags.map((t) => t.name)
}

/** Ids of NSFW-marked collections — used to hide the collections themselves. */
export async function nsfwCollectionIds(userId: string): Promise<string[]> {
  const { getDB } = await import("./db")
  const db = await getDB()
  const cols = await db.getRepository(CollectionEntity).find({ where: { userId, nsfw: true } })
  return cols.map((c) => c.id)
}

/**
 * Which of these bookmarks are sensitive: marked themselves, an NSFW tag or
 * collection of their owner, or a link on a sensitive site of their owner
 * (or of `viewerId`, the reader). For screens that show bookmarks without
 * their tags, such as a friend's plume in a shared list or a folder's preview
 * images: the phone veils them on this flag, and the owner's tags stay
 * private.
 */
export async function sensitiveIds(ids: string[], viewerId?: string): Promise<Set<string>> {
  if (!ids.length) return new Set()
  const { getDB } = await import("./db")
  const db = await getDB()
  const rows = await db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .select("b.id", "id")
    .leftJoin("b.tags", "t")
    .leftJoin("b.collections", "c")
    .where("b.id IN (:...ids)", { ids })
    .andWhere(`(b.nsfw = true OR t.nsfw = true OR c.nsfw = true OR ${onSensitiveSite("b", viewerId)})`)
    .getRawMany<{ id: string }>()
  return new Set(rows.map((r) => r.id))
}
