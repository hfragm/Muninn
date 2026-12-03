import { EntitySchema } from "typeorm"

/**
 * A programme for the ambient wall.
 *
 * Deliberately **not** a lens. A lens describes what *you* are looking at on your
 * own screen; a wall programme describes what a display in a shared room shows
 * to whoever walks past. Tangling the two would mean the toggle on your laptop
 * changes what a projector is putting on the wall, which is exactly the failure
 * this is meant to prevent.
 *
 * The consequence: a programme never consults the app's NSFW switch. It carries
 * its own `nsfwMode`, and that defaults to "hide".
 */
export interface WallProgram {
  /** Owner account (see user.entity.ts). */
  userId?: string | null
  id: string
  name: string
  /** Off without deleting — useful for a seasonal or occasional programme. */
  enabled: boolean

  /** Only show bookmarks in these collections. Empty means the whole library. */
  includeCollections: string[]
  /** Additionally require these tags. Empty means no requirement. */
  includeTags: string[]
  /**
   * How `includeTags` combines once there is more than one:
   *   "any" — carries at least one of them (default)
   *   "all" — carries every one of them
   *
   * Both are wanted in practice: "art or photo" widens a programme, "art and
   * landscape" narrows it, and neither can express the other.
   */
  tagMatch: string
  /** Hide anything carrying one of these tags, on top of the NSFW rule. */
  excludeTags: string[]

  /**
   * "hide"  — exclude everything NSFW-tagged or in an NSFW collection (default)
   * "show"  — allow it
   *
   * Never "follow the app setting": a wall must not change because someone
   * flipped a switch in another room.
   */
  nsfwMode: string

  /** Seconds each image is held. */
  slideSeconds: number
  /** Shuffle, or walk the collection oldest-first. */
  shuffle: boolean

  /**
   * Daily window, hours 0–23 in the server's local time. `startHour` greater
   * than `endHour` crosses midnight (20 → 7). Both null means the programme only
   * runs when nothing else matches, i.e. it acts as the fallback.
   */
  startHour?: number | null
  endHour?: number | null
  /** Weekdays the window applies to, 0 = Sunday. Empty means every day. */
  days: number[]

  /** Lower wins when two windows overlap. */
  position: number

  createdAt: Date
  updatedAt: Date
}

export const WallProgramEntity = new EntitySchema<WallProgram>({
  name: "WallProgram",
  tableName: "wall_programs",
  columns: {
    userId: { type: "uuid", nullable: true },
    id: { type: "uuid", primary: true, generated: "uuid" },
    name: { type: "varchar", length: 60 },
    enabled: { type: "boolean", default: true },

    // jsonb defaults are written '[]', not '[]'::jsonb: TypeORM drops the cast
    // when it reads the column back, and the cast form made every
    // migration:generate propose re-setting these defaults. Same value to Postgres.
    includeCollections: { type: "jsonb", default: () => "'[]'" },
    includeTags: { type: "jsonb", default: () => "'[]'" },
    tagMatch: { type: "varchar", length: 4, default: "any" },
    excludeTags: { type: "jsonb", default: () => "'[]'" },

    nsfwMode: { type: "varchar", length: 8, default: "hide" },

    slideSeconds: { type: "int", default: 20 },
    shuffle: { type: "boolean", default: true },

    startHour: { type: "int", nullable: true },
    endHour: { type: "int", nullable: true },
    days: { type: "jsonb", default: () => "'[]'" },

    position: { type: "int", default: 0 },

    createdAt: { type: "timestamp", createDate: true },
    updatedAt: { type: "timestamp", updateDate: true },
  },
})
