import { EntitySchema } from "typeorm"
import type { Bookmark } from "./bookmark.entity"

/**
 * A full-page capture of a bookmarked URL at a point in time.
 *
 * The archive is close to free because storage keys are content-addressed: an
 * unchanged page re-renders to the same bytes, so the same object is reused and
 * only genuine change costs space.
 *
 * `distanceFromPrevious` is the dHash Hamming distance to the snapshot before it,
 * which is what makes drift detectable — Wayback archives the web impersonally,
 * nothing tells you *your* saved recipe changed.
 */
export interface Snapshot {
  id: string
  bookmarkId: string
  bookmark?: Bookmark
  /** Public URL of the stored capture. */
  imageUrl: string
  /** dHash of the capture, or null if it had no usable structure. */
  phash?: string | null
  /** Hamming distance to the previous snapshot; null for the first one. */
  distanceFromPrevious?: number | null
  /** True when the distance crossed the drift threshold. */
  changed: boolean
  /** Page height in CSS pixels, for rendering the timeline thumbnail sensibly. */
  height?: number | null
  capturedAt: Date
}

export const SnapshotEntity = new EntitySchema<Snapshot>({
  name: "Snapshot",
  tableName: "snapshots",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    bookmarkId: { type: "uuid" },
    imageUrl: { type: "text" },
    phash: { type: "varchar", length: 16, nullable: true },
    distanceFromPrevious: { type: "int", nullable: true },
    changed: { type: "boolean", default: false },
    height: { type: "int", nullable: true },
    capturedAt: { type: "timestamp", createDate: true },
  },
  indices: [
    { name: "idx_snapshots_bookmark_captured", columns: ["bookmarkId", "capturedAt"] },
  ],
  relations: {
    bookmark: {
      type: "many-to-one",
      target: "Bookmark",
      joinColumn: { name: "bookmarkId" },
      onDelete: "CASCADE",
      nullable: false,
    },
  },
})
