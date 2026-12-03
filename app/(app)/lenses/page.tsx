"use client"

import { useToast } from "@/components/Toaster"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronDown, Clock, Loader2, Lock, Plus, Trash2 } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { IconPicker } from "@/components/IconPicker"
import { ItemIcon } from "@/components/ItemIcon"
import { LoadError } from "@/components/LoadError"
import { PageHero } from "@/components/PaperHero"
import { PaperTitle, SECTION_TITLE } from "@/components/PaperTitle"
import { Segmented } from "@/components/Segmented"
import { LENS_PRESETS } from "@/lib/lens-presets"
import { fetchJson } from "@/lib/fetch-json"
import { useNsfw } from "@/lib/nsfw-context"

interface Tag { id: string; name: string; color: string; nsfw?: boolean }
interface CollectionItem { id: string; name: string; icon?: string | null; nsfw?: boolean }
interface Lens {
  id: string
  name: string
  icon?: string | null
  includeTags: string[]
  excludeTags: string[]
  includeCollections: string[]
  excludeCollections: string[]
  startHour?: number | null
  endHour?: number | null
  days: number[]
  nsfwOverride?: string | null
  sort: string
  theme?: string | null
}

type Draft = Omit<Lens, "id">

const BLANK: Draft = {
  name: "", icon: "", includeTags: [], excludeTags: [],
  includeCollections: [], excludeCollections: [],
  startHour: null, endHour: null, days: [], nsfwOverride: null,
  sort: "createdAt", theme: null,
}

/** Segmented takes strings only: « auto » stands for null (follow the global setting). */
const AUTO = "auto"
const NSFW_OPTIONS = [
  { key: AUTO, label: "Comme réglé" },
  { key: "hide", label: "Toujours masqué" },
  { key: "show", label: "Toujours visible" },
]
const SORT_OPTIONS = [
  { key: "createdAt", label: "Plus récentes" },
  { key: "title", label: "Titre A à Z" },
]
const THEME_OPTIONS = [
  { key: AUTO, label: "Comme réglé" },
  { key: "light", label: "Clair" },
  { key: "dark", label: "Sombre" },
]
const LABEL = "mb-2 block text-xs font-bold uppercase tracking-wider text-muninn-sub"
const HINT = "mt-1.5 text-xs leading-snug text-muninn-sub"
const DAY_LABELS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"]

/** Mirrors describeSchedule() in lib/lenses.ts. */
function scheduleLabel(l: { startHour?: number | null; endHour?: number | null; days?: number[] }) {
  if (l.startHour == null || l.endHour == null) return null
  const hh = (h: number) => `${String(h).padStart(2, "0")}h`
  const when = `${hh(l.startHour)}-${hh(l.endHour)}`
  const days = l.days ?? []
  return days.length === 0 ? when : `${when} · ${days.map((d) => DAY_LABELS[d]).join(" ")}`
}

export default function LensesPage() {
  const { shownName } = useNsfw()
  const [lenses, setLenses] = useState<Lens[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [collections, setCollections] = useState<CollectionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState<Draft>(BLANK)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [picking, setPicking] = useState(false)
  const toast = useToast()

  const load = useCallback(async () => {
    try {
      // fetchJson raises on an { error } body, which used to read as « no lenses ».
      const [lensData, tagData, colData] = await Promise.all([
        fetchJson<{ lenses?: Lens[] }>("/api/lenses"),
        fetchJson<Tag[]>("/api/tags?manage=1"),
        fetchJson<CollectionItem[]>("/api/collections?manage=1"),
      ])
      setLenses(Array.isArray(lensData.lenses) ? lensData.lenses : [])
      setTags(Array.isArray(tagData) ? tagData : [])
      setCollections(Array.isArray(colData) ? colData : [])
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  type ListKey = "includeTags" | "excludeTags" | "includeCollections" | "excludeCollections"
  const OPPOSITE: Record<ListKey, ListKey> = {
    includeTags: "excludeTags",
    excludeTags: "includeTags",
    includeCollections: "excludeCollections",
    excludeCollections: "includeCollections",
  }

  function toggle(list: ListKey, value: string) {
    setDraft((d) => {
      const has = d[list].includes(value)
      const next = has ? d[list].filter((n) => n !== value) : [...d[list], value]
      // Nothing can be both required and forbidden: adding to one drops the other.
      const other = OPPOSITE[list]
      return { ...d, [list]: next, [other]: d[other].filter((n) => n !== value) }
    })
  }

  function toggleDay(day: number) {
    setDraft((d) => ({
      ...d,
      days: d.days.includes(day) ? d.days.filter((x) => x !== day) : [...d.days, day].sort(),
    }))
  }

  function edit(lens: Lens) {
    setEditingId(lens.id)
    setDraft({
      name: lens.name,
      icon: lens.icon ?? "",
      includeTags: lens.includeTags ?? [],
      excludeTags: lens.excludeTags ?? [],
      includeCollections: lens.includeCollections ?? [],
      excludeCollections: lens.excludeCollections ?? [],
      startHour: lens.startHour ?? null,
      endHour: lens.endHour ?? null,
      days: lens.days ?? [],
      nsfwOverride: lens.nsfwOverride ?? null,
      sort: lens.sort,
      theme: lens.theme ?? null,
    })
  }

  function cancel() {
    setEditingId(null)
    setDraft(BLANK)
  }

  async function save() {
    if (!draft.name.trim()) { toast.error("Donne un nom à la lentille"); return }
    setSaving(true)
    try {
      const res = await fetch(editingId ? `/api/lenses/${editingId}` : "/api/lenses", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "Échec")
      toast.success(editingId ? "Lentille mise à jour" : "Lentille créée")
      cancel()
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Échec")
    } finally {
      setSaving(false)
    }
  }

  async function remove(lens: { id: string; name: string }) {
    if (!confirm(`Supprimer la lentille « ${lens.name} » ?`)) return
    const id = lens.id
    try {
      const res = await fetch(`/api/lenses/${id}`, { method: "DELETE" })
      if (!res.ok) throw new Error()
      if (editingId === id) cancel()
      toast.success("Lentille supprimée")
      await load()
    } catch {
      toast.error("Suppression échouée")
    }
  }


  const timed = draft.startHour != null && draft.endHour != null
  const collectionChoices = collections.map((c) => {
    const veiled = shownName("collection", c) !== c.name
    return {
      id: c.id,
      value: c.id,
      name: veiled ? "Collection voilée" : c.name,
      icon: veiled ? <Lock className="h-3.5 w-3.5" /> : <ItemIcon icon={c.icon} fallback="📁" />,
    }
  })
  const tagChoices = tags.map((t) => ({ id: t.id, value: t.name, name: `#${shownName("tag", t)}` }))

  return (
    <div className="h-full overflow-y-auto">
      {/* Desktop: the hero spans the page, the lenses stay in their column below. */}
      <div className="hidden px-6 pt-6 md:block">
        <PageHero
          scene="lagoon"
          kicker="Tes façons de regarder"
          title="Lentilles"
          titleSize={72}
          meta={loading ? undefined : `${lenses.length} lentille${lenses.length > 1 ? "s" : ""}`}
        />
      </div>
      <div className="mx-auto max-w-2xl space-y-5 px-4 py-6 sm:p-6 md:pt-0">
        <div>
          <div className="mb-1 flex items-center gap-2 md:hidden">
            <PaperTitle>Lentilles</PaperTitle>
          </div>
          <p className="text-sm text-muninn-sub">
            Un contexte de consultation nommé : des tags, des collections, et
            éventuellement une plage horaire. Activer une lentille change ce que toute
            l&apos;app affiche. Avec une plage, elle s&apos;active toute seule aux heures
            définies, et peut verrouiller le filtre NSFW pendant ce créneau.
          </p>
        </div>

        {/* Existing */}
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-muninn-ink/30" />
          </div>
        ) : failed ? (
          <LoadError message="Impossible de charger tes lentilles." onRetry={() => { setLoading(true); load() }} />
        ) : lenses.length > 0 && (
          <div className="space-y-2.5">
            <AnimatePresence initial={false}>
              {lenses.map((l) => (
                <motion.div
                  key={l.id}
                  layout
                  exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                  className={`raised flex items-center gap-3 rounded-[22px] px-3 py-2.5 ${editingId === l.id ? "ring-2 ring-muninn-teal" : ""}`}
                >
                  <span className="raised-sm flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] text-lg text-muninn-ink">
                    <ItemIcon icon={l.icon} fallback="👓" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-muninn-ink">{l.name}</p>
                    <p className="truncate text-[11px] text-muninn-sub">
                      {/* Tag names go through shownName: a sensitive one reads « Tag voilé » outside Visible. */}
                      {l.includeTags.length > 0 && `garde : ${l.includeTags.map((n) => shownName("tag", { name: n })).join(", ")}`}
                      {l.includeTags.length > 0 && l.excludeTags.length > 0 && " · "}
                      {l.excludeTags.length > 0 && `masque : ${l.excludeTags.map((n) => shownName("tag", { name: n })).join(", ")}`}
                      {l.includeTags.length === 0 && l.excludeTags.length === 0 && "aucun filtre de tag"}
                      {l.theme && ` · thème ${l.theme === "dark" ? "sombre" : "clair"}`}
                      {scheduleLabel(l) && ` · ${scheduleLabel(l)}`}
                      {l.nsfwOverride && ` · NSFW ${l.nsfwOverride === "hide" ? "masqué" : "affiché"}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => edit(l)}
                    className="raised-sm h-8 shrink-0 rounded-full px-3 text-xs font-bold text-muninn-ink transition-transform active:scale-95"
                  >
                    Éditer
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(l)}
                    aria-label={`Supprimer ${l.name}`}
                    className="raised-sm flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muninn-coral"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Editor */}
        <section className="raised rounded-[26px] p-4 sm:p-6">
          <PaperTitle as="h2" size={SECTION_TITLE} className="mb-5">
            {editingId ? "Modifier la lentille" : "Nouvelle lentille"}
          </PaperTitle>

          <div className="space-y-5">
            {!editingId ? (
              <div>
                <span className={LABEL}>Partir d&apos;un modèle</span>
                <div className="flex flex-wrap gap-2">
                  {LENS_PRESETS.map((p) => {
                    const on = draft.name === p.name
                    return (
                      <button
                        key={p.key}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setDraft({ ...BLANK, name: p.name, icon: p.icon, ...p.build({ tags, collections }) } as Draft)}
                        className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold transition-transform active:scale-[0.94] ${on ? "bg-muninn-teal text-white" : "raised-sm text-muninn-ink"}`}
                      >
                        <ItemIcon icon={p.icon} />
                        {p.name}
                      </button>
                    )
                  })}
                </div>
                <p className={HINT}>
                  {LENS_PRESETS.find((p) => p.name === draft.name)?.hint ?? "Pré-remplit les réglages ci-dessous, tout reste modifiable."}
                </p>
              </div>
            ) : null}

            <div>
              <label className={LABEL} htmlFor="lens-name">Nom</label>
              <input
                id="lens-name"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="Travail, Soirée…"
                className="inset h-11 w-full rounded-2xl px-4 text-sm text-muninn-ink placeholder:text-muninn-sub/70 focus:outline-none"
              />
            </div>

            <div>
              <span className={LABEL}>Icône</span>
              <button
                type="button"
                onClick={() => setPicking(true)}
                aria-label="Choisir l'icône"
                className="inset flex w-full items-center gap-3.5 rounded-[20px] p-2.5 text-left transition-transform active:scale-[0.98]"
              >
                <span className="raised-sm flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[26px] text-muninn-ink">
                  <ItemIcon icon={draft.icon} fallback="👓" />
                </span>
                <span className="flex-1 text-sm font-bold text-muninn-ink">Changer l&apos;icône</span>
                <span className="hidden text-xs text-muninn-sub sm:inline">Emojis, OpenMoji, Lucide, Iconoir</span>
              </button>
              <IconPicker open={picking} value={draft.icon} onChange={(i) => setDraft((d) => ({ ...d, icon: i ?? "" }))} onClose={() => setPicking(false)} />
            </div>

            {tags.length === 0 ? (
              <p className="text-xs text-muninn-sub">
                Crée quelques tags d&apos;abord : une lentille filtre par tag.
              </p>
            ) : (
              <>
                <ChoicePills
                  label="Ne montrer que ces tags"
                  hint="Vide = aucune restriction."
                  items={tagChoices}
                  selected={draft.includeTags}
                  tone="include"
                  onToggle={(n) => toggle("includeTags", n)}
                />
                <ChoicePills
                  label="Masquer ces tags"
                  hint="Appliqué après la règle ci-dessus."
                  items={tagChoices}
                  selected={draft.excludeTags}
                  tone="exclude"
                  onToggle={(n) => toggle("excludeTags", n)}
                />
              </>
            )}

            {collections.length > 0 && (
              <>
                <ChoicePills
                  label="Ne montrer que ces collections"
                  hint="Vide = aucune restriction. Se combine avec les règles de tags."
                  items={collectionChoices}
                  selected={draft.includeCollections}
                  tone="include"
                  onToggle={(v) => toggle("includeCollections", v)}
                />
                <ChoicePills
                  label="Masquer ces collections"
                  hint="Appliqué après la règle ci-dessus."
                  items={collectionChoices}
                  selected={draft.excludeCollections}
                  tone="exclude"
                  onToggle={(v) => toggle("excludeCollections", v)}
                />
              </>
            )}

            {/* Schedule */}
            <div>
              <span className={`${LABEL} flex items-center gap-1.5`}>
                <Clock className="h-3.5 w-3.5" />
                Plage horaire
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <HourField
                  label="Heure de début"
                  value={draft.startHour ?? null}
                  onChange={(h) => setDraft((d) => ({ ...d, startHour: h }))}
                />
                <span className="text-xs font-bold text-muninn-sub">jusqu&apos;à</span>
                <HourField
                  label="Heure de fin"
                  value={draft.endHour ?? null}
                  onChange={(h) => setDraft((d) => ({ ...d, endHour: h }))}
                />
                {timed && (
                  <button
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, startHour: null, endHour: null, days: [] }))}
                    className="raised-sm ml-1 h-8 rounded-full px-3 text-xs font-bold text-muninn-sub hover:text-muninn-coral"
                  >
                    effacer
                  </button>
                )}
              </div>

              {timed && (
                <>
                  <div className="mt-3 flex gap-1.5">
                    {DAY_LABELS.map((label, day) => {
                      const on = draft.days.includes(day)
                      return (
                        <button
                          key={day}
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          onClick={() => toggleDay(day)}
                          className={`h-9 min-w-0 flex-1 rounded-full text-xs sm:min-w-[48px] sm:flex-none sm:px-3 font-bold capitalize transition-transform active:scale-90 ${
                            on ? "bg-muninn-teal text-white" : "raised-sm text-muninn-sub hover:text-muninn-ink"
                          }`}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                  <p className={HINT}>
                    Aucun jour sélectionné = tous les jours.
                    {draft.startHour! > draft.endHour! && " Cette plage traverse minuit."}
                  </p>
                </>
              )}

              <p className={HINT}>
                Sans plage, la lentille ne s&apos;active que si tu la choisis à la main.
                Avec une plage, elle prend le dessus pendant ces heures. Si deux plages
                se chevauchent, la première dans la liste gagne.
              </p>
            </div>

            {/* NSFW override */}
            <div>
              <span className={LABEL}>Contenu NSFW pendant cette lentille</span>
              <Segmented
                label="Contenu NSFW pendant cette lentille"
                options={NSFW_OPTIONS}
                value={draft.nsfwOverride ?? AUTO}
                onChange={(v) => setDraft((d) => ({ ...d, nsfwOverride: v === AUTO ? null : v }))}
                className="*:min-w-0 *:px-2 *:text-center *:leading-tight"
              />
              <p className={HINT}>
                Appliqué côté serveur : pendant cette lentille l&apos;interrupteur NSFW est
                verrouillé et indique pourquoi. C&apos;est ce qui rend « masquer le NSFW
                aux heures de bureau » réellement contraignant.
              </p>
            </div>

            <div className="space-y-5">
              <div>
                <span className={LABEL}>Tri par défaut</span>
                <Segmented
                  label="Tri par défaut"
                  options={SORT_OPTIONS}
                  value={draft.sort}
                  onChange={(v) => setDraft((d) => ({ ...d, sort: v }))}
                  className="*:min-w-0 *:px-2 *:text-center *:leading-tight"
                />
              </div>
              <div>
                <span className={LABEL}>Thème imposé</span>
                <Segmented
                  label="Thème imposé"
                  options={THEME_OPTIONS}
                  value={draft.theme ?? AUTO}
                  onChange={(v) => setDraft((d) => ({ ...d, theme: v === AUTO ? null : v }))}
                  className="*:min-w-0 *:px-2 *:text-center *:leading-tight"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="flex h-11 min-w-[120px] items-center justify-center gap-1.5 rounded-full bg-muninn-teal px-5 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-40"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? null : <Plus className="h-4 w-4" strokeWidth={2.4} />}
                {editingId ? "Enregistrer" : "Créer"}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={cancel}
                  className="raised-sm h-11 rounded-full px-5 text-sm font-bold text-muninn-sub hover:text-muninn-ink"
                >
                  Annuler
                </button>
              )}
              {editingId && (
                <button
                  type="button"
                  onClick={() => remove({ id: editingId, name: draft.name })}
                  className="raised-sm ml-auto flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-bold text-muninn-coral"
                >
                  <Trash2 className="h-4 w-4" />
                  Supprimer
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

/**
 * Raised pills to keep or leave out tags and collections, as on the phone
 * (mobile/src/components/RuleFields.tsx): a kept item fills in teal, a
 * left-out one turns coral and is struck through.
 */
function ChoicePills({
  label, hint, items, selected, tone, onToggle,
}: {
  label: string
  hint: string
  /** `value` is what gets stored: the name for tags, the id for collections. */
  items: { id: string; value: string; name: string; icon?: React.ReactNode }[]
  selected: string[]
  tone: "include" | "exclude"
  onToggle: (value: string) => void
}) {
  return (
    <div>
      <span className={LABEL}>{label}</span>
      <div className="flex flex-wrap gap-2">
        {items.map((it) => {
          const on = selected.includes(it.value)
          return (
            <button
              key={it.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => onToggle(it.value)}
              className={`flex h-8 max-w-full items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold transition-transform active:scale-[0.94] ${
                on
                  ? tone === "include"
                    ? "bg-muninn-teal text-white"
                    : "bg-muninn-coral/12 text-muninn-coral line-through ring-1 ring-muninn-coral/60"
                  : "raised-sm text-muninn-sub hover:text-muninn-ink"
              }`}
            >
              {it.icon ? <span className="shrink-0 text-sm leading-none no-underline">{it.icon}</span> : null}
              <span className="truncate">{it.name}</span>
            </button>
          )
        })}
      </div>
      <p className={HINT}>{hint}</p>
    </div>
  )
}

/** A small sunk hour field: « - » for no hour, otherwise 00h to 23h. */
function HourField({ label, value, onChange }: { label: string; value: number | null; onChange: (h: number | null) => void }) {
  return (
    <span className="relative inline-flex">
      <select
        aria-label={label}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        className="inset h-10 appearance-none rounded-full pl-4 pr-8 font-mono text-sm font-bold text-muninn-ink focus:outline-none"
      >
        <option value="">-</option>
        {Array.from({ length: 24 }, (_, h) => (
          <option key={h} value={h}>{String(h).padStart(2, "0")}h</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muninn-sub" />
    </span>
  )
}
