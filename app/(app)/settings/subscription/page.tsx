"use client"

import { ArrowLeft, Check, CreditCard, ExternalLink, Infinity as Unlimited, Loader2, ShieldCheck } from "lucide-react"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { PaperTitle, SECTION_TITLE as T } from "@/components/PaperTitle"
import { useToast } from "@/components/Toaster"
import { daysLeft, euros, longDate, useBilling, type Billing } from "@/lib/billing-client"

/**
 * Réglages → Abonnement: the plan of the account on the hosted service.
 *
 * Plumes used out of the free plan's 100, the offered period left to an
 * account from the beta, the subscription as Stripe last told it, and the
 * way to change it: Stripe Checkout to subscribe, Stripe's customer portal
 * for everything after (card, monthly or yearly, cancellation, invoices).
 *
 * The website only: the phone app shows no price and sends here.
 */

const STATUS: Record<string, string> = {
  active: "Actif",
  trialing: "Période d'essai",
  past_due: "Paiement en retard",
  unpaid: "Impayé",
  canceled: "Résilié",
  incomplete: "Paiement à terminer",
  incomplete_expired: "Paiement non abouti",
  paused: "En pause",
}

export default function SubscriptionPage() {
  const toast = useToast()
  const { billing, setBilling } = useBilling()
  const [busy, setBusy] = useState<"month" | "year" | "portal" | null>(null)
  const returned = useRef(false)

  // Back from Checkout or the portal: read the subscription from Stripe now,
  // rather than wait for the webhook.
  useEffect(() => {
    if (returned.current) return
    const params = new URLSearchParams(window.location.search)
    const checkout = params.get("checkout")
    if (!checkout && !params.get("portal")) return
    returned.current = true
    history.replaceState(null, "", window.location.pathname)
    if (checkout === "cancel") return toast.info("Paiement annulé : rien n'a été débité.")
    void (async () => {
      for (let i = 0; i < 5; i++) {
        const r = await fetch("/api/billing/sync", { method: "POST" }).catch(() => null)
        const b: Billing | null = r?.ok ? await r.json() : null
        if (b) setBilling(b)
        if (checkout !== "success" || b?.subscription?.active) {
          if (checkout === "success" && b?.subscription?.active) toast.success("Merci ! Ton abonnement Muninn Cloud est actif.")
          return
        }
        await new Promise((res) => setTimeout(res, 2000))
      }
    })()
  }, [setBilling, toast])

  async function go(path: string, body: unknown, which: NonNullable<typeof busy>) {
    setBusy(which)
    try {
      const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      const d = await r.json().catch(() => null)
      if (!r.ok || typeof d?.url !== "string") throw new Error(d?.error ?? "Indisponible pour le moment.")
      window.location.assign(d.url)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Indisponible pour le moment.")
      setBusy(null)
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-5 p-6">
        <Link href="/settings" className="inline-flex items-center gap-1.5 text-xs font-bold text-muninn-sub hover:text-muninn-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> Réglages
        </Link>
        <PaperTitle>Abonnement</PaperTitle>

        {!billing ? (
          <div className="raised flex h-40 items-center justify-center rounded-[28px]">
            <Loader2 className="h-5 w-5 animate-spin text-muninn-sub" />
          </div>
        ) : !billing.enabled ? (
          <section className="raised rounded-[28px] p-5">
            <p className="text-sm text-muninn-ink">Ce serveur Muninn ne propose pas d&apos;abonnement : tout y est illimité.</p>
          </section>
        ) : (
          <Plan billing={billing} busy={busy} onSubscribe={(interval) => go("/api/billing/checkout", { interval }, interval)} onPortal={() => go("/api/billing/portal", {}, "portal")} />
        )}
      </div>
    </div>
  )
}

function Plan({
  billing: b,
  busy,
  onSubscribe,
  onPortal,
}: {
  billing: Billing
  busy: "month" | "year" | "portal" | null
  onSubscribe: (interval: "month" | "year") => void
  onPortal: () => void
}) {
  const sub = b.subscription
  const subscribed = !!sub?.active
  // In beta nothing is ever charged: the buttons only appear with a test key, to try the flow.
  const canSubscribe = !b.admin && !subscribed && !!b.prices && (!b.beta || b.testMode)
  const full = b.remaining !== null && b.remaining <= 0
  const graceLeft = b.graceUntil && b.exempt === "grace" ? daysLeft(b.graceUntil) : 0

  return (
    <>
      <section className="raised rounded-[28px] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <PaperTitle as="h2" size={T}>Ta formule</PaperTitle>
          {b.testMode && <span className="rounded-full bg-muninn-soleil/20 px-3 py-1 text-2xs font-bold uppercase tracking-wider text-muninn-orange">Stripe · mode test</span>}
        </div>

        <p className="text-lg font-bold text-muninn-ink">
          {b.admin ? "Administrateur" : subscribed ? "Muninn Cloud" : b.beta ? "Bêta" : "Gratuite"}
          {subscribed && sub?.interval && <span className="text-muninn-sub"> · {sub.interval === "year" ? "annuel" : "mensuel"}</span>}
        </p>
        <p className="mt-1 text-sm text-muninn-sub">
          {b.admin
            ? "Le compte administrateur du serveur n'est jamais limité."
            : b.beta
              ? "Pendant la bêta, tout est gratuit et sans limite. Aucun paiement n'est demandé."
              : subscribed
                ? sub?.status === "past_due"
                  ? "Le dernier paiement n'est pas passé : Stripe réessaie. Mets à jour ta carte pour garder Muninn Cloud."
                  : sub?.cancelAt
                    ? `Résilié : Muninn Cloud reste actif jusqu'au ${longDate(sub.cancelAt)}, puis tu repasses à la formule gratuite. Rien n'est supprimé.`
                    : sub?.periodEnd
                      ? `Plumes illimitées. Prochain renouvellement le ${longDate(sub.periodEnd)}.`
                      : "Plumes illimitées."
                : b.exempt === "grace"
                  ? `Merci d'avoir été là pendant la bêta : tu gardes tout, sans limite, jusqu'au ${longDate(b.graceUntil!)} (encore ${graceLeft} jour${graceLeft > 1 ? "s" : ""}). Ensuite, la formule gratuite va jusqu'à ${b.limit} plumes.`
                  : `Jusqu'à ${b.limit} plumes. Au-delà, tout reste consultable, modifiable et exportable, mais tu ne peux plus en ajouter.`}
        </p>
        {sub && !sub.active && (
          <p className="mt-2 text-xs text-muninn-sub">Dernier abonnement : {STATUS[sub.status] ?? sub.status}.</p>
        )}

        <Usage billing={b} />

        {full && !b.admin && (
          <p role="alert" className="inset mt-4 rounded-2xl px-4 py-3 text-sm font-semibold text-muninn-coral">
            Limite atteinte : tes {b.count} plumes restent là, mais tu ne peux plus en ajouter sans abonnement.
          </p>
        )}

        {b.hasCustomer && (
          <button
            onClick={onPortal}
            disabled={!!busy}
            className="raised-sm mt-4 inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-teal disabled:opacity-50"
          >
            {busy === "portal" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
            Gérer mon abonnement
            <ExternalLink className="h-3 w-3" />
          </button>
        )}
        {b.hasCustomer && (
          <p className="mt-2 text-xs text-muninn-sub">Carte, passage au mensuel ou à l&apos;annuel, résiliation et factures, sur la page sécurisée de Stripe.</p>
        )}
      </section>

      {canSubscribe && b.prices && (
        <section className="raised rounded-[28px] p-5">
          <PaperTitle as="h2" size={T} className="mb-2">Muninn Cloud</PaperTitle>
          <p className="mb-4 text-sm text-muninn-sub">Plumes illimitées, sur ton compte actuel : rien à déplacer.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Offer
              title="Mensuel"
              price={euros(b.prices.month.amount, b.prices.month.currency)}
              per="/ mois"
              note="Sans engagement"
              busy={busy === "month"}
              disabled={!!busy}
              onClick={() => onSubscribe("month")}
            />
            <Offer
              title="Annuel"
              price={euros(b.prices.year.amount, b.prices.year.currency)}
              per="/ an"
              note={`Soit ${euros(Math.round(b.prices.year.amount / 12), b.prices.year.currency)} par mois`}
              busy={busy === "year"}
              disabled={!!busy}
              onClick={() => onSubscribe("year")}
              highlight
            />
          </div>
          <ul className="mt-4 space-y-1.5 text-xs text-muninn-sub">
            <li className="flex gap-2"><ShieldCheck className="h-3.5 w-3.5 shrink-0 text-muninn-teal" /> Paiement sécurisé par Stripe : ta carte ne passe jamais par Muninn.</li>
            <li className="flex gap-2"><Check className="h-3.5 w-3.5 shrink-0 text-muninn-teal" /> Prix TTC. Résiliable à tout moment, effet à la fin de la période payée.</li>
          </ul>
          <p className="mt-3 text-xs text-muninn-sub">
            En t&apos;abonnant, tu acceptes les <Link href="/legal/cgv" className="font-semibold text-muninn-teal underline">conditions de vente</Link> de l&apos;abonnement Muninn Cloud.
          </p>
        </section>
      )}
    </>
  )
}

function Usage({ billing: b }: { billing: Billing }) {
  const unlimited = b.remaining === null
  const ratio = Math.min(1, b.count / b.limit)
  return (
    <div className="mt-4">
      <div className="mb-1.5 flex items-baseline justify-between text-xs font-semibold text-muninn-sub">
        <span>Plumes</span>
        <span className="flex items-center gap-1 text-muninn-ink">
          {b.count}
          {unlimited ? (
            <>
              <span className="text-muninn-sub">·</span> <Unlimited className="h-3.5 w-3.5" aria-label="sans limite" />
            </>
          ) : (
            <span className="text-muninn-sub"> / {b.limit}</span>
          )}
        </span>
      </div>
      {!unlimited && (
        <div className="inset h-2.5 overflow-hidden rounded-full" role="progressbar" aria-valuemin={0} aria-valuemax={b.limit} aria-valuenow={b.count}>
          <div className={`h-full rounded-full ${ratio >= 1 ? "bg-muninn-coral" : ratio >= 0.9 ? "bg-muninn-orange" : "bg-muninn-teal"}`} style={{ width: `${ratio * 100}%` }} />
        </div>
      )}
    </div>
  )
}

function Offer({ title, price, per, note, busy, disabled, onClick, highlight }: { title: string; price: string; per: string; note: string; busy: boolean; disabled: boolean; onClick: () => void; highlight?: boolean }) {
  return (
    <div className={`rounded-[22px] p-4 ${highlight ? "bg-gradient-to-br from-muninn-prune to-muninn-fuchsia text-white" : "raised-sm"}`}>
      <p className={`text-xs font-bold uppercase tracking-wider ${highlight ? "text-white/80" : "text-muninn-sub"}`}>{title}</p>
      <p className="mt-1 text-3xl font-extrabold tracking-tight">
        {price} <span className={`text-sm font-semibold ${highlight ? "text-white/80" : "text-muninn-sub"}`}>{per}</span>
      </p>
      <p className={`mt-0.5 text-xs ${highlight ? "text-white/85" : "text-muninn-sub"}`}>{note}</p>
      <button
        onClick={onClick}
        disabled={disabled}
        className={`mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-full text-sm font-bold transition-transform active:scale-95 disabled:opacity-50 ${highlight ? "bg-white text-muninn-prune" : "bg-muninn-teal text-white"}`}
      >
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        S&apos;abonner
      </button>
    </div>
  )
}
