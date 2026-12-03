import { Check, Glasses, Pencil, Plus } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { Pressable, View } from "react-native"
import { IconPicker } from "@/components/IconPicker"
import { ItemIcon } from "@/components/ItemIcon"
import { CollectionChoice, ScheduleFields, scheduleLabel, TagChoice, toggleIn } from "@/components/RuleFields"
import { Sheet } from "@/components/Sheet"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Field, Label, List, Muted, Row, Segmented } from "@/components/ui"
import { confirmDestructive } from "@/lib/confirm"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { raised } from "@/lib/theme"
import type { Collection, Lens, Tag } from "@/lib/types"
import { LENS_PRESETS } from "@/lib/lensPresets"

type Draft = Required<Omit<Lens, "id" | "scheduleLabel">>
const BLANK: Draft = {
  name: "",
  icon: null,
  includeTags: [],
  excludeTags: [],
  includeCollections: [],
  excludeCollections: [],
  startHour: null,
  endHour: null,
  days: [],
  nsfwOverride: null,
  sort: "createdAt",
  theme: null,
}

/** A sunk segmented control with the chosen option raised (and sliding). */
function Segments<T extends string | null>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return <Segmented height={42} value={value} onChange={onChange} options={options.map((o) => ({ key: o.v, label: o.label }))} />
}

/**
 * Lenses, as on the website: switch the active one (stored on the server, so
 * the same on the website), and create, edit or delete them. A lens keeps
 * or leaves out tags and collections, can apply only at some hours and days
 * (it then switches on by itself), can force NSFW on or off, and can set the
 * sort and the theme.
 */
export default function Lenses() {
  const { palette, refreshSettings, setFilters, shownName } = usePrefs()
  const [lenses, setLenses] = useState<Lens[] | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [tags, setTags] = useState<Tag[]>([])
  const [collections, setCollections] = useState<Collection[]>([])
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    api<{ lenses: Lens[]; activeLensId: string | null }>("/api/lenses")
      .then((d) => {
        setLenses(d.lenses ?? [])
        setActive(d.activeLensId)
      })
      .catch(() => setLenses([]))
  }, [])
  useEffect(() => {
    load()
    api<Tag[]>("/api/tags?manage=1").then((d) => setTags(Array.isArray(d) ? d : [])).catch(() => {})
    api<Collection[]>("/api/collections?manage=1").then((d) => setCollections(Array.isArray(d) ? d : [])).catch(() => {})
  }, [load])

  const pick = async (id: string | null) => {
    setActive(id)
    try {
      await api("/api/lenses", { method: "PATCH", json: { activeLensId: id } })
      // A lens can force the NSFW gate; re-read it, and refresh the grid.
      await refreshSettings()
      setFilters({})
    } catch {
      load()
    }
  }

  const set = (patch: Partial<Draft>) => setEditing((e) => e && { ...e, draft: { ...e.draft, ...patch } })
  const afterChange = async () => {
    setEditing(null)
    load()
    // The active lens may have changed: NSFW gate and grid follow.
    await refreshSettings()
    setFilters({})
  }
  const save = async () => {
    if (!editing) return
    setBusy(true)
    setError(null)
    try {
      await api(editing.id ? `/api/lenses/${editing.id}` : "/api/lenses", { method: editing.id ? "PUT" : "POST", json: editing.draft })
      await afterChange()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible")
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!editing?.id) return
    if (!(await confirmDestructive(`Supprimer « ${editing.draft.name} » ?`, "Tes plumes ne bougent pas : seule la lentille disparaît."))) return
    await api(`/api/lenses/${editing.id}`, { method: "DELETE" }).catch(() => {})
    await afterChange()
  }

  const describe = (l: Lens) =>
    [
      l.includeCollections?.length ? `${l.includeCollections.length} collection${l.includeCollections.length > 1 ? "s" : ""}` : null,
      l.includeTags?.length ? l.includeTags.map((t) => `#${shownName("tag", { name: t })}`).join(" ") : null,
      l.startHour != null || l.days?.length ? scheduleLabel({ startHour: l.startHour ?? null, endHour: l.endHour ?? null, days: l.days ?? [] }) : null,
      l.nsfwOverride ? `NSFW ${l.nsfwOverride === "hide" ? "masqué" : "affiché"}` : null,
    ]
      .filter(Boolean)
      .join(" · ")

  const d = editing?.draft
  return (
    <SubScreen
      title="Lentilles"
      meta="UNE FAÇON DE REGARDER TA BIBLIOTHÈQUE"
      right={
        <Pressable
          onPress={() => setEditing({ id: null, draft: BLANK })}
          accessibilityRole="button"
          accessibilityLabel="Nouvelle lentille"
          style={({ pressed }) => [{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.95 : 1 }] }, raised(palette, 0.6)]}
        >
          <Plus size={20} color={palette.ink} strokeWidth={2.2} />
        </Pressable>
      }
    >
      <List style={{ padding: 6 }}>
        <Row first icon={<Glasses size={19} color={palette.sub} />} tint={palette.sub} label="Aucune, tout voir" onPress={() => void pick(null)} right={active === null ? <Check size={18} color={palette.teal} /> : null} />
        {(lenses ?? []).map((l) => (
          <Row
            key={l.id}
            icon={<ItemIcon icon={l.icon} fallback="👓" size={19} color={palette.prune} />}
            tint={palette.prune}
            label={l.name}
            sub={describe(l) || undefined}
            onPress={() => void pick(l.id)}
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                {active === l.id ? <Check size={18} color={palette.teal} /> : null}
                <Pressable onPress={() => setEditing({ id: l.id, draft: { ...BLANK, ...l } as Draft })} accessibilityLabel={`Modifier ${l.name}`} hitSlop={10}>
                  <Pencil size={16} color={palette.sub} />
                </Pressable>
              </View>
            }
          />
        ))}
      </List>
      {lenses?.length === 0 ? <Muted style={{ fontSize: 12.5, marginTop: 6 }}>Aucune lentille. Crée-en une avec le +.</Muted> : null}

      {editing && d ? (
        <Sheet visible title={editing.id ? "Lentille" : "Nouvelle lentille"} action={busy ? "…" : editing.id ? "Enregistrer" : "Créer"} actionDisabled={busy || !d.name.trim()} onAction={save} onClose={() => setEditing(null)}>
          {!editing.id ? (
            <PresetRow
              onPick={(p) =>
                setEditing((e) => e && { ...e, draft: { ...BLANK, name: p.name, icon: p.icon, ...p.build({ tags, collections }) } as Draft })
              }
              chosen={d.name}
            />
          ) : null}
          <Label>Nom</Label>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <Pressable onPress={() => setPicking(true)} accessibilityLabel="Choisir l'icône" style={[{ width: 52, height: 52, borderRadius: 18, alignItems: "center", justifyContent: "center" }, raised(palette, 0.5)]}>
              <ItemIcon icon={d.icon} fallback="👓" size={26} color={palette.ink} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Field value={d.name} onChangeText={(name) => set({ name })} placeholder="Travail, Soirée, Inspiration…" />
            </View>
          </View>
          <IconPicker visible={picking} value={d.icon} onChange={(icon) => set({ icon })} onClose={() => setPicking(false)} />

          <Label style={{ marginTop: 16 }}>Seulement ces collections</Label>
          <CollectionChoice collections={collections} chosen={d.includeCollections} onToggle={(id) => set({ includeCollections: toggleIn(d.includeCollections, id), excludeCollections: d.excludeCollections.filter((x) => x !== id) })} />
          <Label style={{ marginTop: 14 }}>Sans ces collections</Label>
          <CollectionChoice collections={collections} chosen={d.excludeCollections} onToggle={(id) => set({ excludeCollections: toggleIn(d.excludeCollections, id), includeCollections: d.includeCollections.filter((x) => x !== id) })} />

          <Label style={{ marginTop: 16 }}>Avec ces tags</Label>
          <TagChoice tags={tags} chosen={d.includeTags} onToggle={(n) => set({ includeTags: toggleIn(d.includeTags, n), excludeTags: d.excludeTags.filter((x) => x !== n) })} />
          <Label style={{ marginTop: 14 }}>Sans ces tags</Label>
          <TagChoice tags={tags} chosen={d.excludeTags} tone="exclude" onToggle={(n) => set({ excludeTags: toggleIn(d.excludeTags, n), includeTags: d.includeTags.filter((x) => x !== n) })} />

          <Label style={{ marginTop: 18 }}>Se met en route toute seule</Label>
          <ScheduleFields value={d} onChange={(s) => set(s)} />

          <Label style={{ marginTop: 18 }}>NSFW</Label>
          <Segments
            value={d.nsfwOverride}
            options={[
              { v: null, label: "Comme réglé" },
              { v: "hide", label: "Toujours masqué" },
              { v: "show", label: "Toujours visible" },
            ]}
            onChange={(nsfwOverride) => set({ nsfwOverride })}
          />
          <Label style={{ marginTop: 14 }}>Tri</Label>
          <Segments
            value={d.sort}
            options={[
              { v: "createdAt", label: "Plus récentes" },
              { v: "title", label: "Titre A à Z" },
            ]}
            onChange={(sort) => set({ sort })}
          />
          <Label style={{ marginTop: 14 }}>Thème</Label>
          <Segments
            value={d.theme}
            options={[
              { v: null, label: "Comme réglé" },
              { v: "light", label: "Clair" },
              { v: "dark", label: "Sombre" },
            ]}
            onChange={(theme) => set({ theme })}
          />

          {error ? <Text style={{ color: palette.coral, marginTop: 12 }}>{error}</Text> : null}
          {editing.id ? (
            <List style={{ marginTop: 20 }}>
              <Row first label="Supprimer la lentille" tone="coral" onPress={remove} />
            </List>
          ) : null}
        </Sheet>
      ) : null}
    </SubScreen>
  )
}

/**
 * « Partir d'un modèle »: a new lens can start from a preset that fills the
 * form; everything stays editable before « Créer ».
 */
function PresetRow({ onPick, chosen }: { onPick: (p: (typeof LENS_PRESETS)[number]) => void; chosen: string }) {
  const { palette } = usePrefs()
  const current = LENS_PRESETS.find((p) => p.name === chosen)
  return (
    <View style={{ marginBottom: 16 }}>
      <Label>Partir d&apos;un modèle</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {LENS_PRESETS.map((p) => {
          const on = p === current
          return (
            <Pressable
              key={p.key}
              onPress={() => onPick(p)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [
                { height: 36, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 18, paddingHorizontal: 12, transform: [{ scale: pressed ? 0.94 : 1 }] },
                raised(palette, 0.45),
                on ? { borderWidth: 2, borderColor: palette.teal, paddingHorizontal: 10 } : null,
              ]}
            >
              <ItemIcon icon={p.icon} size={15} color={palette.ink} />
              <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.ink }}>{p.name}</Text>
            </Pressable>
          )
        })}
      </View>
      <Muted style={{ fontSize: 12, marginTop: 6 }}>{current ? current.hint : "Pré-remplit les réglages ci-dessous, tout reste modifiable."}</Muted>
    </View>
  )
}
