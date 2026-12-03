/**
 * Create, or find again, what Muninn Cloud sells in the Stripe account that
 * STRIPE_SECRET_KEY opens:
 *
 *   npm run stripe:setup                 # test or live, whichever the key is
 *   npm run stripe:setup -- --replace    # new prices if the amounts changed
 *
 * - the product « Muninn Cloud » (metadata muninn=cloud);
 * - its two prices in EUR, tax included: 2,99 € a month (lookup key
 *   muninn_cloud_monthly) and 29,99 € a year (muninn_cloud_yearly). The app
 *   finds them by these keys, never by id;
 * - a customer portal configuration (metadata muninn=cloud): change card,
 *   switch between the two prices, cancel at the end of the period, invoices.
 *
 * Idempotent: run it again and it finds everything by lookup key or metadata,
 * creates only what is missing, and brings the portal configuration up to
 * date. A Stripe price cannot change amount: when an existing one differs
 * from the amounts below, it says so and stops, unless --replace, which
 * creates a new price and moves the lookup key to it (subscribers keep the
 * old one until they change plan).
 *
 * SITE_URL (default https://muninn.asgard-ht.eu) gives the portal its links
 * to the terms and the privacy policy.
 */
import { config } from "dotenv"
config({ path: [".env.local", ".env"], quiet: true })

import type Stripe from "stripe"
import { LOOKUP_KEYS, stripe, type Interval } from "../lib/stripe"

const AMOUNTS: Record<Interval, number> = { month: 299, year: 2999 }
const CURRENCY = "eur"
const replace = process.argv.includes("--replace")
const site = (process.env.SITE_URL?.trim() || "https://muninn.asgard-ht.eu").replace(/\/+$/, "")

/** The product of the existing prices, else the one marked muninn=cloud. */
async function findProduct(s: Stripe, prices: Stripe.Price[]): Promise<Stripe.Product | null> {
  const fromPrice = prices.map((p) => p.product).find((p) => typeof p === "object" && !("deleted" in p && p.deleted))
  if (fromPrice) return fromPrice as Stripe.Product
  for await (const p of s.products.list({ active: true, limit: 100 })) if (p.metadata?.muninn === "cloud") return p
  return null
}

async function main() {
  if (!process.env.STRIPE_SECRET_KEY?.trim()) throw new Error("STRIPE_SECRET_KEY is not set (.env.local or the environment)")
  const s = stripe()

  const existing = (await s.prices.list({ lookup_keys: Object.values(LOOKUP_KEYS), limit: 10, expand: ["data.product"] })).data
  const live = existing[0]?.livemode ?? (await s.balance.retrieve()).livemode
  console.log(`Stripe account in ${live ? "LIVE" : "test"} mode`)

  let product = await findProduct(s, existing)
  if (!product) {
    product = await s.products.create({
      name: "Muninn Cloud",
      description: "Ton compte Muninn hébergé, sans limite de plumes.",
      metadata: { muninn: "cloud" },
      tax_code: "txcd_10000000", // General - Electronically Supplied Services
    })
    console.log(`product created: ${product.id}`)
  } else {
    console.log(`product found:   ${product.id} (${product.name})`)
  }

  const prices = {} as Record<Interval, Stripe.Price>
  for (const interval of ["month", "year"] as Interval[]) {
    const key = LOOKUP_KEYS[interval]
    const found = existing.find((p) => p.lookup_key === key)
    const right = found && found.unit_amount === AMOUNTS[interval] && found.currency === CURRENCY && found.recurring?.interval === interval && found.active
    if (found && right) {
      prices[interval] = found
      console.log(`price found:     ${found.id} ${key} ${found.unit_amount} ${found.currency}/${interval} (tax ${found.tax_behavior})`)
      continue
    }
    if (found && !replace) {
      throw new Error(`${key} exists (${found.id}: ${found.unit_amount} ${found.currency}/${found.recurring?.interval}, active ${found.active}) and differs from ${AMOUNTS[interval]} ${CURRENCY}/${interval}. Re-run with --replace to create a new price and move the lookup key.`)
    }
    prices[interval] = await s.prices.create({
      product: product.id,
      currency: CURRENCY,
      unit_amount: AMOUNTS[interval],
      recurring: { interval },
      // Prices are announced tax included (TTC).
      tax_behavior: "inclusive",
      lookup_key: key,
      transfer_lookup_key: !!found,
      nickname: interval === "month" ? "Muninn Cloud mensuel" : "Muninn Cloud annuel",
    })
    console.log(`price created:   ${prices[interval].id} ${key}`)
  }

  const portal: Stripe.BillingPortal.ConfigurationCreateParams = {
    name: "Muninn Cloud",
    metadata: { muninn: "cloud" },
    business_profile: {
      headline: "Muninn Cloud : ton abonnement",
      privacy_policy_url: `${site}/legal/confidentialite`,
      terms_of_service_url: `${site}/legal/cgu`,
    },
    default_return_url: `${site}/settings/subscription`,
    features: {
      customer_update: { enabled: true, allowed_updates: ["email", "address", "name"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: {
        enabled: true,
        mode: "at_period_end",
        proration_behavior: "none",
        cancellation_reason: { enabled: true, options: ["too_expensive", "unused", "missing_features", "switched_service", "other"] },
      },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ["price"],
        proration_behavior: "create_prorations",
        products: [{ product: product.id, prices: [prices.month.id, prices.year.id] }],
      },
    },
  }
  let config: Stripe.BillingPortal.Configuration | undefined
  for await (const c of s.billingPortal.configurations.list({ limit: 100 })) {
    if (c.metadata?.muninn === "cloud") {
      config = c
      break
    }
  }
  if (config) {
    config = await s.billingPortal.configurations.update(config.id, { ...portal, active: true })
    console.log(`portal updated:  ${config.id}`)
  } else {
    config = await s.billingPortal.configurations.create(portal)
    console.log(`portal created:  ${config.id}`)
  }

  console.log("\nDone. The app finds the prices by lookup key; nothing to copy into the environment.")
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
