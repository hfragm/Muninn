import { NextResponse } from "next/server"
import type Stripe from "stripe"
import { getDB } from "@/lib/db"
import { StripeEventEntity } from "@/lib/entities/stripe-event.entity"
import { notify } from "@/lib/notifications"
import { billingEnabled } from "@/lib/plan"
import { eventCustomer, stripe, syncCustomer } from "@/lib/stripe"

/**
 * Stripe's webhook (no session: left open in proxy.ts). Configure it in the
 * Stripe dashboard at https://<host>/api/stripe/webhook with the events in
 * HANDLED, and put its signing secret in STRIPE_WEBHOOK_SECRET.
 *
 * - The signature is checked on the raw body, bytes as received: anything
 *   unsigned, signed with another secret or older than five minutes is 400.
 * - The event only says which customer to look at: their subscriptions are
 *   then read from Stripe's API (lib/stripe.ts, syncCustomer). Events arriving
 *   out of order, or a forged-but-signed body, cannot leave a wrong state.
 * - Idempotent: an event id already handled is answered 200 and nothing is
 *   done; it is recorded only once handled, so a failure (500) is retried by
 *   Stripe. Handling twice would be harmless anyway: the same Stripe state
 *   writes the same row.
 */
const HANDLED = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
  "customer.deleted",
])

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim()
  if (!billingEnabled() || !secret) return NextResponse.json({ error: "Webhook not configured" }, { status: 404 })

  const raw = Buffer.from(await request.arrayBuffer())
  const signature = request.headers.get("stripe-signature")
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 })
  let event: Stripe.Event
  try {
    event = await stripe().webhooks.constructEventAsync(raw, signature, secret)
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 })
  }

  const db = await getDB()
  const seen = db.getRepository(StripeEventEntity)
  if (await seen.existsBy({ id: event.id })) return NextResponse.json({ received: true, duplicate: true })

  if (HANDLED.has(event.type)) {
    try {
      await handle(event)
    } catch (err) {
      console.error("[stripe/webhook]", event.type, event.id, err instanceof Error ? err.message : err)
      return NextResponse.json({ error: "Handling failed" }, { status: 500 })
    }
  }
  await seen.createQueryBuilder().insert().values({ id: event.id, type: event.type }).orIgnore().execute()
  return NextResponse.json({ received: true })
}

async function handle(event: Stripe.Event) {
  const customer = eventCustomer(event)
  if (!customer) return

  if (event.type === "customer.deleted") {
    const db = await getDB()
    await db.query(
      `UPDATE "users" SET "stripeCustomerId" = NULL, "stripeSubscriptionId" = NULL, "subscriptionStatus" = NULL,
       "subscriptionInterval" = NULL, "subscriptionPeriodEnd" = NULL, "subscriptionCancelAt" = NULL, "plan" = 'free',
       "subscriptionSyncedAt" = now() WHERE "stripeCustomerId" = $1`,
      [customer]
    )
    return
  }

  // The Checkout session names the account it was opened for.
  const userId = event.type.startsWith("checkout.session.") ? (event.data.object as Stripe.Checkout.Session).client_reference_id : null
  const user = await syncCustomer(customer, userId)
  // Not ours (another product on the same Stripe account), or an account deleted since: ignored.
  if (!user) console.warn(`[stripe/webhook] ${event.type} ${event.id}: no account for this customer, ignored`)
  if (user && event.type === "invoice.payment_failed") await notify(user.id, "billing_payment_failed")
}
