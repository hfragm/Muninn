import { NextResponse } from "next/server"
import { billingOff, guard, publicOrigin } from "@/lib/billing"
import { getDB } from "@/lib/db"
import { UserEntity } from "@/lib/entities/user.entity"
import { billingEnabled, MANAGE_PATH } from "@/lib/plan"
import { currentUser, unauthorized } from "@/lib/session"
import { portalConfiguration, stripe } from "@/lib/stripe"

/**
 * Open Stripe's customer portal: change card, switch between monthly and
 * yearly, cancel (at the end of the period), download invoices. Answers
 * `{ url }`. Uses the configuration made by `npm run stripe:setup`, else the
 * account's default one.
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  if (!billingEnabled()) return billingOff()
  const refused = guard(request, user.id)
  if (refused) return refused

  // Always the signed-in account's own customer, read here: never one the browser names.
  const db = await getDB()
  const row = await db.getRepository(UserEntity).findOne({ where: { id: user.id }, select: { id: true, stripeCustomerId: true } })
  if (!row) return unauthorized()
  if (!row.stripeCustomerId) return NextResponse.json({ error: "Aucun abonnement à gérer pour l'instant." }, { status: 400 })

  try {
    const configuration = await portalConfiguration().catch(() => undefined)
    const session = await stripe().billingPortal.sessions.create({
      customer: row.stripeCustomerId,
      return_url: `${publicOrigin(request)}${MANAGE_PATH}?portal=1`,
      locale: "fr",
      ...(configuration ? { configuration } : {}),
    })
    return NextResponse.json({ url: session.url })
  } catch (err) {
    console.error("[billing/portal]", err instanceof Error ? err.message : err)
    return NextResponse.json({ error: "Le portail d'abonnement est indisponible pour le moment. Réessaie plus tard." }, { status: 502 })
  }
}
