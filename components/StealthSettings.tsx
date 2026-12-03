"use client"

import { useState } from "react"
import { Toggle } from "@/components/CollectionSheet"
import { Segmented } from "@/components/Segmented"
import { useNsfw } from "@/lib/nsfw-context"

/**
 * Réglages → Contenu NSFW → Mode furtif: Échap ×3 and the neutral tab title
 * (components/StealthGuard.tsx). The phone has its own panic gesture.
 */
export function StealthSettings() {
  const { nsfwEscape, nsfwPanicPage, nsfwNeutralUrl, nsfwStealth, saveStealth, ready } = useNsfw()
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState("")

  async function save(patch: Parameters<typeof saveStealth>[0]) {
    setError("")
    const refused = await saveStealth(patch)
    if (refused) setError(refused)
    return !refused
  }

  if (!ready) return null
  const shownUrl = url ?? nsfwNeutralUrl

  return (
    <div className="mt-5">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Mode furtif</p>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-muninn-ink">Échap ×3</p>
          <p className="text-xs text-muninn-sub">
            Trois appuis sur Échap en moins d&apos;une seconde : tout passe en Masqué, ici et sur le téléphone, l&apos;écran
            se vide et l&apos;onglet est remplacé.
          </p>
        </div>
        <Toggle value={nsfwEscape} onChange={(v) => void save({ nsfwEscape: v })} label="Échap trois fois masque tout" />
      </div>

      {nsfwEscape ? (
        <div className="mt-3">
          <p className="mb-2 text-xs text-muninn-sub">Ensuite, afficher</p>
          <Segmented
            label="Après Échap ×3"
            value={nsfwPanicPage}
            onChange={(v) => void save({ nsfwPanicPage: v })}
            options={[
              { key: "home", label: "L'accueil masqué" },
              { key: "neutral", label: "Une page anodine" },
            ]}
          />
          {nsfwPanicPage === "neutral" ? (
            <form
              className="mt-2 flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault()
                if (await save({ nsfwNeutralUrl: shownUrl })) setUrl(null)
              }}
            >
              <input
                type="url"
                value={shownUrl}
                onChange={(e) => setUrl(e.target.value)}
                aria-label="Adresse de la page anodine"
                className="inset min-w-0 flex-1 rounded-2xl px-4 py-2 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
              />
              <button type="submit" disabled={url === null} className="raised-sm h-10 rounded-full px-4 text-xs font-bold text-muninn-ink disabled:opacity-40">
                Enregistrer
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-muninn-ink">Titre d&apos;onglet neutre</p>
          <p className="text-xs text-muninn-sub">L&apos;onglet s&apos;appelle toujours « Muninn », quelle que soit la page ouverte.</p>
        </div>
        <Toggle value={nsfwStealth} onChange={(v) => void save({ nsfwStealth: v })} label="Titre d'onglet neutre" />
      </div>
      {error ? <p role="alert" className="mt-2 text-xs text-muninn-coral">{error}</p> : null}
      <p className="mt-3 text-xs text-muninn-ink/40">
        La page ouverte ne reste pas comme « page précédente » : Retour ne la ramène pas. Les pages plus anciennes de
        l&apos;historique restent, mais s&apos;ouvrent masquées.
      </p>
    </div>
  )
}
