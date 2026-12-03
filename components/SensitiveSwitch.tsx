"use client"

import { useState } from "react"
import { ShieldAlert } from "lucide-react"
import { Toggle } from "@/components/CollectionSheet"
import { useNsfw } from "@/lib/nsfw-context"
import { matchingSite, suggestedSite } from "@/lib/nsfw-sites"

/**
 * « Sensible »: one plume marked sensitive on its own (bookmarks.nsfw), for the
 * plume page, the add form and the capture window.
 *
 * Under the switch, what the link already says:
 *   - on one of the account's sensitive sites: the plume is sensitive anyway;
 *   - on a known adult site (lib/nsfw-sites.ts, decided here, no request):
 *     « Marquer comme sensible ? », for this plume or for the whole site.
 *     A suggestion only, and the account can turn it off (Réglages).
 */
export function SensitiveSwitch({
  value,
  onChange,
  url,
  compact = false,
}: {
  value: boolean
  onChange: (v: boolean) => void
  /** The plume's link, for the site notes. */
  url?: string | null
  compact?: boolean
}) {
  const { nsfwSites, nsfwSuggest, setNsfwSites } = useNsfw()
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const ownSite = matchingSite(url, nsfwSites)
  const suggestion = nsfwSuggest && !value && !ownSite ? suggestedSite(url, nsfwSites) : null

  async function markSite(domain: string) {
    setAdding(true)
    try {
      const res = await fetch("/api/nsfw/sites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain }),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && Array.isArray(data?.sites)) setNsfwSites(data.sites.map((s: { domain: string }) => s.domain))
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className={compact ? "" : "raised-sm rounded-[18px] px-4 py-3"}>
      <div className="flex items-center gap-3">
        <ShieldAlert className="h-4 w-4 shrink-0 text-muninn-coral" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-muninn-ink">Sensible</p>
          <p className="text-xs text-muninn-sub">
            {ownSite
              ? `Sur ${ownSite}, un de tes sites sensibles : masquée ou voilée de toute façon.`
              : "Masquée ou voilée comme le contenu NSFW, quels que soient ses tags."}
          </p>
        </div>
        <Toggle value={value} onChange={onChange} label="Plume sensible" />
      </div>
      {suggestion && dismissed !== suggestion ? (
        <div role="status" className="mt-3 rounded-[14px] bg-muninn-coral/10 px-3 py-2.5 text-xs text-muninn-ink">
          <p>
            <span className="font-bold">{suggestion}</span> est un site pour adultes. Marquer comme sensible ?
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" onClick={() => onChange(true)} className="raised-sm h-8 rounded-full px-3 font-bold text-muninn-coral">
              Cette plume
            </button>
            <button
              type="button"
              disabled={adding}
              onClick={() => void markSite(suggestion)}
              className="raised-sm h-8 rounded-full px-3 font-bold text-muninn-coral disabled:opacity-50"
            >
              Tout le site
            </button>
            <button type="button" onClick={() => setDismissed(suggestion)} className="h-8 rounded-full px-3 font-semibold text-muninn-sub hover:text-muninn-ink">
              Non merci
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
