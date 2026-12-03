"use client"

import { KeyRound, Loader2 } from "lucide-react"
import { signIn, signOut } from "next-auth/react"
import { useState } from "react"
import { PaperTitle, SECTION_TITLE } from "./PaperTitle"
import { useToast } from "./Toaster"

/** Same rule as the server (lib/accounts.ts validatePassword), checked here first to spare a round trip. */
const MIN = 10

/**
 * The password form: the current one, the new one twice. The server signs
 * out every session, this one included (lib/password-change.ts); this one
 * signs in again at once with the new password, so the person stays where
 * they are. Should that fail, back to the sign-in page.
 */
export function PasswordForm({
  email,
  currentLabel = "Mot de passe actuel",
  submitLabel = "Changer le mot de passe",
  onDone,
}: {
  email: string
  currentLabel?: string
  submitLabel?: string
  onDone: () => void
}) {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const mismatch = confirm.length > 0 && next !== confirm
  const tooShort = next.length > 0 && next.length < MIN

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (next !== confirm) return setError("Les deux nouveaux mots de passe ne correspondent pas.")
    if (next.length < MIN) return setError(`Mot de passe : ${MIN} caractères minimum.`)
    setBusy(true)
    setError("")
    const res = await fetch("/api/account/password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    }).catch(() => null)
    if (!res?.ok) {
      const data = await res?.json().catch(() => null)
      setError(data?.error ?? "Changement impossible, réessaie plus tard.")
      setBusy(false)
      return
    }
    // This session was signed out with the others: open a new one.
    const again = await signIn("credentials", { email, password: next, redirect: false }).catch(() => null)
    if (!again?.ok || again.error) {
      await signOut({ callbackUrl: "/login" })
      return
    }
    setCurrent("")
    setNext("")
    setConfirm("")
    setBusy(false)
    onDone()
  }

  const field = "inset h-11 w-full rounded-full px-5 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
  return (
    <form onSubmit={submit} className="space-y-2.5">
      {/* For password managers: which account this is. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <label className="block">
        <span className="mb-1 ml-3 block text-xs font-bold text-muninn-sub">{currentLabel}</span>
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required className={field} />
      </label>
      <label className="block">
        <span className="mb-1 ml-3 block text-xs font-bold text-muninn-sub">Nouveau mot de passe</span>
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required minLength={MIN} maxLength={200} className={field} />
      </label>
      <label className="block">
        <span className="mb-1 ml-3 block text-xs font-bold text-muninn-sub">Confirme le nouveau mot de passe</span>
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required className={field} />
      </label>
      <p className={`ml-3 text-xs ${mismatch || tooShort ? "text-muninn-coral" : "text-muninn-sub"}`}>
        {mismatch ? "Les deux nouveaux mots de passe ne correspondent pas." : `${MIN} caractères minimum. Une phrase de plusieurs mots fait très bien l'affaire.`}
      </p>
      {error && <p className="ml-3 text-xs text-muninn-coral">{error}</p>}
      <button
        type="submit"
        disabled={busy || !current || !next || !confirm}
        className="flex h-10 items-center gap-2 rounded-full bg-muninn-teal px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {submitLabel}
      </button>
    </form>
  )
}

/**
 * Réglages → Mot de passe. Changing it signs out every other browser, the
 * phone app and the extension; this browser stays signed in.
 */
export function PasswordSettings({ email }: { email: string }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  return (
    <section className="raised rounded-[28px] p-5">
      <PaperTitle as="h2" size={SECTION_TITLE} className="mb-2">Mot de passe</PaperTitle>
      <p className="mb-3 text-xs text-muninn-sub">
        Le changer déconnecte tes autres navigateurs, l&apos;app et l&apos;extension : il faudra t&apos;y reconnecter avec le nouveau. Ici, tu restes connecté.
      </p>
      {open ? (
        <>
          <PasswordForm
            email={email}
            onDone={() => {
              setOpen(false)
              toast.success("Mot de passe changé. Tes autres sessions sont déconnectées.")
            }}
          />
          <button type="button" onClick={() => setOpen(false)} className="mt-2 h-9 rounded-full px-3 text-xs font-bold text-muninn-sub hover:text-muninn-ink">
            Annuler
          </button>
        </>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="raised-sm inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-teal">
          <KeyRound className="h-4 w-4" /> Changer mon mot de passe
        </button>
      )}
    </section>
  )
}
