import { EntitySchema } from "typeorm"

/**
 * One account blocking another (lib/blocks.ts): no friend request, plume
 * share or notification between them any more, and neither sees the other's
 * profile or lists. The blocked account is not told.
 */
export interface Block {
  id: string
  blockerId: string
  blockedId: string
  createdAt: Date
}

export const BlockEntity = new EntitySchema<Block>({
  name: "Block",
  tableName: "blocks",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    blockerId: { type: "uuid" },
    blockedId: { type: "uuid" },
    createdAt: { type: "timestamp", createDate: true },
  },
})

/** What can be reported: a plume a friend shared, a profile, a list. `account` is for appeals of a suspension or a ban. */
export type ReportTargetType = "share" | "profile" | "list" | "account"

/** The reasons offered to a reporter (labels in lib/moderation-labels.ts). */
export const REPORT_REASONS = ["illegal", "hate", "sexual", "spam", "rights", "other"] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

/**
 * A report, or an author's appeal of a decision (`kind`). One row per
 * reporter and target: reporting the same thing again updates it.
 */
export interface Report {
  id: string
  reporterId: string
  targetType: ReportTargetType
  targetId: string
  /** The author of the reported content. */
  targetUserId?: string | null
  kind: "report" | "appeal"
  /** A ReportReason, or « appeal ». */
  reason: string
  details?: string | null
  status: "open" | "closed"
  /** The decision an appeal contests. */
  appealOfId?: string | null
  /** The decision that closed it. */
  decisionId?: string | null
  createdAt: Date
  updatedAt: Date
  closedAt?: Date | null
}

export const ReportEntity = new EntitySchema<Report>({
  name: "Report",
  tableName: "reports",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    reporterId: { type: "uuid" },
    targetType: { type: "varchar", length: 10 },
    targetId: { type: "uuid" },
    targetUserId: { type: "uuid", nullable: true },
    kind: { type: "varchar", length: 8, default: "report" },
    reason: { type: "varchar", length: 20 },
    details: { type: "varchar", length: 1000, nullable: true },
    status: { type: "varchar", length: 8, default: "open" },
    appealOfId: { type: "uuid", nullable: true },
    decisionId: { type: "uuid", nullable: true },
    createdAt: { type: "timestamp", createDate: true },
    updatedAt: { type: "timestamp", default: () => "now()" },
    closedAt: { type: "timestamp", nullable: true },
  },
})

/**
 * What a moderator may decide. `hide`/`restore`: the content; `warn`: the
 * author; `suspend`/`ban`/`reinstate`: the author's account; `dismiss`: no
 * action (classé sans suite).
 */
export const MODERATION_ACTIONS = ["hide", "restore", "warn", "suspend", "ban", "reinstate", "dismiss"] as const
export type ModerationActionKind = (typeof MODERATION_ACTIONS)[number]

/**
 * The journal: one row per decision, with its written reasons (the statement
 * of reasons the Digital Services Act requires), sent to the author.
 */
export interface ModerationAction {
  id: string
  moderatorId?: string | null
  /** What the case was about. */
  targetType: ReportTargetType
  targetId: string
  /** The author: the account the decision concerns. */
  targetUserId?: string | null
  action: ModerationActionKind
  reason: string
  /** End of a suspension. */
  until?: Date | null
  /** How many open reports it closed. */
  reportCount: number
  appealedAt?: Date | null
  appealMessage?: string | null
  createdAt: Date
}

export const ModerationActionEntity = new EntitySchema<ModerationAction>({
  name: "ModerationAction",
  tableName: "moderation_actions",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    moderatorId: { type: "uuid", nullable: true },
    targetType: { type: "varchar", length: 10 },
    targetId: { type: "uuid" },
    targetUserId: { type: "uuid", nullable: true },
    action: { type: "varchar", length: 12 },
    reason: { type: "varchar", length: 2000 },
    until: { type: "timestamp", nullable: true },
    reportCount: { type: "int", default: 0 },
    appealedAt: { type: "timestamp", nullable: true },
    appealMessage: { type: "varchar", length: 1000, nullable: true },
    createdAt: { type: "timestamp", createDate: true },
  },
})
