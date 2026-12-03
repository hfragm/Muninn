"use client"

import { ArrowLeft, Loader2, Lock, ShieldAlert } from "lucide-react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import { longDate } from "@/lib/billing-client"

interface Decision {
  id: string
  action: string
  label: string
  headline: string
  targetType: "share" | "list" | "profile" | "account"
  targetId: string | null
  reason: string
  until: string | null
  at: string
  appealable: boolean
  appealedAt: string | null
  appealMessage: string | null
  appealPending: boolean
}

/**
 * A moderation decision about my content or my account, as its author sees
 * it: what was decided, when, the written reasons, and « Contester » (once),
 * which sends the case back to the moderators.
 */
export default function DecisionPage() {
  const { id } = useParams<{ id: string }>()
  const [decision, setDecision] = useState<Decision | null>(null)
  const [missing, setMissing] = useState(false)
  const [writing, setWriting] = useState(false)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(() => {
    fetch(`/api/decisions/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setDecision)
      .catch(() => setMissing(true))
  }, [id])
  useEffect(load, [load])

  async function contest() {
    setBusy(true)
    setError("")
    const res = await fetch(`/api/decisions/${id}/appeal`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message }),
    }).catch(() => null)
    const data = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok) return setError(data?.error ?? "Envoi impossible, réessaie.")
    setWriting(false)
    load()
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-xl p-6">
        <Link href="/notifications" className="mb-6 inline-flex items-center gap-1 text-sm text-muninn-sub hover:text-muninn-ink">
          <ArrowLeft className="h-4 w-4" /> Notifications
        </Link>
        {missing ? (
          <div className="raised rounded-[28px] p-8 text-center text-sm text-muninn-sub">
            <Lock className="mx-auto mb-3 h-6 w-6" />
            Cette décision n&apos;existe pas ou ne te concerne pas.
          </div>
        ) : !decision ? (
          <div className="raised h-56 animate-pulse rounded-[28px]" />
        ) : (
          <article className="raised space-y-4 rounded-[28px] p-6">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-muninn-coral" />
              <p className="font-mono text-[11px] uppercase tracking-widest text-muninn-sub">Décision de modération · {longDate(decision.at)}</p>
            </div>
            <h1 className="text-xl font-bold leading-snug text-muninn-ink">{decision.headline}</h1>
            <p className="text-sm text-muninn-sub">
              Mesure : <b className="text-muninn-ink">{decision.label}</b>
              {decision.until ? <> jusqu&apos;au {longDate(decision.until)}</> : null}
            </p>
            <div>
              <p className="mb-1 text-xs font-bold text-muninn-sub">Motifs</p>
              <p className="inset whitespace-pre-line rounded-[16px] px-4 py-3 text-sm leading-relaxed text-muninn-ink/85">{decision.reason}</p>
            </div>
            {decision.targetType === "list" && decision.targetId ? (
              <Link href={`/lists/${decision.targetId}`} className="inline-block text-sm font-bold text-muninn-teal hover:underline">
                Ouvrir la liste
              </Link>
            ) : decision.targetType === "share" ? (
              <Link href="/received?box=sent" className="inline-block text-sm font-bold text-muninn-teal hover:underline">
                Voir mes plumes envoyées
              </Link>
            ) : null}

            {decision.appealedAt ? (
              <div className="inset rounded-[16px] px-4 py-3 text-sm">
                <p className="font-bold text-muninn-ink">
                  {decision.appealPending ? "Contestation en cours d'examen" : "Contestation examinée"} (envoyée le {longDate(decision.appealedAt)})
                </p>
                {decision.appealMessage && <p className="mt-1 whitespace-pre-line text-muninn-ink/75">« {decision.appealMessage} »</p>}
              </div>
            ) : decision.appealable && writing ? (
              <div className="space-y-2">
                <label htmlFor="appeal" className="block text-xs font-bold text-muninn-sub">
                  Pourquoi contestes-tu cette décision ?
                </label>
                <textarea
                  id="appeal"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={1000}
                  rows={5}
                  className="inset w-full rounded-[16px] p-3 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
                />
                {error && <p className="text-xs text-muninn-coral">{error}</p>}
                <div className="flex gap-2">
                  <button onClick={() => setWriting(false)} className="h-10 rounded-full px-4 text-sm font-bold text-muninn-sub hover:text-muninn-ink">
                    Annuler
                  </button>
                  <button
                    onClick={() => void contest()}
                    disabled={busy || message.trim().length < 5}
                    className="flex h-10 items-center gap-2 rounded-full bg-muninn-teal px-5 text-sm font-bold text-white disabled:opacity-40"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />} Envoyer ma contestation
                  </button>
                </div>
              </div>
            ) : decision.appealable ? (
              <div>
                <button onClick={() => setWriting(true)} className="raised-sm h-10 rounded-full px-5 text-sm font-bold text-muninn-ink">
                  Contester
                </button>
                <p className="mt-2 text-xs text-muninn-sub">Une personne réexaminera la décision. Tu peux contester une fois.</p>
              </div>
            ) : null}
          </article>
        )}
      </div>
    </div>
  )
}
