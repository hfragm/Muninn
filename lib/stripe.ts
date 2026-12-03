import Stripe from "stripe"
import { getDB } from "./db"
import { UserEntity, type User } from "./entities/user.entity"
import { isSubscribed } from "./plan"

/**
 * Stripe, for the hosted service's subscription (Muninn Cloud). Used only
 * when STRIPE_SECRET_KEY is set (lib/plan.ts, billingEnabled).
 *
 * Products and prices are not configured here: `npm run stripe:setup`
 * creates them once in the Stripe account, and they are found again by their
 * lookup keys, never by an id written in the code or the environment.
 *
 * What the app knows of a subscription is always read back from Stripe's API
 * (`syncCustomer`), whatever told it to look: a webhook, the return from
 * Checkout, or a period that should have renewed. A webhook body is a reason
 * to look, never the state itself.
 */

export const LOOKUP_KEYS = { month: "muninn_cloud_monthly", year: "muninn_cloud_yearly" } as const
export type Interval = keyof typeof LOOKUP_KEYS
export const isInterval = (v: unknown): v is Interval => v === "month" || v === "year"

let client: Stripe | null = null

/**
 * The API version this code was written and tested against, pinned so that
 * Stripe's behaviour (where a subscription's period end lives, what a
 * cancellation sets) cannot change under it. Move it on purpose, with the SDK.
 */
const API_VERSION = "2026-11-18.endive"

/**
 * The official SDK with its defaults: HTTPS to api.stripe.com, certificates
 * verified, no custom host, agent or proxy.
 */
export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim()
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set")
  client ??= new Stripe(key, { apiVersion: API_VERSION, maxNetworkRetries: 2, appInfo: { name: "Muninn" } })
  return client
}

/** A value kept for a while, then read again. A failure is not kept. */
function memo<T>(ttlMs: number, load: () => Promise<T>): () => Promise<T> {
  let hit: { at: number; value: Promise<T> } | null = null
  return () => {
    if (hit && Date.now() - hit.at < ttlMs) return hit.value
    const value = load()
    hit = { at: Date.now(), value }
    value.catch(() => (hit = null))
    return value
  }
}

/** The two Muninn Cloud prices, by lookup key. Throws when `npm run stripe:setup` has not run. */
export const cloudPrices = memo(10 * 60_000, async (): Promise<Record<Interval, Stripe.Price>> => {
  const list = await stripe().prices.list({ lookup_keys: Object.values(LOOKUP_KEYS), active: true, limit: 10 })
  const find = (key: string) => list.data.find((p) => p.lookup_key === key)
  const month = find(LOOKUP_KEYS.month)
  const year = find(LOOKUP_KEYS.year)
  if (!month || !year) throw new Error("Muninn Cloud prices not found in Stripe: run `npm run stripe:setup`")
  return { month, year }
})

/**
 * Whether Checkout computes VAT itself. Only when Stripe Tax is set up on
 * the account (origin address, registrations): asked of Stripe, never
 * assumed, because a Checkout session asking for automatic tax on an account
 * without it is refused and nobody could subscribe. STRIPE_AUTOMATIC_TAX=off
 * turns it off whatever Stripe says. The prices are tax-inclusive either way.
 */
export const automaticTax = memo(60 * 60_000, async (): Promise<boolean> => {
  if (/^(0|false|off|no|non)$/i.test(process.env.STRIPE_AUTOMATIC_TAX?.trim() ?? "")) return false
  try {
    return (await stripe().tax.settings.retrieve()).status === "active"
  } catch {
    return false
  }
})

/** The customer portal configuration made by `npm run stripe:setup` (metadata muninn=cloud), if any. */
export const portalConfiguration = memo(60 * 60_000, async (): Promise<string | undefined> => {
  const list = await stripe().billingPortal.configurations.list({ active: true, limit: 100 })
  return list.data.find((c) => c.metadata?.muninn === "cloud")?.id
})

/** The account's Stripe customer, created the first time it is needed. */
export async function customerFor(user: User): Promise<string> {
  if (user.stripeCustomerId) return user.stripeCustomerId
  const customer = await stripe().customers.create(
    { email: user.email, name: user.displayName || user.username, metadata: { userId: user.id } },
    // Two clicks on « S'abonner » make one customer, not two.
    { idempotencyKey: `muninn-customer-${user.id}` }
  )
  const db = await getDB()
  await db
    .createQueryBuilder()
    .update(UserEntity)
    .set({ stripeCustomerId: customer.id })
    .where(`id = :id AND "stripeCustomerId" IS NULL`, { id: user.id })
    .execute()
  const row = await db.getRepository(UserEntity).findOne({ where: { id: user.id }, select: { id: true, stripeCustomerId: true } })
  return row?.stripeCustomerId ?? customer.id
}

/** Muninn's subscriptions only: the Stripe account may sell other things. */
const isCloud = (s: Stripe.Subscription) =>
  s.items.data.some((i) => (Object.values(LOOKUP_KEYS) as string[]).includes(i.price.lookup_key ?? ""))

/** Most relevant first: a live one, then the most recent. */
function pick(subs: Stripe.Subscription[]): Stripe.Subscription | null {
  const live = (s: Stripe.Subscription) => (isSubscribed({ subscriptionStatus: s.status }) ? 1 : 0)
  return [...subs].sort((a, b) => live(b) - live(a) || b.created - a.created)[0] ?? null
}

const date = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000) : null)

/**
 * Read the customer's subscriptions from Stripe and write what they say on
 * the account. `userId` links a customer not yet linked (the Checkout
 * session's client_reference_id). Returns the account updated, or null when
 * no account matches. Idempotent: the same Stripe state writes the same row.
 */
export async function syncCustomer(customerId: string, userId?: string | null): Promise<User | null> {
  const db = await getDB()
  const repo = db.getRepository(UserEntity)
  let user = await repo.findOne({ where: { stripeCustomerId: customerId } })
  if (!user && userId && /^[0-9a-f-]{36}$/i.test(userId)) {
    // Linked only to an account that has no customer yet, and only when the
    // customer itself was made for that account (customerFor writes its id
    // in the customer's metadata). Never by e-mail.
    const candidate = await repo.findOne({ where: { id: userId } })
    if (candidate && !candidate.stripeCustomerId) {
      const customer = await stripe().customers.retrieve(customerId)
      if (!customer.deleted && customer.metadata?.userId === candidate.id) {
        candidate.stripeCustomerId = customerId
        user = candidate
      }
    }
  }
  if (!user) return null

  const subs = await stripe().subscriptions.list({ customer: customerId, status: "all", limit: 20 })
  const sub = pick(subs.data.filter(isCloud))
  const item = sub?.items.data[0]
  const periodEnd = date(item?.current_period_end)

  user.stripeSubscriptionId = sub?.id ?? null
  user.subscriptionStatus = sub?.status ?? null
  user.subscriptionInterval = item?.price.recurring?.interval ?? null
  user.subscriptionPeriodEnd = periodEnd
  user.subscriptionCancelAt = sub ? date(sub.cancel_at) ?? (sub.cancel_at_period_end ? periodEnd : null) : null
  user.subscriptionSyncedAt = new Date()
  user.plan = isSubscribed(user) ? "cloud" : "free"
  await repo.save(user)
  return user
}

/** The customer of an event's object (checkout session, subscription, invoice, customer). */
export function eventCustomer(event: Stripe.Event): string | null {
  const object = event.data.object as { object?: string; id?: string; customer?: string | { id: string } | null }
  if (object.object === "customer") return object.id ?? null
  const c = object.customer
  return typeof c === "string" ? c : c?.id ?? null
}

/**
 * Cancel a subscription now, without proration or refund: a ban (lib/moderation.ts)
 * ends the service for cause. The webhook that follows updates the account.
 */
export async function cancelSubscription(subscriptionId: string): Promise<void> {
  await stripe().subscriptions.cancel(subscriptionId)
}
