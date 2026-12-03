import { Linking } from "react-native"
import { ApiError, resolveUrl } from "./session"

/**
 * The free plan's limit, as the app sees it. On the hosted service an
 * account past its free plumes without a subscription can no longer add any
 * (the server answers 402); everything else keeps working.
 *
 * The app never shows a price and never takes a payment: it says the limit is
 * reached and opens the subscription page of the website, on the account's
 * own server.
 */

/** Where the website manages the subscription. */
export const MANAGE_PATH = "/settings/subscription"

/** The server's words when it refused a new plume for the limit, else null. */
export function limitOf(e: unknown): string | null {
  if (!(e instanceof ApiError) || e.status !== 402) return null
  const body = e.body as { code?: unknown; error?: unknown } | null
  return body?.code === "plume_limit" && typeof body.error === "string" ? body.error : null
}

/** Open Réglages → Abonnement of the website in the browser. */
export function openManagePage(): void {
  const url = resolveUrl(MANAGE_PATH)
  if (url) void Linking.openURL(url)
}

/** GET /api/billing, the parts the app uses: never the prices. */
export interface Plan {
  enabled: boolean
  required: boolean
  admin: boolean
  exempt: "beta" | "self-hosted" | "admin" | "subscribed" | "grace" | null
  count: number
  limit: number
  remaining: number | null
  graceUntil: string | null
  subscription: { active: boolean } | null
}
