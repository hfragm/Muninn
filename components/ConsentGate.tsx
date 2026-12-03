"use client"

import { Loader2, ShieldAlert } from "lucide-react"
import { signOut } from "next-auth/react"
import { useEffect, useState } from "react"

/**
 * The 18+ notice. Shown once per account, over everything, until it is
 * answered: Muninn may hold content for adults only. Confirming unlocks
 * sensitive content on the server (until then it stays hidden whatever the
 * settings say) and records whether to show it now. Saying no signs out.
 */
export function ConsentGate() {
  const [state, setState] = useState<{ ageConfirmed: boolean } | null>(null)
  const [adult, setAdult] = useState(false)
  const [showNsfw, setShowNsfw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    fetch("/api/account")
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => {
        if (a?.needsConsent) {
          setState({ ageConfirmed: !!a.ageConfirmed })
          setAdult(!!a.ageConfirmed)
        }
      })
      .catch(() => {})
  }, [])

  if (!state) return null

  async function answer() {
    setBusy(true)
    setError("")
    const res = await fetch("/api/account/consent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ adult: true, showNsfw }),
    }).catch(() => null)
    if (!res?.ok) {
      setError("Enregistrement impossible, réessaie.")
      setBusy(false)
      return
    }
    // Every screen reads the gate from the server: start again from it.
    window.location.reload()
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-muninn-ink/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="consent-title">
      <div className="raised w-full max-w-md rounded-[28px] bg-muninn-paper p-6">
        <div className="mb-3 flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-muninn-coral" />
          <h2 id="consent-title" className="text-base font-bold text-muninn-ink">
            Réservé aux personnes majeures
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-muninn-ink/80">
          Muninn peut contenir des contenus pour adultes (NSFW), enregistrés par toi. Ils restent masqués tant que tu n&apos;as pas
          confirmé ta majorité, et tu choisis ensuite de les afficher ou non. Ce réglage se change à tout moment dans les réglages.
        </p>

        {!state.ageConfirmed && (
          <label className="mt-4 flex items-start gap-3 text-sm text-muninn-ink">
            <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="mt-0.5 h-4 w-4 accent-muninn-teal" />
            <span>J&apos;ai 18 ans ou plus.</span>
          </label>
        )}

        <label className={`mt-3 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm ${adult ? "inset" : "opacity-40"}`}>
          <span className="text-muninn-ink">Afficher le contenu sensible</span>
          <input
            type="checkbox"
            role="switch"
            checked={showNsfw && adult}
            disabled={!adult}
            onChange={(e) => setShowNsfw(e.target.checked)}
            className="h-4 w-4 accent-muninn-coral"
          />
        </label>

        {error && <p className="mt-3 text-xs text-muninn-coral">{error}</p>}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            onClick={answer}
            disabled={!adult || busy}
            className="flex h-11 items-center gap-2 rounded-[16px] bg-muninn-teal px-5 text-sm font-bold text-white disabled:opacity-40"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Continuer
          </button>
          {!state.ageConfirmed && (
            <button onClick={() => signOut({ callbackUrl: "/login" })} className="text-sm text-muninn-sub hover:text-muninn-ink">
              J&apos;ai moins de 18 ans
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
