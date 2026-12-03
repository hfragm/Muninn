import { NextResponse } from "next/server"
import { billingView } from "@/lib/billing"
import { currentUser, unauthorized } from "@/lib/session"

/**
 * The account's plan: plumes used and allowed, why it is not limited (beta,
 * self-hosted server, administrator, subscription, offered period), the
 * subscription as Stripe last told it, and the prices (cents, tax included).
 *
 * `enabled` false: this server sells nothing (no STRIPE_SECRET_KEY), and the
 * site and the app say nothing of payment. The app reads this route too, and
 * never shows `prices`.
 */
export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()
  const view = await billingView(user)
  if (!view) return unauthorized()
  return NextResponse.json(view)
}
