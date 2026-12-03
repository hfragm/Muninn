import { getDB } from "./db"
import { NotificationEntity } from "./entities/notification.entity"
import { BookmarkEntity } from "./entities/bookmark.entity"
import { UserEntity, type User } from "./entities/user.entity"
import type { SessionUser } from "./session"

/**
 * Plans, and the one place that decides whether an account may add plumes.
 *
 * Two plans on the hosted service (Muninn Cloud): free up to FREE_PLUMES
 * plumes, or a subscription (Stripe) without limit. Past the limit and
 * without a subscription, an account is read-only: everything stays there and
 * can be read, searched, edited, filed, exported and deleted; only creating
 * new plumes is refused (402, see `plumeRefusal`). Nothing is ever deleted.
 *
 * Who is never limited:
 * - anyone, while BETA_MODE is on (`paymentRequired()` is false);
 * - anyone, on a server without STRIPE_SECRET_KEY: a self-hosted server never
 *   asks for payment, billing exists only where its operator configured Stripe;
 * - the server's administrators (role admin);
 * - an account whose subscription is active, trialing or past_due (Stripe is
 *   still retrying the payment, on the schedule set in its dashboard);
 * - an account in its offered period (`graceUntil`): those that existed when
 *   billing started, for GRACE_DAYS days (see `ensureBillingStarted`).
 *
 * Every limit or paywall must go through here. Prices are only ever shown on
 * the website (showcase page, Réglages → Abonnement), never in the phone app.
 */

/** Plumes an account keeps adding for free. */
export const FREE_PLUMES = 100

/** Days of the period offered to accounts that existed when billing started. */
export const GRACE_DAYS = 30

/** Subscription statuses that unlock adding plumes (Stripe's words). */
const ACTIVE_STATUSES = new Set(["active", "trialing", "past_due"])

/** Where the site manages the subscription: what a refusal points to. */
export const MANAGE_PATH = "/settings/subscription"

export function isBeta(): boolean {
  return /^(1|true|yes|oui)$/i.test(process.env.BETA_MODE?.trim() ?? "")
}

/**
 * Whether this server sells anything: true only when STRIPE_SECRET_KEY is
 * set. A self-hosted install has no reason to set it, so it never limits and
 * never mentions payment.
 */
export function billingEnabled(): boolean {
  return !!process.env.STRIPE_SECRET_KEY?.trim()
}

/** Whether using Muninn may require paying: billing configured, and the beta over. */
export function paymentRequired(): boolean {
  if (isBeta()) return false
  return billingEnabled()
}

type SubscriptionFields = Pick<User, "subscriptionStatus">

export function isSubscribed(user: SubscriptionFields): boolean {
  return !!user.subscriptionStatus && ACTIVE_STATUSES.has(user.subscriptionStatus)
}

export interface Quota {
  /** Billing applies on this server now (not beta, Stripe configured). */
  required: boolean
  /** Why the limit does not apply to this account, when it does not. */
  exempt: "beta" | "self-hosted" | "admin" | "subscribed" | "grace" | null
  count: number
  limit: number
  /** Plumes still allowed; null when unlimited. */
  remaining: number | null
  /** The end of the offered period, when the account has one. */
  graceUntil: Date | null
}

const SETTING_KEY = "billingStartedAt"

let started: Promise<void> | null = null

/**
 * The day billing starts (the first time the server runs with billing on and
 * the beta off), every account that already exists gets GRACE_DAYS days
 * without limit, and a notification saying so.
 *
 * Idempotent and safe across processes: the start date is a row of the
 * settings table, inserted ON CONFLICT DO NOTHING in the same transaction
 * that sets `graceUntil` and writes the notifications. Only the transaction
 * that inserted it does the rest; any other (another request, another
 * replica, the next restart) finds the row and changes nothing. Accounts
 * created afterwards have no offered period. Deleting the row would start it
 * again, for accounts that never had one.
 */
export function ensureBillingStarted(): Promise<void> {
  if (!paymentRequired()) return Promise.resolve()
  started ??= startBilling().catch((err) => {
    started = null
    throw err
  })
  return started
}

async function startBilling(): Promise<void> {
  const db = await getDB()
  await db.transaction(async (m) => {
    const now = new Date()
    const inserted: unknown[] = await m.query(
      `INSERT INTO "settings" ("key", "value", "updatedAt") VALUES ($1, to_jsonb($2::text), now())
       ON CONFLICT ("key") DO NOTHING RETURNING "key"`,
      [SETTING_KEY, now.toISOString()]
    )
    if (!inserted.length) return
    const until = new Date(now.getTime() + GRACE_DAYS * 86_400_000)
    // TypeORM answers an UPDATE … RETURNING with [rows, affected].
    const [rows]: [{ id: string }[], number] = await m.query(
      `UPDATE "users" SET "graceUntil" = $1 WHERE "graceUntil" IS NULL AND "createdAt" <= $2 AND "role" <> 'admin' RETURNING "id"`,
      [until, now]
    )
    if (rows.length) {
      await m.getRepository(NotificationEntity).insert(rows.map((r) => ({ userId: r.id, type: "billing_grace" as const, readAt: null })))
    }
    console.log(`[billing] started: ${rows.length} account(s) keep everything until ${until.toISOString()}`)
  })
}

/** How many plumes the account has, and how many more it may add. */
export async function plumeQuota(user: SessionUser): Promise<Quota> {
  const db = await getDB()
  const count = await db.getRepository(BookmarkEntity).countBy({ userId: user.id })
  const base = { count, limit: FREE_PLUMES, graceUntil: null as Date | null }
  if (isBeta()) return { ...base, required: false, exempt: "beta", remaining: null }
  if (!billingEnabled()) return { ...base, required: false, exempt: "self-hosted", remaining: null }

  await ensureBillingStarted()
  const row = await db.getRepository(UserEntity).findOne({
    where: { id: user.id },
    select: { id: true, role: true, subscriptionStatus: true, graceUntil: true },
  })
  const graceUntil = row?.graceUntil ?? null
  const quota = { ...base, graceUntil, required: true }
  if (row?.role === "admin" || user.role === "admin") return { ...quota, exempt: "admin", remaining: null }
  if (row && isSubscribed(row)) return { ...quota, exempt: "subscribed", remaining: null }
  if (graceUntil && graceUntil.getTime() > Date.now()) return { ...quota, exempt: "grace", remaining: null }
  return { ...quota, exempt: null, remaining: Math.max(0, FREE_PLUMES - count) }
}

export interface Refusal {
  status: 402
  body: { error: string; code: "plume_limit"; limit: number; count: number; remaining: number; manageUrl: string }
}

/**
 * Null when the account may create `adding` more plumes, else the 402 to
 * answer. Called by every route that creates a plume (POST /api/bookmarks,
 * /api/capture, keeping a shared plume) and by the uploads that only serve a
 * new one (a video file, a page's video), before anything is stored.
 *
 * The bookmark file import (lib/bookmark-import.ts) is the one partial
 * case: it reads `plumeQuota().remaining`, adds the first plumes of the
 * file that fit, and answers this refusal when none does.
 *
 * The message names no price: the phone app shows it as is.
 */
export async function plumeRefusal(user: SessionUser, adding = 1): Promise<Refusal | null> {
  const quota = await plumeQuota(user)
  if (quota.remaining === null || quota.remaining >= adding) return null
  const error =
    quota.remaining > 0
      ? `Il te reste ${quota.remaining} plume${quota.remaining > 1 ? "s" : ""} dans la formule gratuite (${FREE_PLUMES} au total), et cet ajout en crée ${adding}. Choisis moins d'images, ou gère ton abonnement sur le site.`
      : `Tu as atteint les ${FREE_PLUMES} plumes de la formule gratuite. Tout reste consultable, modifiable et exportable ; pour ajouter de nouvelles plumes, gère ton abonnement sur le site.`
  return {
    status: 402,
    body: { error, code: "plume_limit", limit: FREE_PLUMES, count: quota.count, remaining: quota.remaining, manageUrl: MANAGE_PATH },
  }
}
