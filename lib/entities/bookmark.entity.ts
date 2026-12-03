import { EntitySchema } from "typeorm"
import type { Tag } from "./tag.entity"
import type { Collection } from "./collection.entity"

export interface Bookmark {
  /** Owner account (see user.entity.ts). */
  userId?: string | null
  id: string
  url?: string | null
  title: string
  description?: string | null
  /**
   * Your own long-form annotation, in markdown.
   *
   * Deliberately separate from `description`, which holds the page's og:description
   * and is refilled by a refetch. Notes are yours and must never be clobbered by
   * re-reading the source page.
   */
  notes?: string | null
  image?: string | null
  /** For a video: its /media/... path. `image` then holds the poster frame. */
  video?: string | null
  /**
   * Where a photo or video was taken, when its owner chose to keep it (the
   * phone app's « Lieu des photos »). Private: the stored image itself carries
   * no position, its EXIF is stripped on upload.
   */
  latitude?: number | null
  longitude?: number | null
  /** « Montpellier, Écusson », named by the phone. */
  place?: string | null
  type: string
  favicon?: string | null
  /** Chosen by its owner: an emoji, "lucide:…", "iconoir:…" or "openmoji:…" (see lib/icons). */
  icon?: string | null

  // --- visual fingerprint (see lib/image-analysis.ts) ---
  /** Dominant colour of `image`, as `#rrggbb`. */
  dominantColor?: string | null
  /** Hue of the dominant colour, 0–360. Indexed: the spectrum filter queries it. */
  colorHue?: number | null
  colorSat?: number | null
  colorLight?: number | null
  /** Every colour covering a real part of the image (see ImageAnalysis.colorHues). */
  colorHues?: number[] | null
  /** 64-bit dHash as 16 hex chars, for "visually similar" lookups. */
  phash?: string | null
  /**
   * Intrinsic size of `image`, in pixels, as displayed (EXIF rotation
   * applied). Lets a card reserve its box before the picture arrives. Null:
   * not measured yet; 0×0: the image could not be read.
   */
  imageWidth?: number | null
  imageHeight?: number | null
  /** Failed colour analyses of the current image, and when the last one ran (see api/bookmarks/colors). */
  colorAttempts?: number | null
  colorAttemptedAt?: Date | null

  /**
   * Marked sensitive by its owner, on its own: the gate (lib/nsfw.ts) treats it
   * exactly like a plume with an NSFW tag or in an NSFW collection.
   */
  nsfw: boolean

  // --- provenance (see lib/provenance.ts) ---
  /** The bookmark that was open when this one was saved, if any. */
  sourceBookmarkId?: string | null

  // --- decay / attention tracking ---
  openCount: number
  lastOpenedAt?: Date | null
  /** Set when the user snoozes this bookmark out of the review queue. */
  reviewSnoozedUntil?: Date | null

  createdAt: Date
  updatedAt: Date
  tags: Tag[]
  collections: Collection[]
}

export const BookmarkEntity = new EntitySchema<Bookmark>({
  name: "Bookmark",
  tableName: "bookmarks",
  columns: {
    userId: { type: "uuid", nullable: true },
    id: { type: "uuid", primary: true, generated: "uuid" },
    url: { type: "text", nullable: true },
    title: { type: "text" },
    description: { type: "text", nullable: true },
    notes: { type: "text", nullable: true },
    image: { type: "text", nullable: true },
    video: { type: "text", nullable: true },
    latitude: { type: "double precision", nullable: true },
    longitude: { type: "double precision", nullable: true },
    place: { type: "varchar", length: 160, nullable: true },
    type: { type: "varchar", length: 20, default: "link" },
    favicon: { type: "text", nullable: true },
    icon: { type: "varchar", length: 80, nullable: true },

    dominantColor: { type: "varchar", length: 7, nullable: true },
    colorHue: { type: "real", nullable: true },
    colorSat: { type: "real", nullable: true },
    colorLight: { type: "real", nullable: true },
    colorHues: { type: "real", array: true, nullable: true },
    phash: { type: "varchar", length: 16, nullable: true },
    imageWidth: { type: "int", nullable: true },
    imageHeight: { type: "int", nullable: true },
    colorAttempts: { type: "int", nullable: true },
    colorAttemptedAt: { type: "timestamp", nullable: true },

    nsfw: { type: "boolean", default: false },

    sourceBookmarkId: { type: "uuid", nullable: true },

    openCount: { type: "int", default: 0 },
    lastOpenedAt: { type: "timestamp", nullable: true },
    reviewSnoozedUntil: { type: "timestamp", nullable: true },

    createdAt: { type: "timestamp", createDate: true },
    updatedAt: { type: "timestamp", updateDate: true },
  },
  indices: [
    { name: "idx_bookmarks_color_hue", columns: ["colorHue"] },
    { name: "idx_bookmarks_source", columns: ["sourceBookmarkId"] },
    { name: "idx_bookmarks_created_at", columns: ["createdAt"] },
  ],
  relations: {
    tags: {
      type: "many-to-many",
      target: "Tag",
      joinTable: { name: "bookmark_tags" },
      eager: false,
    },
    collections: {
      type: "many-to-many",
      target: "Collection",
      joinTable: { name: "bookmark_collections" },
      eager: false,
    },
  },
})
