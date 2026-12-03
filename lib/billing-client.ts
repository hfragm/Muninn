"use client"

import { useCallback, useEffect, useState } from "react"

/**
 * The site's side of GET /api/billing (lib/billing.ts): the account's plan,
 * as the subscription page, the banner and the add windows read it.
 */
export interface Billing {
  enabled: boolean
  beta: boolean
  admin: boolean
  required: boolean
  exempt: "beta" | "self-hosted" | "admin" | "subscribed" | "grace" | null
  count: number
  limit: number
  remaining: number | null
  graceUntil: string | null
  subscription: { status: string; active: boolean; interval: string | null; periodEnd: string | null; cancelAt: string | null } | null
  hasCustomer: boolean
  testMode: boolean
  prices: { month: { amount: number; currency: string }; year: { amount: number; currency: string } } | null
}

export const MANAGE_PATH = "/settings/subscription"

/** The 402 a creation route answers past the free plan's limit. */
export interface LimitRefusal {
  error: string
  code: "plume_limit"
}

export function isLimitRefusal(status: number, body: unknown): body is LimitRefusal {
  return status === 402 && !!body && typeof body === "object" && (body as { code?: unknown }).code === "plume_limit"
}

/** Thrown by a save loop when the server refused for the limit: shown in place, not as a toast. */
export class LimitReached extends Error {}

export const euros = (cents: number, currency = "eur") =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100)

export const longDate = (iso: string | Date) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })

export const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000))

/** The account's plan, read once on mount; `reload` reads it again. Null until known, or when it failed. */
export function useBilling(): { billing: Billing | null; reload: () => Promise<Billing | null>; setBilling: (b: Billing) => void } {
  const [billing, setBilling] = useState<Billing | null>(null)
  const reload = useCallback(async () => {
    try {
      const r = await fetch("/api/billing")
      const b = r.ok ? ((await r.json()) as Billing) : null
      if (b) setBilling(b)
      return b
    } catch {
      return null
    }
  }, [])
  useEffect(() => {
    fetch("/api/billing")
      .then((r) => (r.ok ? r.json() : null))
      .then((b: Billing | null) => b && setBilling(b))
      .catch(() => {})
  }, [])
  return { billing, reload, setBilling }
}

/** The account cannot add plumes right now (free plan full, nothing exempting it). */
export const atLimit = (b: Billing | null) => !!b && b.required && b.remaining !== null && b.remaining <= 0
