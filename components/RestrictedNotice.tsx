"use client"

import { Loader2, ShieldAlert } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

export interface Standing {
  kind: "suspended" | "banned"
  until: string | null
  reason: string | null
  decisionId: string | null
  appealable: boolean
  appealedAt: string | null
  message: string
}

/**
 * What the sign-in page shows a suspended or banned account instead of
 * letting it in: the decision, its written reasons, the end of a suspension,
 * and « Contester » (once), sent with the credentials just typed since the
 * account has no session (/api/account/standing).
 */
export function RestrictedNotice({ standing, email, password, hosted, onBack }: { standing: Standing; email: string; password: string; hosted: boolean; onBack: () => void }) {
  const [writing, setWriting] = useState(false)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [sent, setSent] = useState(!!standing.appealedAt)

  async function contest() {
    setBusy(true)
    setError("")
    const res = await fetch("/api/account/standing", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, appeal: message }),
    }).catch(() => null)
    const data = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok) return setError(data?.error ?? "Envoi impossible, réessaie.")
    setSent(true)
    setWriting(false)
  }

  return (
    <div className="raised space-y-4 rounded-[28px] p-6" role="alert">
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-5 w-5 text-muninn-coral" />
        <h2 className="text-base font-bold text-muninn-ink">{standing.kind === "banned" ? "Compte banni" : "Compte suspendu"}</h2>
      </div>
      <p className="text-sm text-muninn-ink">{standing.message}</p>
      {standing.reason && (
        <div>
          <p className="mb-1 text-xs font-bold text-muninn-sub">Motif de la décision</p>
          <p className="inset whitespace-pre-line rounded-[16px] px-4 py-3 text-sm text-muninn-ink/80">{standing.reason}</p>
        </div>
      )}
      {standing.kind === "suspended" && <p className="text-xs text-muninn-sub">Tu pourras te reconnecter à cette date.</p>}

      {sent ? (
        <p className="text-sm font-bold text-muninn-teal">Ta contestation a été envoyée : elle sera examinée par la modération.</p>
      ) : standing.appealable && writing ? (
        <div className="space-y-2">
          <label htmlFor="appeal" className="block text-xs font-bold text-muninn-sub">
            Pourquoi contestes-tu cette décision ?
          </label>
          <textarea
            id="appeal"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={1000}
            rows={4}
            className="inset w-full rounded-[16px] p-3 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
          />
          {error && <p className="text-xs text-muninn-coral">{error}</p>}
          <button
            onClick={() => void contest()}
            disabled={busy || message.trim().length < 5}
            className="flex h-11 items-center gap-2 rounded-[16px] bg-muninn-teal px-5 text-sm font-bold text-white disabled:opacity-40"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Envoyer ma contestation
          </button>
        </div>
      ) : standing.appealable ? (
        <button onClick={() => setWriting(true)} className="raised-sm h-10 rounded-full px-4 text-sm font-bold text-muninn-ink">
          Contester
        </button>
      ) : null}

      {/* The legal notice is the hosted service's; elsewhere the server is its administrator's. */}
      <p className="text-[11px] leading-relaxed text-muninn-sub">
        {hosted ? (
          <>
            Tu peux aussi écrire à l&apos;adresse indiquée dans les{" "}
            <Link href="/legal/mentions" className="underline">
              mentions légales
            </Link>
            .
          </>
        ) : (
          <>Tu peux aussi t&apos;adresser à l&apos;administrateur de ce serveur.</>
        )}
      </p>
      <button onClick={onBack} className="text-sm text-muninn-sub hover:text-muninn-ink">
        Retour
      </button>
    </div>
  )
}
