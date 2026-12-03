import { EntitySchema } from "typeorm"

/** A friend request from one account to another; « accepted » makes them friends. */
export interface Friendship {
  id: string
  requesterId: string
  addresseeId: string
  status: "pending" | "accepted"
  createdAt: Date
  respondedAt?: Date | null
}

export const FriendshipEntity = new EntitySchema<Friendship>({
  name: "Friendship",
  tableName: "friendships",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    requesterId: { type: "uuid" },
    addresseeId: { type: "uuid" },
    status: { type: "varchar", length: 10, default: "pending" },
    createdAt: { type: "timestamp", createDate: true },
    respondedAt: { type: "timestamp", nullable: true },
  },
})

/** A list opened to one friend, to read or to edit. */
export interface ListShare {
  id: string
  listId: string
  userId: string
  permission: "read" | "edit"
  createdAt: Date
}

export const ListShareEntity = new EntitySchema<ListShare>({
  name: "ListShare",
  tableName: "list_shares",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    listId: { type: "uuid" },
    userId: { type: "uuid" },
    permission: { type: "varchar", length: 5, default: "read" },
    createdAt: { type: "timestamp", createDate: true },
  },
})

/**
 * A plume sent to a friend, Pinterest style: a live reference to the
 * original, not a copy. The friend sees its public face as it is now (see
 * lib/shares.ts) until they « Garder » it, which makes their own copy
 * (`keptBookmarkId`).
 *
 * `bookmarkId` is set to NULL when the original is deleted: the share stays
 * and reads « Plume indisponible ».
 */
export interface BookmarkShare {
  id: string
  bookmarkId?: string | null
  senderId: string
  recipientId: string
  /** The sender's short word, optional. */
  message?: string | null
  /** The recipient's answer: « heart » or « thanks ». */
  reaction?: "heart" | "thanks" | null
  reactedAt?: Date | null
  /** The recipient's own copy, once kept. */
  keptBookmarkId?: string | null
  /** The moderation decision that hid it from the recipient; null when visible. */
  moderationId?: string | null
  createdAt: Date
}

export const BookmarkShareEntity = new EntitySchema<BookmarkShare>({
  name: "BookmarkShare",
  tableName: "bookmark_shares",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    bookmarkId: { type: "uuid", nullable: true },
    senderId: { type: "uuid" },
    recipientId: { type: "uuid" },
    message: { type: "varchar", length: 280, nullable: true },
    reaction: { type: "varchar", length: 10, nullable: true },
    reactedAt: { type: "timestamp", nullable: true },
    keptBookmarkId: { type: "uuid", nullable: true },
    moderationId: { type: "uuid", nullable: true },
    createdAt: { type: "timestamp", createDate: true },
  },
})
