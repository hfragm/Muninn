"use client"

import { Copy, KeyRound, Loader2, Search } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { PaperTitle, SECTION_TITLE } from "./PaperTitle"
import { useToast } from "./Toaster"
import { longDate } from "@/lib/billing-client"

interface Found {
  id: string
  username: string
  email: string
  role: "admin" | "user"
  displayName: string | null
  mustChangePassword: boolean
  restricted: boolean
}

interface Entry {
  id: string
  at: string
  kind: "password_changed" | "password_reset"
  username: string
  actor: string | null
  byOwner: boolean
}

/**
 * Modération → Mots de passe (administrators): Muninn sends no e-mail, so a
 * forgotten password comes back through here. Find the account, set a
 * temporary password (shown once, to pass on by a channel you trust), and
 * the account is signed out everywhere and asked for a new one at its next
 * sign-in. Below, the journal of resets and changes.
 */
export function PasswordResets({ selfId }: { selfId: string }) {
  const toast = useToast()
  const [query, setQuery] = useState("")
  const [found, setFound] = useState<Found[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [issued, setIssued] = useState<{ username: string; password: string } | null>(null)
  const [journal, setJournal] = useState<Entry[] | null>(null)

  const loadJournal = useCallback(
    () =>
      fetch("/api/admin/accounts?view=log")
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => setJournal(Array.isArray(d) ? d : []))
        .catch(() => setJournal([])),
    []
  )
  useEffect(() => {
    void loadJournal()
  }, [loadJournal])

  async function search(e: React.FormEvent) {
    e.preventDefault()
    if (query.trim().length < 2) return
    setSearching(true)
    const res = await fetch(`/api/admin/accounts?q=${encodeURIComponent(query.trim())}`).catch(() => null)
    const data = await res?.json().catch(() => null)
    setFound(Array.isArray(data) ? data : [])
    setSearching(false)
  }

  async function reset(account: Found) {
    setBusy(true)
    const res = await fetch("/api/admin/password-reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: account.id }),
    }).catch(() => null)
    const data = await res?.json().catch(() => null)
    setBusy(false)
    setConfirming(null)
    if (!res?.ok || !data?.temporaryPassword) {
      toast.error(data?.error ?? "Réinitialisation impossible")
      return
    }
    setIssued({ username: data.username, password: data.temporaryPassword })
    setFound((all) => all?.map((f) => (f.id === account.id ? { ...f, mustChangePassword: true } : f)) ?? null)
    void loadJournal()
  }

  return (
    <section className="raised rounded-[28px] p-5" aria-label="Mots de passe">
      <PaperTitle as="h2" size={SECTION_TITLE} className="mb-2">Mots de passe</PaperTitle>
      <p className="mb-3 text-xs text-muninn-sub">
        Muninn n&apos;envoie pas d&apos;e-mail : quand quelqu&apos;un a oublié son mot de passe, définis-lui ici un mot de passe temporaire et transmets-le par un moyen sûr.
        Ses sessions sont toutes déconnectées, et il devra choisir un nouveau mot de passe à sa prochaine connexion.
      </p>

      <form onSubmit={search} className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nom d'utilisateur ou e-mail"
          aria-label="Chercher un compte"
          className="inset h-10 min-w-0 flex-1 rounded-full px-4 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
        />
        <button type="submit" disabled={searching || query.trim().length < 2} className="raised-sm flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-bold text-muninn-teal disabled:opacity-50">
          {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Chercher
        </button>
      </form>

      {issued && (
        <div className="inset mt-4 rounded-[18px] p-4 text-sm" role="status">
          <p className="font-bold text-muninn-ink">Mot de passe temporaire de @{issued.username}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded-xl bg-muninn-muted px-3 py-1.5 font-mono text-base tracking-wider text-muninn-ink" data-testid="temporary-password">
              {issued.password}
            </code>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(issued.password).then(() => toast.success("Copié"), () => toast.error("Copie impossible"))}
              className="raised-sm flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muninn-teal"
            >
              <Copy className="h-3.5 w-3.5" /> Copier
            </button>
          </div>
          <p className="mt-2 text-xs text-muninn-sub">Il ne sera plus affiché. Transmets-le à la personne : elle choisira le sien en se connectant.</p>
          <button type="button" onClick={() => setIssued(null)} className="mt-2 text-xs font-bold text-muninn-sub hover:text-muninn-ink">
            Masquer
          </button>
        </div>
      )}

      {found && (
        <ul className="mt-4 space-y-2">
          {found.length === 0 && <li className="text-sm text-muninn-sub">Aucun compte ne correspond.</li>}
          {found.map((f) => (
            <li key={f.id} className="inset rounded-[18px] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm text-muninn-ink">@{f.username}</span>
                <span className="min-w-0 truncate text-xs text-muninn-sub">{f.email}</span>
                {f.role === "admin" && <span className="rounded-full bg-muninn-teal/15 px-2 py-0.5 text-[11px] font-bold text-muninn-teal">administrateur</span>}
                {f.mustChangePassword && <span className="rounded-full bg-muninn-coral/15 px-2 py-0.5 text-[11px] font-bold text-muninn-coral">mot de passe temporaire</span>}
                {f.restricted && <span className="rounded-full bg-muninn-ink/10 px-2 py-0.5 text-[11px] font-bold text-muninn-sub">suspendu ou banni</span>}
                {f.id === selfId ? (
                  <span className="ml-auto text-xs text-muninn-sub">C&apos;est toi : Réglages → Mot de passe</span>
                ) : confirming === f.id ? (
                  <span className="ml-auto flex items-center gap-2">
                    <button type="button" onClick={() => void reset(f)} disabled={busy} className="flex h-8 items-center gap-1.5 rounded-full bg-muninn-coral px-3 text-xs font-bold text-white disabled:opacity-50">
                      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Confirmer
                    </button>
                    <button type="button" onClick={() => setConfirming(null)} className="h-8 rounded-full px-2 text-xs font-bold text-muninn-sub hover:text-muninn-ink">
                      Annuler
                    </button>
                  </span>
                ) : (
                  <button type="button" onClick={() => setConfirming(f.id)} className="raised-sm ml-auto flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muninn-coral">
                    <KeyRound className="h-3.5 w-3.5" /> Mot de passe temporaire
                  </button>
                )}
              </div>
              {confirming === f.id && (
                <p className="mt-2 text-xs text-muninn-ink/75">
                  Son mot de passe actuel cessera de marcher, et toutes ses sessions (site, app, extension) seront déconnectées. L&apos;action est journalisée.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Journal</p>
      {journal === null ? (
        <div className="h-10 animate-pulse rounded-xl bg-muninn-muted" />
      ) : journal.length === 0 ? (
        <p className="text-sm text-muninn-sub">Aucun changement de mot de passe pour l&apos;instant.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {journal.slice(0, 20).map((j) => (
            <li key={j.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-mono text-[11px] text-muninn-sub">{longDate(j.at)}</span>
              <span className="text-muninn-ink">
                {j.kind === "password_reset" ? (
                  <>
                    @{j.actor ?? "?"} a défini un mot de passe temporaire pour <b>@{j.username}</b>
                  </>
                ) : (
                  <>
                    <b>@{j.username}</b> a changé son mot de passe
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
