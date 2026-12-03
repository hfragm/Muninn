"use client"

import { TAG_COLORS, colorToClass } from "@/lib/utils"
import { Loader2, Pencil, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"
import { LoadError } from "@/components/LoadError"
import { PageHero } from "@/components/PaperHero"
import { fetchJson } from "@/lib/fetch-json"
import { TopTagsCard } from "@/components/HeroAsides"
import { PaperTitle } from "@/components/PaperTitle"

interface Tag { id: string; name: string; color: string; bookmarkCount?: number }

/**
 * The swatches are bare circles: the colour is their whole label, so a screen
 * reader announced four identical « bouton ». Keys are the stored values.
 */
const COLOR_NAMES: Record<string, string> = { green: "vert", coral: "corail", teal: "turquoise", orange: "orange" }

export default function TagsPage() {
  const [tags, setTags] = useState<Tag[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<Tag | null>(null)
  const [saving, setSaving] = useState(false)

  // setLoading(false) used to run only on success: a failed request left the spinner for ever.
  async function load() {
    try {
      const data = await fetchJson<Tag[]>("/api/tags?manage=1")
      setTags(Array.isArray(data) ? data : [])
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  async function handleSave() {
    if (!editing) return
    setSaving(true)
    await fetch(`/api/tags/${editing.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: editing.name, color: editing.color }),
    })
    await load()
    setEditing(null)
    setSaving(false)
  }

  async function handleDelete(id: string) {
    if (!confirm("Supprimer ce tag ?")) return
    await fetch(`/api/tags/${id}`, { method: "DELETE" })
    await load()
  }

  if (loading) return (
    <div className="flex h-64 items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muninn-ink/30" />
    </div>
  )

  if (failed) return (
    <LoadError className="h-full" message="Impossible de charger les tags." onRetry={() => { setLoading(true); load() }} />
  )

  return (
    <div className="h-full overflow-y-auto">
    {/* Desktop: the hero spans the page, the tags stay in their column below. */}
    <div className="hidden px-6 pt-6 md:block">
      <PageHero scene="citrus" kicker="Tes étiquettes" title="Tags" aside={tags.length ? <TopTagsCard tags={tags} /> : undefined} meta={`${tags.length} tag${tags.length > 1 ? "s" : ""}`} />
    </div>
    <div className="mx-auto max-w-2xl p-6 md:pt-0">
      <PaperTitle className="mb-6 md:hidden">Tags</PaperTitle>
      <div className="space-y-3">
        {tags.map((tag) => (
          <div key={tag.id} className="raised flex flex-wrap items-center gap-3 rounded-[22px] p-3">
            {editing?.id === tag.id ? (
              <>
                <input
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="inset h-9 min-w-0 flex-1 rounded-full px-4 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
                />
                <div className="flex gap-1" role="group" aria-label="Couleur du tag">
                  {TAG_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Couleur ${COLOR_NAMES[c] ?? c}`}
                      aria-pressed={editing.color === c}
                      onClick={() => setEditing({ ...editing, color: c })}
                      className={`h-5 w-5 rounded-full border-2 ${editing.color === c ? "border-muninn-ink" : "border-transparent"}`}
                      style={{ backgroundColor: `var(--color-muninn-${c})` }}
                    />
                  ))}
                </div>
                <button onClick={handleSave} disabled={saving} className="flex h-9 items-center rounded-full bg-muninn-teal px-4 text-xs font-bold text-white transition-transform active:scale-95 disabled:opacity-50">
                  {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : "Enregistrer"}
                </button>
                <button onClick={() => setEditing(null)} className="raised-sm h-9 rounded-full px-4 text-xs font-bold text-muninn-sub hover:text-muninn-ink">Annuler</button>
              </>
            ) : (
              <>
                <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${colorToClass(tag.color)}`}>
                  {tag.name}
                </span>
                <span className="ml-auto text-xs text-muninn-ink/40">{tag.bookmarkCount ?? 0} {(tag.bookmarkCount ?? 0) > 1 ? "plumes" : "plume"}</span>
                <button onClick={() => setEditing(tag)} aria-label={`Modifier ${tag.name}`} className="raised-sm flex h-8 w-8 items-center justify-center rounded-full">
                  <Pencil className="h-3.5 w-3.5 text-muninn-ink/50" />
                </button>
                <button onClick={() => handleDelete(tag.id)} aria-label={`Supprimer ${tag.name}`} className="raised-sm flex h-8 w-8 items-center justify-center rounded-full">
                  <Trash2 className="h-3.5 w-3.5 text-muninn-coral/70" />
                </button>
              </>
            )}
          </div>
        ))}
        {tags.length === 0 && <p className="text-center text-sm text-muninn-ink/40 py-12">Aucun tag pour l'instant. Ajoutes-en en enregistrant des plumes.</p>}
      </div>
    </div>
    </div>
  )
}
