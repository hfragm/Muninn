"use client"

import { useEffect, useState } from "react"
import { KeyRound, Lock, Timer } from "lucide-react"
import { Segmented } from "@/components/Segmented"
import { useNsfw } from "@/lib/nsfw-context"

const TIMEOUTS = [
  { key: "5", label: "5 min" },
  { key: "15", label: "15 min" },
  { key: "30", label: "30 min" },
  { key: "60", label: "1 h" },
  { key: "0", label: "Jamais" },
]

/**
 * Réglages → Contenu NSFW → Protection: the code and the inactivity timeout
 * guarding « Visible » (lib/nsfw-lock.ts). Both are enforced by the server:
 * these controls only set them, and « Verrouiller » closes this browser's
 * window at once.
 */
export function NsfwProtection() {
  const { nsfwLock, nsfwTimeout, setNsfwTimeout, lockNow, refresh, ensureUnlocked, ready } = useNsfw()
  const [editing, setEditing] = useState<"set" | "remove" | null>(null)
  const [password, setPassword] = useState("")
  const [pin, setPin] = useState("")
  const [confirm, setConfirm] = useState("")
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  // The countdown under « Verrouiller » ticks once a minute: the deadline itself is the server's.
  useEffect(() => {
    if (!nsfwLock.expiresAt) return
    const t = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(t)
  }, [nsfwLock.expiresAt])

  async function savePin(e: React.FormEvent) {
    e.preventDefault()
    if (editing === "set" && (!/^\d{4,6}$/.test(pin) || pin !== confirm)) {
      setMessage({ ok: false, text: pin !== confirm ? "Les deux codes diffèrent." : "Le code fait 4 à 6 chiffres." })
      return
    }
    setBusy(true)
    try {
      const res = await fetch("/api/nsfw/pin", {
        method: editing === "set" ? "PUT" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing === "set" ? { password, pin } : { password }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setMessage({ ok: false, text: data?.error ?? "Enregistrement impossible." })
        return
      }
      setMessage({ ok: true, text: editing === "set" ? "Code enregistré. Le contenu sensible est re-masqué." : "Code supprimé." })
      setEditing(null)
      setPassword("")
      setPin("")
      setConfirm("")
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  async function chooseTimeout(key: string) {
    const minutes = Number(key)
    setMessage(null)
    if (await setNsfwTimeout(minutes)) return
    // Lengthening it with a code needs the window, like any loosening.
    if (await ensureUnlocked("Allonger le délai")) {
      if (await setNsfwTimeout(minutes)) return
    }
    setMessage({ ok: false, text: "Délai inchangé : entre ton code pour l'allonger." })
  }

  const left = nsfwLock.expiresAt ? Math.max(0, Math.ceil((new Date(nsfwLock.expiresAt).getTime() - now) / 60_000)) : null

  return (
    <div className="mb-5">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Protection</p>

      <div className="mb-3 flex items-center gap-2 text-sm text-muninn-ink">
        <Timer className="h-4 w-4 text-muninn-sub" aria-hidden="true" />
        <span className="font-bold">Re-masquer après</span>
        <span className="text-xs text-muninn-sub">sans activité</span>
      </div>
      <Segmented label="Re-masquer après" disabled={!ready} value={String(nsfwTimeout)} onChange={(k) => void chooseTimeout(k)} options={TIMEOUTS} />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <KeyRound className="h-4 w-4 text-muninn-sub" aria-hidden="true" />
        <span className="text-sm font-bold text-muninn-ink">Code</span>
        <span className="text-xs text-muninn-sub">{nsfwLock.pin ? "demandé pour afficher le contenu sensible" : "aucun"}</span>
        <span className="ml-auto flex gap-2">
          <button type="button" onClick={() => { setEditing(editing === "set" ? null : "set"); setMessage(null) }} className="raised-sm h-9 rounded-full px-4 text-xs font-bold text-muninn-ink">
            {nsfwLock.pin ? "Changer" : "Définir"}
          </button>
          {nsfwLock.pin ? (
            <button type="button" onClick={() => { setEditing(editing === "remove" ? null : "remove"); setMessage(null) }} className="raised-sm h-9 rounded-full px-4 text-xs font-bold text-muninn-coral">
              Supprimer
            </button>
          ) : null}
        </span>
      </div>

      {editing ? (
        <form onSubmit={savePin} className="mt-3 grid gap-2 sm:grid-cols-3">
          <input
            type="password"
            autoComplete="current-password"
            placeholder="Mot de passe du compte"
            aria-label="Mot de passe du compte"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="inset rounded-2xl px-4 py-2 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
          />
          {editing === "set" ? (
            <>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Nouveau code (4 à 6 chiffres)"
                aria-label="Nouveau code"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="inset rounded-2xl px-4 py-2 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
              />
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Encore une fois"
                aria-label="Confirmer le code"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="inset rounded-2xl px-4 py-2 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
              />
            </>
          ) : null}
          <button
            type="submit"
            disabled={busy || !password}
            className={`h-10 rounded-full px-4 text-sm font-bold text-white disabled:opacity-50 sm:col-span-3 sm:justify-self-end ${editing === "set" ? "bg-muninn-teal" : "bg-muninn-coral"}`}
          >
            {editing === "set" ? "Enregistrer le code" : "Supprimer le code"}
          </button>
        </form>
      ) : null}
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={`mt-2 text-xs ${message.ok ? "text-muninn-teal" : "text-muninn-coral"}`}>
          {message.text}
        </p>
      ) : null}

      {nsfwLock.unlocked && (nsfwLock.pin || nsfwLock.timeout) ? (
        <div className="mt-4 flex items-center gap-3 rounded-[14px] bg-muninn-teal/10 px-3 py-2">
          <p className="flex-1 text-xs text-muninn-ink">
            Déverrouillé sur ce navigateur{left !== null ? ` : re-masqué dans ${left} min sans activité.` : "."}
          </p>
          <button type="button" onClick={() => void lockNow()} className="raised-sm flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muninn-ink">
            <Lock className="h-3.5 w-3.5" /> Verrouiller
          </button>
        </div>
      ) : null}

      <p className="mt-3 text-xs text-muninn-ink/40">
        Le serveur fait foi : passé le délai, ou sans le code, il ne renvoie plus rien de sensible en clair, même à un
        onglet resté ouvert. Code oublié : redéfinis-le avec ton mot de passe.
      </p>
    </div>
  )
}
