"use client"

import { Download, FileText, Loader2, LogOut, Trash2 } from "lucide-react"
import { signOut } from "next-auth/react"
import { useEffect, useState } from "react"

interface Terms {
  required: boolean
  version: string
  accepted: string | null
  changes: string[]
  pages: { slug: string; title: string }[]
}

/**
 * The terms to accept again (hosted service only): shown over everything
 * once the CGU, the CGV or the privacy policy changed, until the new
 * version is accepted. Nothing else can be used meanwhile, except what the
 * account is always owed: signing out, downloading its data, and deleting
 * itself (with its password, as in the settings).
 */
export function TermsGate() {
  const [terms, setTerms] = useState<Terms | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [deleting, setDeleting] = useState(false)
  const [password, setPassword] = useState("")

  useEffect(() => {
    fetch("/api/account")
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => {
        if (a?.terms?.required) setTerms(a.terms)
      })
      .catch(() => {})
  }, [])

  if (!terms) return null

  async function accept() {
    setBusy(true)
    setError("")
    const res = await fetch("/api/account/terms", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ version: terms!.version }),
    }).catch(() => null)
    if (!res?.ok) {
      setError(res?.status === 409 ? "Les conditions viennent de changer : la page se recharge." : "Enregistrement impossible, réessaie.")
      setBusy(false)
      if (res?.status === 409) setTimeout(() => window.location.reload(), 1500)
      return
    }
    // Every screen reads the gates from the server: start again from it.
    window.location.reload()
  }

  async function remove() {
    if (!confirm("Supprimer définitivement ton compte et tout son contenu ?")) return
    setBusy(true)
    setError("")
    const res = await fetch("/api/account", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    }).catch(() => null)
    const data = await res?.json().catch(() => null)
    if (!res?.ok) {
      setError(data?.error ?? "Suppression impossible.")
      setBusy(false)
      return
    }
    await signOut({ callbackUrl: "/login" })
  }

  const first = !terms.accepted
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center overflow-y-auto bg-muninn-ink/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="terms-title">
      <div className="raised my-auto w-full max-w-lg rounded-[28px] bg-muninn-paper p-6">
        <div className="mb-3 flex items-center gap-2">
          <FileText className="h-5 w-5 text-muninn-teal" />
          <h2 id="terms-title" className="text-base font-bold text-muninn-ink">
            {first ? "Conditions à accepter" : "Les conditions ont changé"}
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-muninn-ink/80">
          {first
            ? "Pour continuer à utiliser Muninn, lis et accepte les conditions d'utilisation, les conditions de vente et la politique de confidentialité."
            : "Une nouvelle version des conditions est en vigueur. Pour continuer à utiliser Muninn, relis-les et accepte-les."}
        </p>
        {terms.changes.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muninn-ink/80">
            {terms.changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {terms.pages.map((p) => (
            <a key={p.slug} href={`/legal/${p.slug}`} target="_blank" rel="noopener" className="raised-sm rounded-full px-4 py-2 text-xs font-bold text-muninn-teal">
              {p.title}
            </a>
          ))}
        </div>

        {error && <p className="mt-3 text-xs text-muninn-coral">{error}</p>}

        <button
          onClick={() => void accept()}
          disabled={busy}
          className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-[16px] bg-muninn-teal px-5 text-sm font-bold text-white disabled:opacity-40"
        >
          {busy && !deleting && <Loader2 className="h-4 w-4 animate-spin" />}
          J&apos;accepte les conditions d&apos;utilisation, les conditions de vente et la politique de confidentialité
        </button>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muninn-sub">
          <button onClick={() => signOut({ callbackUrl: "/login" })} className="inline-flex items-center gap-1.5 hover:text-muninn-ink">
            <LogOut className="h-4 w-4" /> Se déconnecter
          </button>
          <a href="/api/account/export" className="inline-flex items-center gap-1.5 hover:text-muninn-ink">
            <Download className="h-4 w-4" /> Télécharger mes données
          </a>
          <button onClick={() => setDeleting((v) => !v)} className="inline-flex items-center gap-1.5 hover:text-muninn-coral">
            <Trash2 className="h-4 w-4" /> Supprimer mon compte
          </button>
        </div>
        {deleting && (
          <div className="inset mt-3 flex flex-wrap items-center gap-2 rounded-[18px] p-2.5">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mot de passe"
              autoComplete="current-password"
              aria-label="Mot de passe"
              className="raised-sm h-9 min-w-0 flex-1 rounded-full bg-muninn-paper px-4 text-sm text-muninn-ink focus:outline-none"
            />
            <button
              onClick={() => void remove()}
              disabled={busy || !password}
              className="h-9 rounded-full bg-muninn-coral px-4 text-xs font-bold text-white disabled:opacity-40"
            >
              Supprimer définitivement
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
