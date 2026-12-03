import type { SelectQueryBuilder } from "typeorm"
import { parseIcon } from "./icons"
import { getDB } from "./db"
import type { Bookmark } from "./entities/bookmark.entity"
import { LensEntity, type Lens } from "./entities/lens.entity"
import {
  applyRelationFilter,
  describeSchedule as describeWindow,
  isScheduledNow as isWindowActive,
  parseNames,
  parseSchedule,
} from "./schedule"
import { getSetting } from "./settings"

/**
 * Lens resolution and query application.
 *
 * A lens narrows what the app shows, and can do it on a daily schedule. That
 * schedule is the reason resolution happens server-side: "hide NSFW during work
 * hours" has to be enforced, not suggested, or it isn't worth having.
 *
 * The window and relation-filter mechanics live in lib/schedule.ts, shared with
 * wall programmes.
 */

export const isScheduledNow = (lens: Lens, now: Date) => isWindowActive(lens, now)
export const describeSchedule = (lens: Lens) => describeWindow(lens)

/**
 * The lens in force for this request.
 *
 * Precedence:
 *   1. `?lens=<id>` — an explicit pick for this request; `none` means unfiltered
 *   2. a lens whose daily window contains "now" (lowest `position` wins an overlap)
 *   3. the lens last activated by hand
 */
export function resolveLens(userId: string, searchParams: URLSearchParams, now?: Date): Promise<Lens | null> {
  // An explicit clock is a hypothetical ("which lens at 22:00"): its own answer, uncached.
  if (now) return loadLens(userId, searchParams, now)
  let byUser = lensByScope.get(searchParams)
  if (!byUser) lensByScope.set(searchParams, (byUser = new Map()))
  let pending = byUser.get(userId)
  if (!pending) byUser.set(userId, (pending = loadLens(userId, searchParams, new Date())))
  return pending
}

/**
 * Per-request memo, keyed on the request's own `URLSearchParams` and then on
 * the account.
 *
 * The lens is resolved twice on the hot path: once by the NSFW gate (a lens can
 * force it) and once by /api/bookmarks to narrow the query. Each resolution
 * read the lenses and then the active-lens setting, so a listing paid four
 * queries for one answer. Same scope rule as lib/settings.ts: the object is
 * built fresh from `request.url` on each request, so the memo cannot outlive
 * the request or reach another one. Callers outside a request pass a
 * `new URLSearchParams()` of their own.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const lensByScope = new WeakMap<URLSearchParams, Map<string, Promise<Lens | null>>>()

async function loadLens(userId: string, searchParams: URLSearchParams, now: Date): Promise<Lens | null> {
  const raw = searchParams.get("lens")
  if (raw === "none") return null

  const db = await getDB()
  const repo = db.getRepository(LensEntity)

  // Not a uuid: no lens has that id. Asking Postgres would be a type error,
  // and an error here now fails the request (see activeNsfwOverride).
  if (raw) return UUID.test(raw) ? repo.findOne({ where: { id: raw, userId } }) : null

  const all = await repo.find({ where: { userId }, order: { position: "ASC", name: "ASC" } })

  const scheduled = all.find((l) => isWindowActive(l, now))
  if (scheduled) return scheduled

  // Same scope: shares the settings read with the NSFW gate's.
  const activeId = await getSetting(userId, "activeLensId", searchParams)
  return activeId ? (all.find((l) => l.id === activeId) ?? null) : null
}

/** Restrict a bookmark query to a lens. */
export function applyLens<T extends Bookmark>(qb: SelectQueryBuilder<T>, alias: string, lens: Lens) {
  applyRelationFilter(qb, alias, {
    relation: "tags", column: "name", key: "lensIncTag",
    values: lens.includeTags ?? [],
  })
  applyRelationFilter(qb, alias, {
    relation: "tags", column: "name", key: "lensExcTag", negate: true,
    values: lens.excludeTags ?? [],
  })
  applyRelationFilter(qb, alias, {
    relation: "collections", column: "id", key: "lensIncCol",
    values: lens.includeCollections ?? [],
  })
  applyRelationFilter(qb, alias, {
    relation: "collections", column: "id", key: "lensExcCol", negate: true,
    values: lens.excludeCollections ?? [],
  })
  return qb
}

/** Validate and normalise a lens payload from a request body. */
export function parseLensInput(body: Record<string, unknown>) {
  return {
    name: typeof body.name === "string" ? body.name.trim().slice(0, 60) : "",
    icon: parseIcon(body.icon) ?? null,
    includeTags: parseNames(body.includeTags),
    excludeTags: parseNames(body.excludeTags),
    includeCollections: parseNames(body.includeCollections),
    excludeCollections: parseNames(body.excludeCollections),
    ...parseSchedule(body),
    nsfwOverride:
      body.nsfwOverride === "show" || body.nsfwOverride === "hide" ? body.nsfwOverride : null,
    sort: body.sort === "title" ? "title" : "createdAt",
    theme: body.theme === "light" || body.theme === "dark" ? body.theme : null,
    position: typeof body.position === "number" && Number.isFinite(body.position) ? body.position : 0,
  }
}
