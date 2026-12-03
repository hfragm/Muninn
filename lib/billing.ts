import { NextResponse } from "next/server"
import { getDB } from "./db"
import { UserEntity, type User } from "./entities/user.entity"
import { billingEnabled, isBeta, isSubscribed, plumeQuota, type Quota } from "./plan"
import type { SessionUser } from "./session"
import { cloudPrices, syncCustomer } from "./stripe"
import { isSameOrigin, requestHost } from "./capture"

/**
 * What Réglages → Abonnement shows, and what the routes under
 * /api/billing share. The rules themselves live in lib/plan.ts.
 */

export interface BillingView extends Quota {
  /** Stripe is configured on this server. False on a self-hosted install. */
  enabled: boolean
  beta: boolean
  admin: boolean
  subscription: {
    status: string
    active: boolean
    interval: string | null
    periodEnd: Date | null
    cancelAt: Date | null
  } | null
  /** Has a Stripe customer, so the portal can open (invoices, card…). */
  hasCustomer: boolean
  /** The Stripe key is a test key: nothing real is charged. */
  testMode: boolean
  /** In cents, tax included. Shown on the website only. */
  prices: { month: { amount: number; currency: string }; year: { amount: number; currency: string } } | null
}

/**
 * A subscription whose paid period is over by more than an hour, read last
 * more than an hour ago: a renewal or a cancellation whose webhook never
 * arrived. Read it again from Stripe rather than trust a stale row.
 */
function stale(row: User): boolean {
  if (!row.stripeCustomerId || !row.subscriptionPeriodEnd || !isSubscribed(row)) return false
  const hour = 3_600_000
  return row.subscriptionPeriodEnd.getTime() < Date.now() - hour && (row.subscriptionSyncedAt?.getTime() ?? 0) < Date.now() - hour
}

export async function billingView(user: SessionUser): Promise<BillingView | null> {
  const db = await getDB()
  let row = await db.getRepository(UserEntity).findOne({ where: { id: user.id } })
  if (!row) return null
  const enabled = billingEnabled()
  if (enabled && stale(row)) row = (await syncCustomer(row.stripeCustomerId!).catch(() => null)) ?? row
  const quota = await plumeQuota(user)

  let prices: BillingView["prices"] = null
  let testMode = false
  if (enabled) {
    try {
      const p = await cloudPrices()
      testMode = !p.month.livemode
      prices = {
        month: { amount: p.month.unit_amount ?? 0, currency: p.month.currency },
        year: { amount: p.year.unit_amount ?? 0, currency: p.year.currency },
      }
    } catch (err) {
      console.error("[billing]", err instanceof Error ? err.message : err)
    }
  }

  return {
    ...quota,
    enabled,
    beta: isBeta(),
    admin: row.role === "admin",
    subscription: enabled && row.subscriptionStatus
      ? {
          status: row.subscriptionStatus,
          active: isSubscribed(row),
          interval: row.subscriptionInterval ?? null,
          periodEnd: row.subscriptionPeriodEnd ?? null,
          cancelAt: row.subscriptionCancelAt ?? null,
        }
      : null,
    hasCustomer: enabled && !!row.stripeCustomerId,
    testMode,
    prices,
  }
}

/**
 * The site's public address, for Stripe's return links (success, cancel,
 * portal). AUTH_URL (or NEXTAUTH_URL) when configured; otherwise the host
 * the request was addressed to, which `guard` has already checked is the
 * page's own origin. Never anything the browser passes as a parameter: no
 * open redirect through Stripe.
 */
export function publicOrigin(request: Request): string {
  const configured = (process.env.AUTH_URL || process.env.NEXTAUTH_URL)?.trim()
  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      // Malformed: fall back to the request's host below.
    }
  }
  const host = requestHost(request)
  if (host) {
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(request.url).protocol.replace(":", "")
    return `${proto}://${host}`
  }
  return new URL(request.url).origin
}

/** Checkout and portal sessions opened per account, the last ten minutes. */
const recent = new Map<string, number[]>()
const WINDOW = 10 * 60_000
const MAX_PER_WINDOW = 10

/**
 * Checks for the routes that open a Stripe page (Checkout, portal), before
 * anything is asked of Stripe:
 *
 * - same origin only: the browser's Sec-Fetch-Site, or its Origin against
 *   the host (as /api/capture checks, lib/capture.ts). A page on another
 *   site cannot make a signed-in browser open sessions. The phone app never
 *   calls these routes: it sends people to the website.
 * - ten a person per ten minutes, per server process: enough for anyone
 *   hesitating between monthly and yearly, not for a loop.
 *
 * Null when the request may go on, else the response to give.
 */
export function guard(request: Request, userId: string, { limit = true } = {}): NextResponse | null {
  const origin = request.headers.get("origin") ?? ""
  if (!isSameOrigin(request, origin)) return NextResponse.json({ error: "Origine refusée." }, { status: 403 })
  if (!limit) return null
  const now = Date.now()
  const times = (recent.get(userId) ?? []).filter((t) => now - t < WINDOW)
  if (times.length >= MAX_PER_WINDOW) {
    recent.set(userId, times)
    return NextResponse.json({ error: "Trop de tentatives, réessaie dans quelques minutes." }, { status: 429 })
  }
  times.push(now)
  recent.set(userId, times)
  return null
}

/** Every /api/billing route on a server without Stripe. */
export const billingOff = () => NextResponse.json({ error: "Le paiement n'est pas activé sur ce serveur." }, { status: 404 })
