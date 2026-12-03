"use client"

import { useEffect, useState } from "react"
import { Globe, Loader2, Plus } from "lucide-react"
import { Toggle } from "@/components/CollectionSheet"
import { useNsfw } from "@/lib/nsfw-context"
import { ADULT_SITES } from "@/lib/nsfw-sites"

interface Site { domain: string; unicode: string }

/**
 * Réglages → Contenu NSFW → Sites sensibles: every plume whose link is on one
 * of these sites (or a subdomain) is sensitive, whatever its tags
 * (lib/nsfw-sites.ts, lib/nsfw.ts). Below, the switch for the « Marquer comme
 * sensible ? » suggestion on known adult sites.
 */
export function SensitiveSites() {
  const { setNsfwSites, nsfwSuggest, setNsfwSuggest, ready } = useNsfw()
  const [sites, setSites] = useState<Site[] | null>(null)
  const [input, setInput] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    fetch("/api/nsfw/sites")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSites(Array.isArray(d?.sites) ? d.sites : []))
      .catch(() => setSites([]))
  }, [])

  async function send(method: "POST" | "DELETE", domain: string) {
    setBusy(true)
    setError("")
    try {
      const res = await fetch(method === "POST" ? "/api/nsfw/sites" : `/api/nsfw/sites?domain=${encodeURIComponent(domain)}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "POST" ? JSON.stringify({ domain }) : undefined,
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !Array.isArray(data?.sites)) {
        setError(data?.error ?? "Enregistrement impossible.")
        return
      }
      setSites(data.sites)
      setNsfwSites(data.sites.map((s: Site) => s.domain))
      if (method === "POST") setInput("")
    } catch {
      setError("Enregistrement impossible.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Sites sensibles</p>
      {sites === null ? (
        <div className="h-7 w-32 animate-pulse rounded-full bg-muninn-muted" />
      ) : sites.length === 0 ? (
        <p className="text-sm text-muninn-ink/40">Aucun site.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {sites.map((s) => (
            <button
              key={s.domain}
              onClick={() => void send("DELETE", s.domain)}
              disabled={busy}
              title={`Retirer ${s.unicode}`}
              className="flex items-center gap-1.5 rounded-full border border-muninn-coral/50 bg-muninn-coral/15 px-2.5 py-1 text-xs font-medium text-muninn-coral disabled:opacity-40"
            >
              <Globe className="h-3 w-3" />
              {s.unicode}
              <span className="text-[10px] font-bold">✕</span>
            </button>
          ))}
        </div>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (input.trim()) void send("POST", input.trim())
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="onlyfans.com"
          aria-label="Ajouter un site sensible"
          autoCapitalize="none"
          spellCheck={false}
          className="inset min-w-0 flex-1 rounded-2xl px-4 py-2 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Ajouter le site"
          className="raised-sm flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muninn-ink disabled:opacity-40"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        </button>
      </form>
      {error ? <p role="alert" className="mt-2 text-xs text-muninn-coral">{error}</p> : null}
      <p className="mt-3 text-xs text-muninn-ink/40">
        Toute plume dont le lien est sur ce site, ou un de ses sous-domaines, est sensible : masquée ou voilée
        comme le reste. « notonlyfans.com » n&apos;est pas « onlyfans.com ».
      </p>

      <div className="mt-4 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-muninn-ink">Suggérer pour les sites adultes</p>
          <p className="text-xs text-muninn-sub">
            À l&apos;ajout et à la capture, propose « Marquer comme sensible ? » pour {ADULT_SITES.length} sites connus et les
            domaines .xxx, .porn, .adult, .sex. Décidé sur ton appareil, sans rien demander à personne.
          </p>
        </div>
        {ready ? <Toggle value={nsfwSuggest} onChange={setNsfwSuggest} label="Suggérer de marquer les sites adultes" /> : null}
      </div>
    </div>
  )
}
