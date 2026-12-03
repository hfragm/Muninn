"use client"

import { useState } from "react"
import { KeyRound, Loader2 } from "lucide-react"
import { useDialog } from "@/lib/use-dialog"

/**
 * Asks for the account's code before sensitive content is shown (« Visible »,
 * or one veiled plume revealed). `submit` sends it to the server, which
 * checks it and counts the wrong ones (lib/nsfw-lock.ts); its error, if any,
 * is shown here as is. Nothing about the code stays in the page once closed.
 */
export function NsfwPinDialog({
  open,
  title,
  submit,
  onClose,
}: {
  open: boolean
  title: string
  /** Resolves to null when the code was accepted, or to the server's message. */
  submit: (pin: string) => Promise<string | null>
  onClose: () => void
}) {
  const [pin, setPin] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const ref = useDialog(open, () => close())

  function close() {
    setPin("")
    setError("")
    onClose()
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" onClick={close}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="nsfw-pin-title"
        className="w-full max-w-sm rounded-[26px] bg-muninn-paper p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-muninn-coral" aria-hidden="true" />
          <h2 id="nsfw-pin-title" className="text-lg font-bold text-muninn-ink">{title}</h2>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!/^\d{4,6}$/.test(pin)) {
              setError("Le code fait 4 à 6 chiffres.")
              return
            }
            setBusy(true)
            const refused = await submit(pin)
            setBusy(false)
            if (refused) {
              setError(refused)
              setPin("")
              return
            }
            setPin("")
            setError("")
          }}
        >
          <input
            autoFocus
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            aria-label="Code"
            className="inset w-full rounded-2xl px-4 py-3 text-center font-mono text-2xl tracking-[0.5em] text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
          />
          {error ? <p role="alert" className="mt-3 text-sm text-muninn-coral">{error}</p> : null}
          <p className="mt-3 text-xs text-muninn-sub">Code oublié ? Réinitialise-le dans Réglages avec ton mot de passe.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={close} className="raised-sm h-10 rounded-full px-4 text-sm font-bold text-muninn-sub hover:text-muninn-ink">
              Annuler
            </button>
            <button
              type="submit"
              disabled={busy || pin.length < 4}
              className="flex h-10 items-center gap-1.5 rounded-full bg-muninn-teal px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Déverrouiller
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
