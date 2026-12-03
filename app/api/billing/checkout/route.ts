import { NextResponse } from "next/server"
import { billingOff, guard, publicOrigin } from "@/lib/billing"
import { getDB } from "@/lib/db"
import { UserEntity } from "@/lib/entities/user.entity"
import { billingEnabled, isSubscribed, MANAGE_PATH } from "@/lib/plan"
import { currentUser, unauthorized } from "@/lib/session"
import { automaticTax, cloudPrices, customerFor, isInterval, stripe } from "@/lib/stripe"

/**
 * Start a Muninn Cloud subscription: `{ interval: "month" | "year" }`.
 * Answers `{ url }`, the Stripe Checkout page to send the browser to. The
 * subscription itself is recorded when Stripe says so (webhook, or the sync
 * run on the way back), never here.
 *
 * Refused for an account already subscribed (the portal changes the plan)
 * and for the administrator, who is never limited.
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  if (!billingEnabled()) return billingOff()
  const refused = guard(request, user.id)
  if (refused) return refused

  const body = await request.json().catch(() => ({}))
  // The only thing taken from the browser: which of the two prices. The
  // customer is the account's own, the amounts are Stripe's, the return
  // links the site's.
  const interval = body?.interval
  if (!isInterval(interval)) return NextResponse.json({ error: "Formule inconnue." }, { status: 400 })

  const db = await getDB()
  const row = await db.getRepository(UserEntity).findOne({ where: { id: user.id } })
  if (!row) return unauthorized()
  if (row.role === "admin") return NextResponse.json({ error: "Le compte administrateur n'est jamais limité : rien à payer." }, { status: 400 })
  if (isSubscribed(row)) return NextResponse.json({ error: "Tu as déjà un abonnement : change-le depuis « Gérer mon abonnement »." }, { status: 409 })

  try {
    const [prices, tax, customer] = await Promise.all([cloudPrices(), automaticTax(), customerFor(row)])
    const origin = publicOrigin(request)
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: row.id,
      line_items: [{ price: prices[interval].id, quantity: 1 }],
      subscription_data: { metadata: { userId: row.id } },
      locale: "fr",
      // Charged in euros, as announced (2,99 € TTC), never converted to the visitor's currency.
      adaptive_pricing: { enabled: false },
      success_url: `${origin}${MANAGE_PATH}?checkout=success`,
      cancel_url: `${origin}${MANAGE_PATH}?checkout=cancel`,
      custom_text: {
        submit: {
          message:
            "En t'abonnant, tu demandes que le service commence tout de suite et acceptes les conditions d'utilisation de Muninn. Résiliable à tout moment depuis Réglages → Abonnement, effet à la fin de la période payée.",
        },
      },
      ...(tax ? { automatic_tax: { enabled: true }, customer_update: { address: "auto" as const, name: "auto" as const } } : {}),
    })
    if (!session.url) throw new Error("Checkout session without url")
    return NextResponse.json({ url: session.url })
  } catch (err) {
    console.error("[billing/checkout]", err instanceof Error ? err.message : err)
    return NextResponse.json({ error: "Le paiement est indisponible pour le moment. Réessaie plus tard." }, { status: 502 })
  }
}
