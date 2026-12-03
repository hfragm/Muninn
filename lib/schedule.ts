import type { SelectQueryBuilder } from "typeorm"
import { BookmarkEntity, type Bookmark } from "./entities/bookmark.entity"

/**
 * Shared machinery for anything that runs on a daily window or filters bookmarks
 * by a relation.
 *
 * Lenses and wall programmes are separate concepts on purpose — a lens is what
 * *you* are looking at, a programme is what a screen shows a room — but they
 * schedule and filter identically. Keeping two copies meant a change like "every
 * other week" or a timezone field had two places to land, and one of them would
 * eventually be missed.
 */

// ── Daily windows ───────────────────────────────────────────────────────────

/** Anything with an optional daily window. */
export interface Scheduled {
  startHour?: number | null
  endHour?: number | null
  days: number[]
}

/** True when `hour` falls inside a window that may cross midnight. */
export function withinWindow(hour: number, startHour: number, endHour: number): boolean {
  // 22 → 6 means "from 22:00 until 06:00", so the comparison flips.
  return startHour <= endHour
    ? hour >= startHour && hour < endHour
    : hour >= startHour || hour < endHour
}

/**
 * Whether a window contains `now`.
 *
 * No window at all is deliberately false: such a rule is only ever chosen by
 * hand, or acts as a fallback its owner selects explicitly.
 */
export function isScheduledNow(rule: Scheduled, now: Date): boolean {
  if (rule.startHour == null || rule.endHour == null) return false

  const days = Array.isArray(rule.days) ? rule.days : []
  if (days.length > 0 && !days.includes(now.getDay())) return false

  return withinWindow(now.getHours(), rule.startHour, rule.endHour)
}

const DAY_LABELS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"]

/** Human-readable window. Returns null when there isn't one. */
export function describeSchedule(rule: Scheduled): string | null {
  if (rule.startHour == null || rule.endHour == null) return null
  const hh = (h: number) => `${String(h).padStart(2, "0")}h`
  const when = `${hh(rule.startHour)} à ${hh(rule.endHour)}`
  const days = Array.isArray(rule.days) ? rule.days : []
  return days.length === 0 ? when : `${when} · ${days.map((d) => DAY_LABELS[d]).join(" ")}`
}

/** Validate an hour from a request body. */
export function parseHour(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null
  const h = Math.floor(v)
  return h >= 0 && h <= 23 ? h : null
}

/**
 * Validate a window. Both bounds or neither — a half-specified window is
 * meaningless, and silently keeping one half would produce a rule that never
 * fires for reasons nobody can see in the UI.
 */
export function parseSchedule(body: Record<string, unknown>): Scheduled {
  const startHour = parseHour(body.startHour)
  const endHour = parseHour(body.endHour)
  const complete = startHour !== null && endHour !== null

  return {
    startHour: complete ? startHour : null,
    endHour: complete ? endHour : null,
    days: Array.isArray(body.days)
      ? [...new Set(body.days.filter((d): d is number => typeof d === "number" && d >= 0 && d <= 6))]
      : [],
  }
}

/** Deduplicated, non-empty strings from a request body array. */
export function parseNames(v: unknown): string[] {
  return Array.isArray(v)
    ? [...new Set(v.filter((t): t is string => typeof t === "string" && !!t))]
    : []
}

// ── Relation filters ────────────────────────────────────────────────────────

export interface RelationFilter {
  /** Bookmark relation to join: "tags" or "collections". */
  relation: "tags" | "collections"
  /** Column on the related entity to match — tags by name, collections by id. */
  column: "name" | "id"
  values: string[]
  /** Exclude matches rather than require them. */
  negate?: boolean
  /** Require every value rather than at least one. Ignored when negating. */
  matchAll?: boolean
  /** Unique parameter name; two filters in one query must not collide. */
  key: string
}

/**
 * Restrict a bookmark query by a tag or collection relation.
 *
 * Always an `IN (subquery)` on its own aliases, never a condition on a join the
 * caller already made. Filtering the caller's `leftJoinAndSelect("b.tags")`
 * would silently truncate each returned bookmark's tag list to whatever matched
 * — which is exactly the bug still open on the `?tag=` parameter.
 */
export function applyRelationFilter<T extends Bookmark>(
  qb: SelectQueryBuilder<T>,
  alias: string,
  filter: RelationFilter
) {
  const values = filter.values.filter(Boolean)
  if (values.length === 0) return qb

  const b = `${filter.key}_b`
  const r = `${filter.key}_r`

  const sub = qb.connection
    .createQueryBuilder()
    .select(`${b}.id`)
    .from(BookmarkEntity, b)
    .innerJoin(`${b}.${filter.relation}`, r)
    .where(`${r}.${filter.column} IN (:...${filter.key})`)

  // "all" is a count over the matched rows, not a different WHERE. Meaningless
  // when negating: "carries none of these" is already per-value.
  if (filter.matchAll && !filter.negate) {
    sub.groupBy(`${b}.id`).having(`COUNT(DISTINCT ${r}.${filter.column}) = :${filter.key}_count`)
    qb.setParameter(`${filter.key}_count`, values.length)
  }

  qb.andWhere(`${alias}.id ${filter.negate ? "NOT IN" : "IN"} (${sub.getQuery()})`, {
    [filter.key]: values,
  })

  return qb
}
