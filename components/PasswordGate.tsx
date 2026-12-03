"use client"

import { KeyRound, LogOut } from "lucide-react"
import { signOut } from "next-auth/react"
import { useEffect, useState } from "react"
import { PasswordForm } from "./PasswordSettings"

/**
 * After an administrator set a temporary password (lib/password-reset.ts):
 * over everything, the account chooses its own before going on. The
 * temporary one is asked again as the current password. Signing out stays
 * possible.
 */
export function PasswordGate() {
  const [email, setEmail] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/account")
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => {
        if (a?.mustChangePassword) setEmail(a.email)
      })
      .catch(() => {})
  }, [])

  if (!email) return null
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-muninn-ink/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="password-gate-title">
      <div className="raised my-auto w-full max-w-md rounded-[28px] bg-muninn-paper p-6">
        <div className="mb-3 flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-muninn-teal" />
          <h2 id="password-gate-title" className="text-base font-bold text-muninn-ink">
            Choisis ton mot de passe
          </h2>
        </div>
        <p className="mb-4 text-sm leading-relaxed text-muninn-ink/80">
          Un administrateur t&apos;a donné un mot de passe temporaire. Avant de continuer, remplace-le par un mot de passe que toi seul connais.
        </p>
        <PasswordForm
          email={email}
          currentLabel="Mot de passe temporaire"
          submitLabel="Enregistrer et continuer"
          // Every screen reads the gates from the server: start again from it.
          onDone={() => window.location.reload()}
        />
        <button onClick={() => signOut({ callbackUrl: "/login" })} className="mt-4 inline-flex items-center gap-1.5 text-sm text-muninn-sub hover:text-muninn-ink">
          <LogOut className="h-4 w-4" /> Se déconnecter
        </button>
      </div>
    </div>
  )
}
