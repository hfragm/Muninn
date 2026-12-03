import { EntitySchema } from "typeorm"
import type { Bookmark } from "./bookmark.entity"

/**
 * A checklist: "À acheter", "À cuisiner", "À visiter", "À essayer", or any the
 * owner makes. Unlike a collection, each entry has a done state with a date —
 * bought, cooked, visited — so a list is something you work through.
 */
export interface List {
  /** Owner account (see user.entity.ts). */
  userId?: string | null
  id: string
  name: string
  icon?: string | null
  /** Chosen background tone of the icon (bleu, orange, …); null = from the icon or the name. */
  color?: string | null
  /** What "done" is called in this list: "Acheté", "Cuisiné"… */
  doneLabel: string
  position: number
  /** Who else sees it on the owner's profile, read only. */
  visibility: "private" | "friends" | "public"
  /** The moderation decision that hid it from everyone but its owner; null when visible. */
  moderationId?: string | null
  items: ListItem[]
  createdAt: Date
  updatedAt: Date
}

export interface ListItem {
  id: string
  listId: string
  bookmarkId: string
  list: List
  bookmark: Bookmark
  done: boolean
  doneAt?: Date | null
  /** Who added it: a shared list has several hands. */
  addedById?: string | null
  createdAt: Date
}

export const ListEntity = new EntitySchema<List>({
  name: "List",
  tableName: "lists",
  columns: {
    userId: { type: "uuid", nullable: true },
    id: { type: "uuid", primary: true, generated: "uuid" },
    name: { type: "varchar", length: 60 },
    icon: { type: "varchar", length: 80, nullable: true },
    color: { type: "varchar", length: 16, nullable: true },
    doneLabel: { type: "varchar", length: 30, default: "Fait" },
    position: { type: "int", default: 0 },
    visibility: { type: "varchar", length: 10, default: "private" },
    moderationId: { type: "uuid", nullable: true },
    createdAt: { type: "timestamp", createDate: true },
    updatedAt: { type: "timestamp", updateDate: true },
  },
  relations: {
    items: { type: "one-to-many", target: "ListItem", inverseSide: "list" },
  },
})

export const ListItemEntity = new EntitySchema<ListItem>({
  name: "ListItem",
  tableName: "list_items",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    listId: { type: "uuid" },
    bookmarkId: { type: "uuid" },
    done: { type: "boolean", default: false },
    doneAt: { type: "timestamp", nullable: true },
    addedById: { type: "uuid", nullable: true },
    createdAt: { type: "timestamp", createDate: true },
  },
  // A bookmark is in a list once.
  uniques: [{ name: "uq_list_items_list_bookmark", columns: ["listId", "bookmarkId"] }],
  indices: [{ name: "idx_list_items_bookmark", columns: ["bookmarkId"] }],
  relations: {
    // Deleting a list or a bookmark removes its entries, never the other side.
    list: { type: "many-to-one", target: "List", joinColumn: { name: "listId" }, onDelete: "CASCADE", inverseSide: "items" },
    bookmark: { type: "many-to-one", target: "Bookmark", joinColumn: { name: "bookmarkId" }, onDelete: "CASCADE" },
  },
})
