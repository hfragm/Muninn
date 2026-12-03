import { EntitySchema } from "typeorm"

/**
 * Something that happened to an account: a friend request, a list shared with
 * it, a plume a friend sent… One row per recipient (`userId`).
 *
 * A row holds references, never text: what a notification says is written
 * when it is read (lib/notifications.ts), from the rows it points at and the
 * reader's NSFW view at that moment. A title stored here would outlive a
 * plume being marked sensitive, a list being renamed or a friendship ending.
 */
export type NotificationType =
  | "share"
  | "share_reaction"
  | "friend_request"
  | "friend_accepted"
  | "list_shared"
  | "list_activity"
  /** Billing has started: this account keeps everything until its graceUntil. */
  | "billing_grace"
  /** Stripe could not take a subscription payment. */
  | "billing_payment_failed"
  /** To administrators: a report or an appeal is waiting in the moderation queue (reportId). */
  | "moderation_report"
  /** To the author: a moderator decided about their content or account (moderationId). */
  | "moderation_decision"
  /** To a reporter: their report was examined (moderationId), without details about the other account. */
  | "moderation_outcome"
  /** To the account itself: its password was changed (never says from where, nor anything else). */
  | "password_changed"
  /** To the account itself: an administrator gave it a temporary password. */
  | "password_reset"

export interface Notification {
  id: string
  userId: string
  type: NotificationType
  /** Who did it. */
  actorId?: string | null
  /** The plume share it is about (bookmark_shares). */
  shareId?: string | null
  listId?: string | null
  friendshipId?: string | null
  /** The report or appeal it is about (reports). */
  reportId?: string | null
  /** The moderation decision it is about (moderation_actions). */
  moderationId?: string | null
  /** list_activity: how many plumes were added and entries checked, `{ added, checked }`. */
  data?: Record<string, number> | null
  readAt?: Date | null
  createdAt: Date
  /** Bumped when a grouped notification takes in one more event: the list is ordered on it. */
  updatedAt: Date
}

export const NotificationEntity = new EntitySchema<Notification>({
  name: "Notification",
  tableName: "notifications",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    userId: { type: "uuid" },
    type: { type: "varchar", length: 30 },
    actorId: { type: "uuid", nullable: true },
    shareId: { type: "uuid", nullable: true },
    listId: { type: "uuid", nullable: true },
    friendshipId: { type: "uuid", nullable: true },
    reportId: { type: "uuid", nullable: true },
    moderationId: { type: "uuid", nullable: true },
    data: { type: "jsonb", nullable: true },
    readAt: { type: "timestamp", nullable: true },
    createdAt: { type: "timestamp", createDate: true },
    // Not an updateDate: marking one read must not move it to the top.
    updatedAt: { type: "timestamp", default: () => "now()" },
  },
})
