import { Check, FolderOpen, ListChecks, Shapes, ShieldAlert, Tag as TagIcon, Trash2 } from "lucide-react-native"
import { useEffect, useState } from "react"
import { ActivityIndicator, Pressable, View } from "react-native"
import { Text } from "@/components/Text"
import { confirmDestructive } from "@/lib/confirm"
import { usePrefs } from "@/lib/prefs"
import { api, goneIsDone } from "@/lib/session"
import { alpha, raised, tagColor } from "@/lib/theme"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { Bookmark, Collection, List, Tag } from "@/lib/types"
import { Sheet } from "./Sheet"
import { ListChips } from "./ListEditor"
import { Chip, Label, Muted, Segmented } from "./ui"
import { typeLabel } from "@/lib/labels"
import { refreshWidgets } from "@/widget/refresh"
import { ItemIcon } from "./ItemIcon"

const TYPES = ["link", "article", "image", "note"] as const
type Action = "tags" | "collections" | "type" | "lists" | "sensitive"
type Mode = "add" | "remove"

/**
 * Only the field being changed: the route updates field by field, and only the
 * keys it is sent. Re-sending the rest from the grid's copy wrote a veiled
 * plume's placeholder (« Contenu voilé », no url, the /api/veil image) over the
 * real one.
 */
function put(b: Bookmark, patch: { tagIds: string[] } | { collectionIds: string[] } | { type: string }) {
  return api(`/api/bookmarks/${b.id}`, { method: "PUT", json: patch })
}

/** « N plumes voilées ignorées » */
function veiledSkipped(k: number) {
  return k ? `${k} plume${k > 1 ? "s" : ""} voilée${k > 1 ? "s" : ""} ignorée${k > 1 ? "s" : ""} : dévoile-l${k > 1 ? "es" : "a"} pour changer ${k > 1 ? "leurs" : "ses"} tags ou collections.` : null
}

/** Run `fn` over every item, four at a time, reporting progress. Returns how many failed. */
async function inBatches(items: Bookmark[], fn: (b: Bookmark) => Promise<unknown>, onProgress: (done: number) => void) {
  let done = 0
  let failed = 0
  const queue = [...items]
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      for (let b = queue.shift(); b; b = queue.shift()) {
        try {
          await fn(b)
        } catch {
          failed++
        }
        onProgress(++done)
      }
    })
  )
  return failed
}

/**
 * Actions on the bookmarks selected in the home grid: add or remove tags, put
 * in or take out of collections, change the type, delete. Each bookmark is
 * updated through the same route as its own page, so the site sees it all.
 */
export function SelectionBar({
  selected,
  onDone,
  onBusy,
}: {
  selected: Bookmark[]
  onDone: (problem: string | null) => void
  /** While an action runs, the selection must not change under it. */
  onBusy: (busy: boolean) => void
}) {
  const { palette, ensureUnlocked } = usePrefs()
  const insets = useSafeAreaInsets()
  const [sheet, setSheet] = useState<Action | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const n = selected.length

  /**
   * `skipVeiled`: a veiled plume arrives as a placeholder with no tags or
   * collections, so a change computed from it would replace the real ones.
   * Those are left out, and said so.
   */
  const run = async (label: string, fn: (b: Bookmark) => Promise<unknown>, skipVeiled = false) => {
    const items = skipVeiled ? selected.filter((b) => !b.veiled) : selected
    const skipped = selected.length - items.length
    const total = items.length
    setSheet(null)
    setProgress(`${label} 0/${total}`)
    onBusy(true)
    const failed = await inBatches(items, fn, (d) => setProgress(`${label} ${d}/${total}`))
    setProgress(null)
    onBusy(false)
    const problems = [
      failed ? `${failed} plume${failed > 1 ? "s" : ""} n'${failed > 1 ? "ont" : "a"} pas pu être modifiée${failed > 1 ? "s" : ""}.` : null,
      veiledSkipped(skipped),
    ].filter(Boolean)
    onDone(problems.length ? problems.join(" ") : null)
  }

  /** Into or out of checklists: one request per list, all the selection at once. The plumes are kept. */
  const intoLists = async (listIds: string[], mode: "add" | "remove") => {
    setSheet(null)
    setProgress(mode === "add" ? "Ajout aux listes…" : "Retrait des listes…")
    onBusy(true)
    const results = await Promise.all(
      listIds.map((id) =>
        api(`/api/lists/${id}/items`, { method: mode === "add" ? "POST" : "DELETE", json: { bookmarkIds: selected.map((b) => b.id) } }).then(
          () => true,
          () => false
        )
      )
    )
    setProgress(null)
    onBusy(false)
    const failed = results.filter((ok) => !ok).length
    onDone(failed ? `${failed} liste${failed > 1 ? "s n'ont" : " n'a"} pas pu être mise${failed > 1 ? "s" : ""} à jour.` : null)
  }

  const remove = async () => {
    const ok = await confirmDestructive(
      `Supprimer ${n} plume${n > 1 ? "s" : ""} ?`,
      n > 1 ? "Elles disparaissent pour de bon, ici et sur le site." : "Elle disparaît pour de bon, ici et sur le site."
    )
    if (!ok) return
    await run("Suppression", (b) => api(`/api/bookmarks/${b.id}`, { method: "DELETE" }).catch(goneIsDone))
    refreshWidgets()
  }

  const button = (Icon: typeof TagIcon, label: string, onPress: () => void, a11y: string, tone?: string) => (
    <Pressable
      onPress={onPress}
      disabled={n === 0 || !!progress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={{ flex: 1, alignItems: "center", gap: 3, paddingVertical: 6, opacity: n === 0 ? 0.4 : 1 }}
    >
      <Icon size={20} color={tone ?? palette.ink} />
      <Text style={{ fontSize: 11, fontWeight: "500", color: tone ?? palette.ink }}>{label}</Text>
    </Pressable>
  )

  return (
    // The app's raised card, in the tab bar's place (it slides away during a selection), as on Lists.
    <View
      style={[
        { position: "absolute", left: 14, right: 14, bottom: Math.max(insets.bottom, 12) + 4, borderRadius: 26, paddingVertical: 6, backgroundColor: palette.paper },
        raised(palette, 0.9),
      ]}
    >
      {progress ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 12 }}>
          <ActivityIndicator size="small" color={palette.teal} />
          <Text style={{ fontSize: 13, color: palette.ink }}>{progress}</Text>
        </View>
      ) : (
        <View style={{ flexDirection: "row" }}>
          {button(TagIcon, "Tags", () => setSheet("tags"), "Tags de la sélection")}
          {button(FolderOpen, "Collection", () => setSheet("collections"), "Collections de la sélection")}
          {button(ListChecks, "Listes", () => setSheet("lists"), "Mettre la sélection dans des listes")}
          {button(Shapes, "Type", () => setSheet("type"), "Type de la sélection")}
          {button(ShieldAlert, "Sensible", () => setSheet("sensitive"), "Marquer la sélection sensible")}
          {button(Trash2, "Supprimer", remove, "Supprimer la sélection", palette.coral)}
        </View>
      )}

      {sheet === "tags" || sheet === "collections" ? (
        <PickSheet
          kind={sheet}
          count={n}
          onClose={() => setSheet(null)}
          onApply={(mode, ids) =>
            run(mode === "add" ? "Ajout" : "Retrait", (b) => {
              if (sheet === "tags") {
                const current = b.tags.map((t) => t.id)
                const next = mode === "add" ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id))
                return next.length === current.length && next.every((id) => current.includes(id)) ? Promise.resolve() : put(b, { tagIds: next })
              }
              const current = (b.collections ?? []).map((c) => c.id)
              const next = mode === "add" ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id))
              return next.length === current.length && next.every((id) => current.includes(id)) ? Promise.resolve() : put(b, { collectionIds: next })
            }, true)
          }
        />
      ) : null}

      {sheet === "lists" ? <ListsSheet count={n} onClose={() => setSheet(null)} onApply={intoLists} /> : null}

      {sheet === "sensitive" ? (
        <Sheet visible title="Sensible" action="" actionDisabled onAction={() => {}} onClose={() => setSheet(null)}>
          <Muted style={{ fontSize: 13, marginBottom: 8 }}>
            {n > 1 ? `Les ${n} plumes sélectionnées` : "La plume sélectionnée"}, quels que soient leurs tags : masquées ou voilées comme le contenu NSFW.
          </Muted>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {/* Only the mark is sent: a veiled plume holds a placeholder, never written back. */}
            <Chip label="Marquer sensible" onPress={() => void run("Marquage", (b) => api(`/api/bookmarks/${b.id}`, { method: "PUT", json: { nsfw: true } }))} />
            <Chip
              label="Retirer la marque"
              onPress={async () => {
                // Unmarking, with a code, needs the window (the server's lib/nsfw-lock.ts).
                if (!(await ensureUnlocked("Retirer une protection"))) return
                void run("Retrait", (b) => api(`/api/bookmarks/${b.id}`, { method: "PUT", json: { nsfw: false } }))
              }}
            />
          </View>
        </Sheet>
      ) : null}

      {sheet === "type" ? (
        <Sheet visible title="Changer le type" action="" actionDisabled onAction={() => {}} onClose={() => setSheet(null)}>
          <Muted style={{ fontSize: 13, marginBottom: 8 }}>
            Pour {n > 1 ? `les ${n} plumes sélectionnées` : "la plume sélectionnée"} :
          </Muted>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {TYPES.map((t) => (
              <Chip key={t} label={typeLabel(t)} onPress={() => run("Type", (b) => (b.type === t ? Promise.resolve() : put(b, { type: t })))} />
            ))}
          </View>
        </Sheet>
      ) : null}
    </View>
  )
}

/** Choose tags or collections, and whether to add them to or remove them from the selection. */
function PickSheet({
  kind,
  count,
  onClose,
  onApply,
}: {
  kind: "tags" | "collections"
  count: number
  onClose: () => void
  onApply: (mode: Mode, ids: string[]) => void
}) {
  const { palette, nsfwEnabled, namesParams } = usePrefs()
  const [mode, setMode] = useState<Mode>("add")
  const [picked, setPicked] = useState<string[]>([])
  const [options, setOptions] = useState<(Tag | Collection)[] | null>(null)

  useEffect(() => {
    const path = kind === "tags" ? "/api/tags" : `/api/collections?${namesParams()}`
    api<(Tag | Collection)[]>(path)
      .then((d) => setOptions((Array.isArray(d) ? d : []).filter((o) => nsfwEnabled || !o.nsfw)))
      .catch(() => setOptions([]))
  }, [kind, nsfwEnabled, namesParams])

  const toggle = (id: string) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
  const noun = kind === "tags" ? "tag" : "collection"

  return (
    <Sheet
      visible
      title={kind === "tags" ? "Tags" : "Collections"}
      action="Appliquer"
      actionDisabled={picked.length === 0}
      onAction={() => onApply(mode, picked)}
      onClose={onClose}
    >
      <View style={{ flexDirection: "row", backgroundColor: palette.muted, borderRadius: 10, padding: 3, marginBottom: 12 }}>
        {(["add", "remove"] as const).map((m) => (
          <Pressable
            key={m}
            onPress={() => setMode(m)}
            accessibilityRole="radio"
            accessibilityState={{ selected: mode === m }}
            style={{ flex: 1, alignItems: "center", paddingVertical: 7, borderRadius: 8, backgroundColor: mode === m ? palette.surface : "transparent" }}
          >
            <Text style={{ fontSize: 13, fontWeight: mode === m ? "600" : "500", color: palette.ink }}>
              {m === "add" ? (kind === "tags" ? "Ajouter" : "Ranger dans") : kind === "tags" ? "Retirer" : "Sortir de"}
            </Text>
          </Pressable>
        ))}
      </View>
      <Label>
        {picked.length ? `${picked.length} ${noun}${picked.length > 1 ? "s" : ""} · ` : ""}
        {count} plume{count > 1 ? "s" : ""}
      </Label>
      {options === null ? (
        <ActivityIndicator color={palette.teal} style={{ marginVertical: 20 }} />
      ) : options.length === 0 ? (
        <Muted style={{ fontSize: 13 }}>Aucun{kind === "collections" ? "e collection" : " tag"} pour l&apos;instant.</Muted>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {options.map((o) => {
            const on = picked.includes(o.id)
            const c = kind === "tags" ? tagColor(palette, (o as Tag).color) : palette.ink
            const label = o.name
            return (
              <Pressable
                key={o.id}
                onPress={() => toggle(o.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={{ flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, borderWidth: 1, borderColor: alpha(c, on ? 0.9 : 0.25), backgroundColor: alpha(c, on ? 0.16 : 0.05), paddingHorizontal: 11, paddingVertical: 6 }}
              >
                {on ? <Check size={12} color={c} /> : null}
                {kind === "tags" ? null : <ItemIcon icon={(o as Collection).icon} fallback="📁" size={14} color={c} />}
                <Text style={{ color: c, fontSize: 13, fontWeight: "500" }}>{label}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
    </Sheet>
  )
}

/** Choose checklists to put the selection into. */
function ListsSheet({ count, onClose, onApply }: { count: number; onClose: () => void; onApply: (listIds: string[], mode: "add" | "remove") => void }) {
  const { palette } = usePrefs()
  const [lists, setLists] = useState<List[] | null>(null)
  const [chosen, setChosen] = useState<string[]>([])
  // Taking plumes out of a list was impossible in bulk: an import into the wrong list meant one by one.
  const [mode, setMode] = useState<"add" | "remove">("add")
  useEffect(() => {
    api<List[]>("/api/lists")
      .then((d) => setLists(Array.isArray(d) ? d.filter((l) => l.role !== "read") : []))
      .catch(() => setLists([]))
  }, [])
  return (
    <Sheet visible title="Listes" action={mode === "add" ? "Ajouter" : "Retirer"} actionDisabled={!chosen.length} onAction={() => onApply(chosen, mode)} onClose={onClose}>
      <Segmented
        height={42}
        value={mode}
        onChange={setMode}
        options={[
          { key: "add", label: "Ajouter" },
          { key: "remove", label: "Retirer" },
        ]}
      />
      <Label style={{ marginTop: 12 }}>
        {count} plume{count > 1 ? "s" : ""} {mode === "add" ? "à mettre dans…" : "à retirer de… (les plumes sont gardées)"}
      </Label>
      {lists === null ? (
        <ActivityIndicator color={palette.teal} style={{ marginVertical: 20 }} />
      ) : lists.length ? (
        <ListChips lists={lists} chosen={chosen} onToggle={(id) => setChosen((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))} />
      ) : (
        <Muted style={{ fontSize: 13 }}>Aucune liste. Crée-en une dans l&apos;onglet Listes.</Muted>
      )}
    </Sheet>
  )
}
