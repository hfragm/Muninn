"use client"

import { useToast } from "@/components/Toaster"
import { AnimatePresence, motion } from "framer-motion"
import { Clock, Loader2, Plus, ShieldAlert, Trash2 } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { iconText } from "@/components/ItemIcon"
import { LoadError } from "@/components/LoadError"
import { PageHero } from "@/components/PaperHero"
import { PaperTitle, SECTION_TITLE } from "@/components/PaperTitle"
import { fetchJson } from "@/lib/fetch-json"
import { useNsfw } from "@/lib/nsfw-context"

interface Tag { id: string; name: string; color: string; nsfw?: boolean }
interface CollectionItem { id: string; name: string; icon?: string | null; nsfw?: boolean }

interface Program {
  id: string
  name: string
  enabled: boolean
  includeCollections: string[]
  includeTags: string[]
  tagMatch: string
  excludeTags: string[]
  nsfwMode: string
  slideSeconds: number
  shuffle: boolean
  startHour: number | null
  endHour: number | null
  days: number[]
  position: number
  scheduleLabel?: string
  activeNow?: boolean
}

type Draft = Omit<Program, "id" | "scheduleLabel" | "activeNow">

const BLANK: Draft = {
  name: "", enabled: true,
  includeCollections: [], includeTags: [], tagMatch: "any", excludeTags: [],
  nsfwMode: "hide", slideSeconds: 20, shuffle: true,
  startHour: null, endHour: null, days: [], position: 0,
}

const DAY_LABELS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"]
const DURATIONS = [5, 10, 20, 30, 60, 120, 300]

export default function WallProgramsPage() {
  const { shownName } = useNsfw()
  const [programs, setPrograms] = useState<Program[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [collections, setCollections] = useState<CollectionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState<Draft>(BLANK)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const toast = useToast()

  const load = useCallback(async () => {
    try {
      // manage=1: the pickers must list NSFW tags and collections, otherwise a
      // programme can't be told to exclude something it can't see.
      // fetchJson raises on an { error } body, which used to read as « no programme ».
      const [p, t, c] = await Promise.all([
        fetchJson<Program[]>("/api/wall/programs"),
        fetchJson<Tag[]>("/api/tags?manage=1"),
        fetchJson<CollectionItem[]>("/api/collections?manage=1"),
      ])
      setPrograms(Array.isArray(p) ? p : [])
      setTags(Array.isArray(t) ? t : [])
      setCollections(Array.isArray(c) ? c : [])
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  type ListKey = "includeCollections" | "includeTags" | "excludeTags"
  function toggle(list: ListKey, value: string) {
    setDraft((d) => {
      const has = d[list].includes(value)
      const next = has ? d[list].filter((v) => v !== value) : [...d[list], value]
      if (list === "includeTags") {
        return { ...d, includeTags: next, excludeTags: d.excludeTags.filter((v) => v !== value) }
      }
      if (list === "excludeTags") {
        return { ...d, excludeTags: next, includeTags: d.includeTags.filter((v) => v !== value) }
      }
      return { ...d, [list]: next }
    })
  }

  function edit(p: Program) {
    setEditingId(p.id)
    setDraft({
      name: p.name, enabled: p.enabled,
      includeCollections: p.includeCollections ?? [],
      includeTags: p.includeTags ?? [],
      tagMatch: p.tagMatch ?? "any",
      excludeTags: p.excludeTags ?? [],
      nsfwMode: p.nsfwMode, slideSeconds: p.slideSeconds, shuffle: p.shuffle,
      startHour: p.startHour, endHour: p.endHour, days: p.days ?? [], position: p.position,
    })
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" })
  }

  function cancel() { setEditingId(null); setDraft(BLANK) }

  async function save() {
    if (!draft.name.trim()) { toast.error("Donne un nom à la programmation"); return }
    setSaving(true)
    try {
      const res = await fetch(editingId ? `/api/wall/programs/${editingId}` : "/api/wall/programs", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      })
      if (!res.ok) throw new Error((await res.json()).error ?? "Échec")
      toast.success(editingId ? "Programmation mise à jour" : "Programmation créée")
      cancel()
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Échec")
    } finally { setSaving(false) }
  }

  async function remove(id: string) {
    try {
      const res = await fetch(`/api/wall/programs/${id}`, { method: "DELETE" })
      // 404: already gone (deleted elsewhere), which is what was asked for.
      if (!res.ok && res.status !== 404) throw new Error()
      if (editingId === id) cancel()
      toast.success("Programmation supprimée")
      await load()
    } catch { toast.error("Suppression échouée") }
  }

  const collectionName = (id: string) => collections.find((c) => c.id === id)?.name ?? "?"

  return (
    <div className="h-full overflow-y-auto">
      {/* Desktop: the hero spans the page, the programmes stay in their column below. */}
      <div className="hidden px-6 pt-6 md:block">
        <PageHero
          scene="aurora"
          kicker="Le mur, selon l'heure"
          title="Programmes du mur"
          titleSize={60}
          meta={loading ? undefined : `${programs.length} programme${programs.length > 1 ? "s" : ""}`}
        />
      </div>
      <div className="mx-auto max-w-2xl p-6 space-y-5 md:pt-0">
        <div>
          <div className="mb-1 flex items-center gap-2 md:hidden">
            <PaperTitle size={36}>Programmes du mur</PaperTitle>
          </div>
          <p className="text-sm text-muninn-ink/50">
            Ce qu&apos;un écran projeté affiche, et quand. Indépendant des lentilles et de
            l&apos;interrupteur NSFW de l&apos;app : un écran dans une pièce ne doit pas changer
            parce que quelqu&apos;un a basculé un réglage ailleurs.
          </p>
          <Link href="/wall" className="mt-2 inline-block text-xs text-muninn-teal hover:underline">
            ← Retour au mur
          </Link>
        </div>

        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muninn-ink/30" /></div>
        ) : failed ? (
          <LoadError message="Impossible de charger les programmes." onRetry={() => { setLoading(true); load() }} />
        ) : programs.length > 0 && (
          <div className="space-y-3">
            <AnimatePresence initial={false}>
              {programs.map((p) => (
                <motion.div
                  key={p.id}
                  layout
                  exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                  className={`raised overflow-hidden rounded-[22px] px-4 py-3 ${
                    p.activeNow ? "ring-2 ring-inset ring-muninn-teal/60" : ""
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate text-sm font-medium text-muninn-ink">
                        {p.name}
                        {p.activeNow && (
                          <span className="rounded-full bg-muninn-teal/15 px-2 py-0.5 text-2xs font-semibold text-muninn-teal">
                            en cours
                          </span>
                        )}
                        {!p.enabled && (
                          <span className="rounded-full bg-muninn-muted px-2 py-0.5 text-2xs text-muninn-ink/40">
                            désactivée
                          </span>
                        )}
                      </p>
                      <p className="truncate text-[11px] text-muninn-ink/40">
                        {p.scheduleLabel} · {p.slideSeconds}s
                        {p.includeCollections.length > 0 &&
                          ` · ${p.includeCollections.map(collectionName).join(", ")}`}
                        {p.includeTags.length > 0 &&
                          ` · ${p.tagMatch === "all" ? "tous" : "un de"} ${p.includeTags.join(", ")}`}
                        {p.excludeTags.length > 0 && ` · sauf ${p.excludeTags.join(", ")}`}
                        {p.nsfwMode === "show" ? " · NSFW autorisé" : " · NSFW masqué"}
                      </p>
                    </div>
                    <button onClick={() => edit(p)} className="raised-sm h-9 shrink-0 rounded-full px-4 text-xs font-bold text-muninn-ink">
                      Éditer
                    </button>
                    <button onClick={() => remove(p.id)} aria-label={`Supprimer ${p.name}`} className="raised-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muninn-coral">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Editor */}
        <section className="raised rounded-[28px] p-5 space-y-4">
          <PaperTitle as="h2" size={SECTION_TITLE}>
            {editingId ? "Modifier la programmation" : "Nouvelle programmation"}
          </PaperTitle>

          <div>
            <label className="mb-1 block text-xs font-medium text-muninn-ink/60">Nom</label>
            <input
              value={draft.name}
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              placeholder="Art, journée"
              className="inset w-full rounded-2xl px-4 py-2.5 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
            />
          </div>

          {collections.length > 0 && (
            <Picker
              label="Collections projetées"
              hint="Vide = toute la bibliothèque."
              items={collections.map((c) => ({ id: c.id, label: shownName("collection", c) === c.name ? `${iconText(c.icon)} ${c.name}`.trim() : "🔒 Collection voilée", value: c.id }))}
              selected={draft.includeCollections}
              accent="teal"
              onToggle={(v) => toggle("includeCollections", v)}
            />
          )}

          {tags.length > 0 && (
            <>
              <div>
                <Picker
                  label="Exiger ces tags"
                  hint="Vide = pas d'exigence."
                  items={tags.map((t) => ({ id: t.id, label: shownName("tag", t), value: t.name }))}
                  selected={draft.includeTags}
                  accent="teal"
                  onToggle={(v) => toggle("includeTags", v)}
                />
                {/* Only meaningful past one tag, so it stays out of the way until then. */}
                {draft.includeTags.length > 1 && (
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {([["any", "au moins un"], ["all", "tous"]] as const).map(([v, label]) => (
                      <button
                        key={v}
                        onClick={() => setDraft((d) => ({ ...d, tagMatch: v }))}
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium transition-colors ${
                          draft.tagMatch === v
                            ? "bg-muninn-ink text-muninn-paper"
                            : "raised-sm text-muninn-ink/50 hover:text-muninn-ink"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                    <span className="text-[10px] text-muninn-ink/35">
                      {draft.tagMatch === "all"
                        ? `porte les ${draft.includeTags.length} tags`
                        : "porte au moins un des tags"}
                    </span>
                  </div>
                )}
              </div>
              <Picker
                label="Exclure ces tags"
                hint="En plus de la règle NSFW ci-dessous."
                items={tags.map((t) => ({ id: t.id, label: shownName("tag", t), value: t.name }))}
                selected={draft.excludeTags}
                accent="coral"
                onToggle={(v) => toggle("excludeTags", v)}
              />
            </>
          )}

          {/* NSFW */}
          <div className="inset rounded-[22px] p-4">
            <div className="mb-2 flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-muninn-coral" />
              <span className="text-xs font-medium text-muninn-ink/60">Contenu NSFW</span>
            </div>
            <div className="flex gap-2">
              {[
                { v: "hide", label: "Masquer" },
                { v: "show", label: "Autoriser" },
              ].map(({ v, label }) => (
                <button
                  key={v}
                  onClick={() => setDraft((d) => ({ ...d, nsfwMode: v }))}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                    draft.nsfwMode === v
                      ? v === "show"
                        ? "bg-muninn-coral/15 text-muninn-coral"
                        : "bg-muninn-green/15 text-muninn-green"
                      : "raised-sm text-muninn-ink/50 hover:text-muninn-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-snug text-muninn-ink/40">
              Appliqué en base, jamais côté écran, et sans consulter l&apos;interrupteur NSFW
              de l&apos;app. « Masquer » retire tout ce qui porte un tag NSFW ou appartient à
              une collection NSFW : un paysage sans tag passe, un nu tagué non.
            </p>
          </div>

          {/* Duration */}
          <div>
            <label className="mb-1 block text-xs font-medium text-muninn-ink/60">Durée par image</label>
            <div className="flex flex-wrap gap-1.5">
              {DURATIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => setDraft((d) => ({ ...d, slideSeconds: s }))}
                  className={`rounded-full px-3 py-1 font-mono text-xs transition-colors ${
                    draft.slideSeconds === s
                      ? "bg-muninn-ink text-muninn-paper"
                      : "raised-sm text-muninn-ink/60 hover:text-muninn-ink"
                  }`}
                >
                  {s < 60 ? `${s}s` : `${s / 60}min`}
                </button>
              ))}
            </div>
            <label className="mt-2 flex items-center gap-2 text-xs text-muninn-ink/60">
              <input
                type="checkbox"
                checked={draft.shuffle}
                onChange={(e) => setDraft((d) => ({ ...d, shuffle: e.target.checked }))}
                className="accent-muninn-teal"
              />
              Ordre aléatoire
            </label>
          </div>

          {/* Schedule */}
          <div className="inset rounded-[22px] p-4">
            <div className="mb-2 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-muninn-ink/40" />
              <span className="text-xs font-medium text-muninn-ink/60">Plage horaire</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(["startHour", "endHour"] as const).map((k, i) => (
                <span key={k} className="flex items-center gap-2">
                  {i === 1 && <span className="text-xs text-muninn-ink/35">jusqu&apos;à</span>}
                  <select
                    value={draft[k] ?? ""}
                    onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value === "" ? null : Number(e.target.value) }))}
                    className="inset h-9 rounded-full px-3 font-mono text-xs text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
                  >
                    <option value="">-</option>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>{String(h).padStart(2, "0")}h</option>
                    ))}
                  </select>
                </span>
              ))}
              {draft.startHour != null && draft.endHour != null && (
                <button
                  onClick={() => setDraft((d) => ({ ...d, startHour: null, endHour: null, days: [] }))}
                  className="text-[10px] text-muninn-ink/35 hover:text-muninn-coral"
                >
                  effacer
                </button>
              )}
            </div>

            {draft.startHour != null && draft.endHour != null && (
              <>
                <div className="mt-2 flex flex-wrap gap-1">
                  {DAY_LABELS.map((label, day) => (
                    <button
                      key={day}
                      onClick={() => setDraft((d) => ({
                        ...d,
                        days: d.days.includes(day) ? d.days.filter((x) => x !== day) : [...d.days, day].sort(),
                      }))}
                      className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                        draft.days.includes(day)
                          ? "bg-muninn-ink text-muninn-paper"
                          : "raised-sm text-muninn-ink/50 hover:text-muninn-ink"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {draft.startHour > draft.endHour && (
                  <p className="mt-1.5 text-[10px] text-muninn-ink/40">Cette plage traverse minuit.</p>
                )}
              </>
            )}

            <p className="mt-2 text-[10px] leading-snug text-muninn-ink/40">
              Sans plage, la programmation sert de repli quand aucune autre ne correspond :
              l&apos;écran n&apos;est jamais vide entre deux créneaux. En cas de chevauchement,
              la première de la liste gagne.
            </p>
          </div>

          <label className="flex items-center gap-2 text-xs text-muninn-ink/60">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft((d) => ({ ...d, enabled: e.target.checked }))}
              className="accent-muninn-teal"
            />
            Activée
          </label>

          <div className="flex gap-2">
            <button
              onClick={save}
              disabled={saving}
              className="flex h-10 items-center gap-1.5 rounded-full bg-muninn-teal px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {editingId ? "Enregistrer" : "Créer"}
            </button>
            {editingId && (
              <button onClick={cancel} className="raised-sm h-10 rounded-full px-4 text-sm font-bold text-muninn-sub hover:text-muninn-ink">
                Annuler
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

/** Past this many entries a flat chip list stops being usable, so it gets a filter. */
const SEARCH_THRESHOLD = 12

function Picker({
  label, hint, items, selected, accent, onToggle,
}: {
  label: string
  hint: string
  items: { id: string; label: string; value: string }[]
  selected: string[]
  accent: "teal" | "coral"
  onToggle: (value: string) => void
}) {
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()

  // Selected entries always stay visible, otherwise filtering hides what you
  // just picked and there is no way to unpick it.
  const shown = q
    ? items.filter((it) => it.label.toLowerCase().includes(q) || selected.includes(it.value))
    : items

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-muninn-ink/60">{label}</label>
        {items.length > SEARCH_THRESHOLD && (
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Filtrer ${items.length}…`}
            className="inset h-7 w-32 rounded-full px-3 text-[11px] text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
          />
        )}
      </div>
      <div className={`flex flex-wrap gap-1.5 ${items.length > SEARCH_THRESHOLD ? "-mx-2 max-h-36 overflow-y-auto px-2 py-1.5" : ""}`}>
        {shown.map((it) => {
          const on = selected.includes(it.value)
          return (
            <button
              key={it.id}
              onClick={() => onToggle(it.value)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-all ${
                on
                  ? accent === "teal"
                    ? "border-muninn-teal bg-muninn-teal/15 text-muninn-teal"
                    : "border-muninn-coral bg-muninn-coral/15 text-muninn-coral"
                  : "border-transparent raised-sm text-muninn-ink/50 hover:text-muninn-ink"
              }`}
            >
              {it.label}
            </button>
          )
        })}
      </div>
      <p className="mt-1 text-[10px] text-muninn-ink/35">
        {hint}
        {selected.length > 0 && ` · ${selected.length} sélectionné${selected.length > 1 ? "s" : ""}`}
      </p>
    </div>
  )
}
