import { EntitySchema } from "typeorm"

/**
 * A named viewing context — work, evening, research.
 *
 * The NSFW switch was the first version of this idea: one hardcoded boolean and
 * one hardcoded tag set. A lens generalises it. Selecting one rewrites what the
 * whole app shows, and NSFW keeps working underneath as a separate always-on
 * safety gate rather than being folded in (you don't want "switch to Work" to be
 * the only thing standing between you and an awkward screen-share).
 *
 * Tag lists are stored as jsonb arrays of tag *names*, not ids: tags are unique
 * by name, names are what the user reasons about, and a lens referencing a tag
 * that was deleted should degrade quietly rather than break.
 */
export interface Lens {
  /** Owner account (see user.entity.ts). */
  userId?: string | null
  id: string
  name: string
  icon?: string | null

  /** Only show bookmarks carrying at least one of these tags. Empty means no restriction. */
  includeTags: string[]
  /** Hide bookmarks carrying any of these tags. */
  excludeTags: string[]
  /** Only show bookmarks in at least one of these collections. Empty means no restriction. */
  includeCollections: string[]
  /** Hide bookmarks in any of these collections. */
  excludeCollections: string[]

  /**
   * Optional daily window, as hours 0–23 in the server's local time.
   *
   * `startHour` may be greater than `endHour` to express a window that crosses
   * midnight (22 → 6). Both null means the lens is only ever active when picked
   * by hand.
   */
  startHour?: number | null
  endHour?: number | null
  /** Weekdays the window applies to, 0 = Sunday. Empty means every day. */
  days: number[]

  /**
   * What this lens does to the NSFW gate while active:
   *   "hide" — force it off, whatever the stored setting says
   *   "show" — force it on
   *   null   — leave the stored setting alone
   *
   * This is what makes "hide NSFW during work hours" enforceable rather than a
   * suggestion, so it is applied server-side and the toggle reports as locked.
   */
  nsfwOverride?: string | null

  /** Default ordering when this lens is active: "createdAt" or "title". */
  sort: string
  /** Forced theme, or null to follow the global preference. */
  theme?: string | null
  /** Display order in the switcher, and the tiebreak when two windows overlap. */
  position: number
  createdAt: Date
  updatedAt: Date
}

export const LensEntity = new EntitySchema<Lens>({
  name: "Lens",
  tableName: "lenses",
  columns: {
    userId: { type: "uuid", nullable: true },
    id: { type: "uuid", primary: true, generated: "uuid" },
    name: { type: "varchar", length: 60, unique: true },
    icon: { type: "varchar", length: 80, nullable: true },
    // jsonb defaults are written '[]', not '[]'::jsonb: TypeORM drops the cast
    // when it reads the column back, and the cast form made every
    // migration:generate propose re-setting these defaults. Same value to Postgres.
    includeTags: { type: "jsonb", default: () => "'[]'" },
    excludeTags: { type: "jsonb", default: () => "'[]'" },
    includeCollections: { type: "jsonb", default: () => "'[]'" },
    excludeCollections: { type: "jsonb", default: () => "'[]'" },
    startHour: { type: "int", nullable: true },
    endHour: { type: "int", nullable: true },
    days: { type: "jsonb", default: () => "'[]'" },
    nsfwOverride: { type: "varchar", length: 8, nullable: true },
    sort: { type: "varchar", length: 20, default: "createdAt" },
    theme: { type: "varchar", length: 10, nullable: true },
    position: { type: "int", default: 0 },
    createdAt: { type: "timestamp", createDate: true },
    updatedAt: { type: "timestamp", updateDate: true },
  },
})
