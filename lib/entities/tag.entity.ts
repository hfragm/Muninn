import { EntitySchema } from "typeorm"
import type { Bookmark } from "./bookmark.entity"

export interface Tag {
  /** Owner account (see user.entity.ts). */
  userId?: string | null
  id: string
  name: string
  color: string
  nsfw: boolean
  bookmarks: Bookmark[]
  _count?: { bookmarks: number }
}

export const TagEntity = new EntitySchema<Tag>({
  name: "Tag",
  tableName: "tags",
  columns: {
    userId: { type: "uuid", nullable: true },
    id: { type: "uuid", primary: true, generated: "uuid" },
    name: { type: "varchar", length: 100, unique: true },
    color: { type: "varchar", length: 20, default: "green" },
    nsfw: { type: "boolean", default: false },
  },
  relations: {
    bookmarks: {
      type: "many-to-many",
      target: "Bookmark",
      inverseSide: "tags",
      eager: false,
    },
  },
})
