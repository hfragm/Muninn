import { NextResponse } from "next/server"
import { billingOff, billingView, guard } from "@/lib/billing"
import { getDB } from "@/lib/db"
import { UserEntity } from "@/lib/entities/user.entity"
import { billingEnabled } from "@/lib/plan"
import { currentUser, unauthorized } from "@/lib/session"
import { syncCustomer } from "@/lib/stripe"

/**
 * Read the account's subscription from Stripe now. Called by the
 * subscription page on the way back from Checkout or the portal, so the page
 * is right at once even if the webhook is slower (or not configured).
 * Answers the same view as GET /api/billing.
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  if (!billingEnabled()) return billingOff()
  // Same origin only; not counted (the page calls it a few times on the way back).
  const refused = guard(request, user.id, { limit: false })
  if (refused) return refused
  const db = await getDB()
  const row = await db.getRepository(UserEntity).findOne({ where: { id: user.id }, select: { id: true, stripeCustomerId: true } })
  if (!row) return unauthorized()
  if (row.stripeCustomerId) {
    try {
      await syncCustomer(row.stripeCustomerId)
    } catch (err) {
      console.error("[billing/sync]", err instanceof Error ? err.message : err)
      return NextResponse.json({ error: "Stripe ne répond pas, réessaie dans un instant." }, { status: 502 })
    }
  }
  return NextResponse.json(await billingView(user))
}
