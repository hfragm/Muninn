import { EntitySchema } from "typeorm"
import type { Bookmark } from "./bookmark.entity"

export interface Collection {
  /** Owner account (see user.entity.ts). */
  userId?: string | null
  id: string
  name: string
  icon?: string | null
  /** When true, every bookmark in this collection is hidden while the NSFW filter is on. */
  nsfw: boolean
  /** Who sees it: only me, friends, or every account (the public feed reads it). */
  visibility: "private" | "friends" | "public"
  /** Place in the owner's folder grid. */
  position: number
  bookmarks: Bookmark[]
  createdAt: Date
  updatedAt: Date
}

export const CollectionEntity = new EntitySchema<Collection>({
  name: "Collection",
  tableName: "collections",
  columns: {
    userId: { type: "uuid", nullable: true },
    id: { type: "uuid", primary: true, generated: "uuid" },
    name: { type: "varchar", length: 100 },
    icon: { type: "varchar", length: 80, nullable: true },
    nsfw: { type: "boolean", default: false },
    visibility: { type: "varchar", length: 10, default: "private" },
    position: { type: "int", default: 0 },
    createdAt: { type: "timestamp", createDate: true },
    updatedAt: { type: "timestamp", updateDate: true },
  },
  relations: {
    bookmarks: {
      type: "many-to-many",
      target: "Bookmark",
      inverseSide: "collections",
      eager: false,
    },
  },
})
