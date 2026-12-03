import { EntitySchema } from "typeorm"

/**
 * An account. On a single-user server there is one, created from
 * MUNINN_EMAIL / MUNINN_PASSWORD; on a multi-user server (MUNINN_MODE=multi)
 * people sign up themselves. Every plume, collection, tag, list, lens and
 * wall programme belongs to one user (their userId column).
 */
export interface User {
  id: string
  email: string
  /** The public handle, unique, lower case: what friends will look up. */
  username: string
  passwordHash: string
  role: "admin" | "user"
  /**
   * « free » or « cloud »: a summary of the subscription below, kept in step
   * with Stripe by lib/stripe.ts. What decides is lib/plan.ts, never this.
   */
  plan: string
  /** The Stripe customer, created at the first checkout (hosted service only). */
  stripeCustomerId?: string | null
  stripeSubscriptionId?: string | null
  /** Stripe's own word: active, trialing, past_due, canceled, unpaid… */
  subscriptionStatus?: string | null
  /** « month » or « year ». */
  subscriptionInterval?: string | null
  /** End of the period already paid for. */
  subscriptionPeriodEnd?: Date | null
  /** Cancelled by the person: it stops at the end of the period, not before. */
  subscriptionCancelAt?: Date | null
  /** When the subscription fields were last read from Stripe. */
  subscriptionSyncedAt?: Date | null
  /**
   * The period offered to accounts that existed before billing started (the
   * beta): no limit until this date. Set once, by lib/plan.ts.
   */
  graceUntil?: Date | null
  /** When the « 18 ans et plus » warning was accepted. */
  ageConfirmedAt?: Date | null
  /** When the terms were last accepted: at sign-up, then at each new version. */
  termsAcceptedAt?: Date | null
  /** When the 18+ notice was answered (and the NSFW choice made). */
  nsfwPromptedAt?: Date | null
  /** The code guarding « Visible », scrypt-hashed like the password (lib/nsfw-lock.ts). Null: none. */
  nsfwPinHash?: string | null
  /** Wrong codes in a row, and the date before which no code is checked. */
  nsfwPinFailures: number
  nsfwPinLockedUntil?: Date | null
  /** Shown instead of the handle when set. */
  displayName?: string | null
  bio?: string | null
  /** A stored image (/uploads/… or the bucket). */
  avatar?: string | null
  /**
   * Who sees the profile: only its owner, friends (lot 3), or every signed-in
   * account. Never the open web.
   */
  profileVisibility: "private" | "friends" | "public"
  /**
   * The moderation decision that hid the profile's photo, name and bio from
   * everyone else (lib/moderation.ts). Null: shown as its owner chose.
   */
  profileModerationId?: string | null
  /** Suspended by a moderator until this date: no sign-in, public content hidden. */
  suspendedUntil?: Date | null
  /** Banned for good by a moderator. */
  bannedAt?: Date | null
  /** The decision behind the suspension or the ban, read at sign-in. */
  standingActionId?: string | null
  /** Sessions and phone tokens signed in before this are refused (lib/standing.ts). */
  tokensValidAfter?: Date | null
  /** Given a temporary password by an administrator: a new one must be chosen before anything else. */
  mustChangePassword: boolean
  /** The version of the terms accepted (lib/legal.ts TERMS_VERSION), with termsAcceptedAt. */
  termsVersion?: string | null
  createdAt: Date
  updatedAt: Date
}

export const UserEntity = new EntitySchema<User>({
  name: "User",
  tableName: "users",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    email: { type: "varchar", length: 254, unique: true },
    username: { type: "varchar", length: 32, unique: true },
    passwordHash: { type: "varchar", length: 200 },
    role: { type: "varchar", length: 10, default: "user" },
    plan: { type: "varchar", length: 20, default: "free" },
    stripeCustomerId: { type: "varchar", length: 64, nullable: true, unique: true },
    stripeSubscriptionId: { type: "varchar", length: 64, nullable: true },
    subscriptionStatus: { type: "varchar", length: 24, nullable: true },
    subscriptionInterval: { type: "varchar", length: 8, nullable: true },
    subscriptionPeriodEnd: { type: "timestamp", nullable: true },
    subscriptionCancelAt: { type: "timestamp", nullable: true },
    subscriptionSyncedAt: { type: "timestamp", nullable: true },
    graceUntil: { type: "timestamp", nullable: true },
    ageConfirmedAt: { type: "timestamp", nullable: true },
    termsAcceptedAt: { type: "timestamp", nullable: true },
    nsfwPromptedAt: { type: "timestamp", nullable: true },
    // Never selected by default: the hash stays out of every account read.
    nsfwPinHash: { type: "varchar", length: 200, nullable: true, select: false },
    nsfwPinFailures: { type: "int", default: 0 },
    nsfwPinLockedUntil: { type: "timestamp", nullable: true },
    displayName: { type: "varchar", length: 60, nullable: true },
    bio: { type: "varchar", length: 500, nullable: true },
    avatar: { type: "varchar", length: 500, nullable: true },
    profileVisibility: { type: "varchar", length: 10, default: "private" },
    profileModerationId: { type: "uuid", nullable: true },
    suspendedUntil: { type: "timestamp", nullable: true },
    bannedAt: { type: "timestamp", nullable: true },
    standingActionId: { type: "uuid", nullable: true },
    tokensValidAfter: { type: "timestamp", nullable: true },
    mustChangePassword: { type: "boolean", default: false },
    termsVersion: { type: "varchar", length: 32, nullable: true },
    createdAt: { type: "timestamp", createDate: true },
    updatedAt: { type: "timestamp", updateDate: true },
  },
})
