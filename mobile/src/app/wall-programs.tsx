import { router, useFocusEffect } from "expo-router"
import { ChevronRight, Monitor, Plus } from "lucide-react-native"
import { useCallback, useState } from "react"
import { Pressable, View } from "react-native"
import { CollectionChoice, ScheduleFields, TagChoice, toggleIn, type Schedule } from "@/components/RuleFields"
import { Sheet } from "@/components/Sheet"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Field, Label, List, Muted, Row, Segmented, Toggle } from "@/components/ui"
import { confirmDestructive } from "@/lib/confirm"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { raised } from "@/lib/theme"
import type { Collection, Tag } from "@/lib/types"

interface Program extends Schedule {
  id: string
  name: string
  enabled: boolean
  includeCollections: string[]
  includeTags: string[]
  tagMatch: "any" | "all"
  excludeTags: string[]
  nsfwMode: "hide" | "show"
  slideSeconds: number
  shuffle: boolean
  scheduleLabel?: string
  activeNow?: boolean
}
type Draft = Omit<Program, "id" | "scheduleLabel" | "activeNow">

const BLANK: Draft = {
  name: "",
  enabled: true,
  includeCollections: [],
  includeTags: [],
  tagMatch: "any",
  excludeTags: [],
  nsfwMode: "hide",
  slideSeconds: 20,
  shuffle: true,
  startHour: null,
  endHour: null,
  days: [],
}
const SECONDS = [8, 15, 20, 30, 60, 120]

/**
 * The wall's programmes, as on the website: what the ambient wall shows, and
 * when. The first one in force wins; with none, the wall shows the whole
 * library (without NSFW).
 */
export default function WallPrograms() {
  const { palette } = usePrefs()
  const [items, setItems] = useState<Program[] | null>(null)
  const [tags, setTags] = useState<Tag[]>([])
  const [collections, setCollections] = useState<Collection[]>([])
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    api<Program[]>("/api/wall/programs").then(setItems).catch(() => setItems([]))
    api<Tag[]>("/api/tags?manage=1").then((d) => setTags(Array.isArray(d) ? d : [])).catch(() => {})
    api<Collection[]>("/api/collections?manage=1").then((d) => setCollections(Array.isArray(d) ? d : [])).catch(() => {})
  }, [])
  useFocusEffect(load)

  const set = (patch: Partial<Draft>) => setEditing((e) => e && { ...e, draft: { ...e.draft, ...patch } })

  const save = async () => {
    if (!editing) return
    setBusy(true)
    setError(null)
    try {
      await api(editing.id ? `/api/wall/programs/${editing.id}` : "/api/wall/programs", { method: editing.id ? "PUT" : "POST", json: editing.draft })
      setEditing(null)
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible")
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!editing?.id) return
    if (!(await confirmDestructive(`Supprimer « ${editing.draft.name} » ?`, "Le mur passera au programme suivant."))) return
    await api(`/api/wall/programs/${editing.id}`, { method: "DELETE" }).catch(() => {})
    setEditing(null)
    load()
  }

  const d = editing?.draft
  return (
    <SubScreen
      title="Programmes"
      meta="CE QUE LE MUR MONTRE, ET QUAND"
      right={
        <Pressable
          onPress={() => setEditing({ id: null, draft: BLANK })}
          accessibilityRole="button"
          accessibilityLabel="Nouveau programme"
          style={({ pressed }) => [{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.95 : 1 }] }, raised(palette, 0.6)]}
        >
          <Plus size={20} color={palette.ink} strokeWidth={2.2} />
        </Pressable>
      }
    >
      <List style={{ padding: 6, marginBottom: 6 }}>
        <Row first icon={<Monitor size={19} color={palette.ciel} />} tint={palette.ciel} label="Ouvrir le mur" sub="Plein écran, l'écran reste allumé" right={<ChevronRight size={15} color={palette.sub} />} onPress={() => router.push("/wall")} />
      </List>

      {items === null ? null : items.length === 0 ? (
        <Muted style={{ marginTop: 6, lineHeight: 19 }}>Aucun programme : le mur montre toutes tes plumes avec image, sans le NSFW. Crée-en un pour choisir des collections, des tags ou des horaires.</Muted>
      ) : (
        <List style={{ padding: 6 }}>
          {items.map((p, i) => (
            <Row
              key={p.id}
              first={i === 0}
              label={p.name}
              sub={[p.enabled ? p.scheduleLabel : "désactivé", `${p.slideSeconds} s`, p.nsfwMode === "show" ? "NSFW autorisé" : null].filter(Boolean).join(" · ")}
              value={p.activeNow ? "en cours" : undefined}
              badge={p.activeNow}
              tint={palette.teal}
              right={<ChevronRight size={15} color={palette.sub} />}
              onPress={() => {
                const { id, scheduleLabel: _l, activeNow: _a, ...draft } = p
                setEditing({ id, draft: { ...BLANK, ...draft } })
              }}
            />
          ))}
        </List>
      )}

      {editing && d ? (
        <Sheet visible title={editing.id ? "Programme" : "Nouveau programme"} action={busy ? "…" : editing.id ? "Enregistrer" : "Créer"} actionDisabled={busy || !d.name.trim()} onAction={save} onClose={() => setEditing(null)}>
          <Label>Nom</Label>
          <Field value={d.name} onChangeText={(name) => set({ name })} placeholder="Soirée, Week-end, Cuisine…" />

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14 }}>
            <Text style={{ fontSize: 14.5, fontWeight: "600", color: palette.ink }}>Actif</Text>
            <Toggle value={d.enabled} onChange={(enabled) => set({ enabled })} />
          </View>

          <Label style={{ marginTop: 16 }}>Collections (aucune = toutes)</Label>
          <CollectionChoice collections={collections} chosen={d.includeCollections} onToggle={(id) => set({ includeCollections: toggleIn(d.includeCollections, id) })} />

          <Label style={{ marginTop: 16 }}>Avec ces tags</Label>
          <TagChoice tags={tags} chosen={d.includeTags} onToggle={(n) => set({ includeTags: toggleIn(d.includeTags, n), excludeTags: d.excludeTags.filter((x) => x !== n) })} />
          {d.includeTags.length > 1 ? (
            <Segmented
              height={40}
              style={{ marginTop: 10 }}
              value={d.tagMatch}
              onChange={(m) => set({ tagMatch: m })}
              options={[
                { key: "any", label: "Un de ces tags" },
                { key: "all", label: "Tous ces tags" },
              ]}
            />
          ) : null}

          <Label style={{ marginTop: 16 }}>Sans ces tags</Label>
          <TagChoice tags={tags} chosen={d.excludeTags} tone="exclude" onToggle={(n) => set({ excludeTags: toggleIn(d.excludeTags, n), includeTags: d.includeTags.filter((x) => x !== n) })} />

          <Label style={{ marginTop: 16 }}>Durée d&apos;une image</Label>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {SECONDS.map((s) => {
              const on = d.slideSeconds === s
              return (
                <Pressable key={s} onPress={() => set({ slideSeconds: s })} style={[{ paddingHorizontal: 14, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" }, on ? { backgroundColor: palette.ink } : raised(palette, 0.45)]}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: on ? palette.paper : palette.sub }}>{s < 60 ? `${s} s` : `${s / 60} min`}</Text>
                </Pressable>
              )
            })}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 16 }}>
            <Text style={{ fontSize: 14.5, fontWeight: "600", color: palette.ink }}>Ordre aléatoire</Text>
            <Toggle value={d.shuffle} onChange={(shuffle) => set({ shuffle })} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14.5, fontWeight: "600", color: palette.ink }}>Autoriser le NSFW</Text>
              <Text style={{ fontSize: 12, color: palette.sub }}>Le mur est souvent vu par d&apos;autres</Text>
            </View>
            <Toggle value={d.nsfwMode === "show"} color={palette.coral} onChange={(on) => set({ nsfwMode: on ? "show" : "hide" })} />
          </View>

          <Label style={{ marginTop: 18 }}>Quand</Label>
          <ScheduleFields value={d} onChange={(s) => set(s)} />

          {error ? <Text style={{ color: palette.coral, marginTop: 12 }}>{error}</Text> : null}
          {editing.id ? (
            <List style={{ marginTop: 20 }}>
              <Row first label="Supprimer le programme" tone="coral" onPress={remove} />
            </List>
          ) : null}
        </Sheet>
      ) : null}
    </SubScreen>
  )
}
