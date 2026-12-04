import { router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { ArrowUpDown, Check, ChevronDown, ChevronRight, HousePlus, Plus } from "lucide-react-native"
import { useCallback, useEffect, useRef, useState } from "react"
import Animated, { interpolateColor, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, withTiming } from "react-native-reanimated"
import { ActivityIndicator, AppState, BackHandler, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Avatar } from "@/components/Avatar"
import { ListCover } from "@/components/ListCover"
import { ListEditor } from "@/components/ListEditor"
import { ReorderSheet } from "@/components/ReorderSheet"
import { Button, Muted, Thumb, Title } from "@/components/ui"
import { confirmDestructive } from "@/lib/confirm"
import { usePrefs } from "@/lib/prefs"
import { useRefreshOnReturn } from "@/lib/refresh"
import { api } from "@/lib/session"
import { ListIcon, listLook } from "@/lib/listLook"
import { alpha, fonts, inset, raised, sansFamily } from "@/lib/theme"
import type { List, ListEntry } from "@/lib/types"
import { pinListWidget, refreshListWidgets } from "@/widget/list-widget-data"
import { useAnnouncePageTint } from "@/lib/pageTint"
import { notice } from "@/components/Dialog"
import { useHideTabBar } from "@/lib/tabBar"
import { shortDate } from "@/lib/dates"
import { typeLabel } from "@/lib/labels"

function domain(url?: string | null) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : ""
  } catch {
    return ""
  }
}
/** « ajouté ce jour », « ajouté hier », else « ajouté le 3 nov ». */
/** « aujourd'hui », « hier » or « le 8 nov »: one wording for added and done. */
function when(iso: string) {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((day(new Date()) - day(new Date(iso))) / 86400000)
  return diff === 0 ? "aujourd'hui" : diff === 1 ? "hier" : `le ${shortDate(iso)}`
}
const added = (iso: string) => `ajouté ${when(iso)}`

/**
 * The checklists: À acheter, À cuisiner, À visiter, À essayer, and any you
 * make. Each entry is a bookmark; checking it marks it bought, cooked,
 * visited… with the date, and moves it to the done section.
 */
export default function Lists() {
  const { palette, nsfwParams, panicEpoch, isVeiled } = usePrefs()
  const insets = useSafeAreaInsets()
  const [lists, setLists] = useState<List[] | null>(null)
  const [current, setCurrent] = useState<string | null>(null)
  const [entries, setEntries] = useState<{ epoch: number; listId: string; items: ListEntry[] } | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [editing, setEditing] = useState<List | null | undefined>(undefined)
  const [refreshing, setRefreshing] = useState(false)
  const [ordering, setOrdering] = useState(false)
  // muninn://lists?list=<id>, from the home-screen widget: open that list.
  // Adjusted while rendering, not in an effect: a new link wins once, then
  // the chips take over again.
  const { list: linked } = useLocalSearchParams<{ list?: string }>()
  const [seenLink, setSeenLink] = useState<string | undefined>(undefined)
  if (linked && linked !== seenLink) {
    setSeenLink(linked)
    setCurrent(linked)
  }

  const list = lists?.find((l) => l.id === current) ?? lists?.[0] ?? null
  // The centre + button takes the colour of the list on screen.
  useAnnouncePageTint("lists", list ? listLook(list.icon, list.name, list.color).tone.base : undefined)

  // A failed load keeps the last lists; with none yet it retries once, then
  // says so: an empty « Aucune liste » after a hiccup looked like data loss.
  const [listsFailed, setListsFailed] = useState(false)
  const loadLists = useCallback(
    (retry = true): Promise<void> =>
      api<List[]>(`/api/lists?${nsfwParams()}`)
        .then((d) => {
          setLists(Array.isArray(d) ? d : [])
          setListsFailed(false)
        })
        .catch(async () => {
          if (retry) {
            await new Promise((r) => setTimeout(r, 2000))
            // eslint-disable-next-line react-hooks/immutability -- the retry calls this same callback, assigned by the time it runs
            return loadLists(false)
          }
          setListsFailed(true)
        }),
    [nsfwParams]
  )

  const [entriesFailed, setEntriesFailed] = useState<string | null>(null)
  const loadEntries = useCallback(
    (listId: string) =>
      api<ListEntry[]>(`/api/lists/${listId}/items?${nsfwParams()}`)
        .then((d) => {
          setEntries({ epoch: panicEpoch, listId, items: Array.isArray(d) ? d : [] })
          setEntriesFailed(null)
        })
        // Not [] any more: an empty list after a hiccup read as « everything is gone ».
        .catch(() => setEntriesFailed(listId)),
    [nsfwParams, panicEpoch]
  )

  useFocusEffect(
    useCallback(() => {
      void loadLists()
    }, [loadLists])
  )
  const listId = list?.id
  useEffect(() => {
    if (listId) void loadEntries(listId)
  }, [listId, loadEntries])

  // Back from a bookmark or another tab, or the app back in front: the
  // entries may have changed (added from the grid, checked on the website).
  useRefreshOnReturn(
    useCallback(() => {
      if (listId) void loadEntries(listId)
    }, [listId, loadEntries])
  )
  // The counts on the chips follow the app coming back too (focus has its own).
  useEffect(() => {
    let last = AppState.currentState
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active" && last !== "active") void loadLists()
      last = s
    })
    return () => sub.remove()
  }, [loadLists])

  // A panic blanks the entries at once; they come back filtered on the next load.
  const items = entries && entries.epoch === panicEpoch && entries.listId === listId ? entries.items : null
  const todo = items?.filter((e) => !e.done) ?? []
  const done = items?.filter((e) => e.done) ?? []

  const bumpCounts = (id: string, dTodo: number, dDone: number) =>
    setLists((ls) => ls?.map((l) => (l.id === id ? { ...l, todo: l.todo + dTodo, doneCount: l.doneCount + dDone } : l)) ?? ls)

  // A list shared with me to read: I can look, not touch.
  const canEdit = list?.role !== "read"
  const isMine = !list?.role || list.role === "owner"

  const toggle = async (e: ListEntry) => {
    if (!list || !canEdit) return
    const next = !e.done
    // Optimistic: the tick lands at once, and is undone if the server refuses.
    setEntries((s) => s && { ...s, items: s.items.map((x) => (x.id === e.id ? { ...x, done: next, doneAt: next ? new Date().toISOString() : null } : x)) })
    bumpCounts(list.id, next ? -1 : 1, next ? 1 : -1)
    try {
      await api(`/api/lists/${list.id}/items/${e.id}`, { method: "PATCH", json: { done: next } })
      refreshListWidgets()
    } catch {
      setEntries((s) => s && { ...s, items: s.items.map((x) => (x.id === e.id ? e : x)) })
      bumpCounts(list.id, next ? 1 : -1, next ? -1 : 1)
    }
  }


  // Selection, as on the home grid: a long press starts it, taps add or
  // remove, and the bar takes the chosen entries out of the list at once.
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const selecting = selected !== null
  useHideTabBar("lists", selecting)
  // eslint-disable-next-line react-hooks/set-state-in-effect -- another list opened: its selection starts empty
  useEffect(() => setSelected(null), [listId])
  // Android's back button leaves the selection before leaving the screen.
  useEffect(() => {
    if (!selecting) return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setSelected(null)
      return true
    })
    return () => sub.remove()
  }, [selecting])
  const toggleSelected = (id: string) =>
    setSelected((s) => {
      const next = new Set(s ?? [])
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const removeSelected = async () => {
    if (!list || !selected?.size || !canEdit) return
    const ids = [...selected]
    const n = ids.length
    if (!(await confirmDestructive(`Retirer ${n} plume${n > 1 ? "s" : ""} de « ${list.name} » ?`, "Les plumes sont gardées, elles sortent seulement de la liste.", "Retirer"))) return
    try {
      await api(`/api/lists/${list.id}/items`, { method: "DELETE", json: { bookmarkIds: ids } })
    } catch {
      return
    }
    const gone = new Set(ids)
    const removedTodo = (items ?? []).filter((x) => gone.has(x.id) && !x.done).length
    setEntries((s) => s && { ...s, items: s.items.filter((x) => !gone.has(x.id)) })
    bumpCounts(list.id, -removedTodo, -(n - removedTodo))
    setSelected(null)
    refreshListWidgets()
  }

  const clearDone = async () => {
    if (!list || !done.length || !canEdit) return
    if (!(await confirmDestructive(`Vider « ${list.doneLabel} » ?`, `${done.length} élément${done.length > 1 ? "s sortent" : " sort"} de la liste ; les plumes sont gardées.`, "Vider"))) return
    await api(`/api/lists/${list.id}/items?done=1`, { method: "DELETE" }).catch(() => {})
    setEntries((s) => s && { ...s, items: s.items.filter((x) => !x.done) })
    bumpCounts(list.id, 0, -done.length)
  }

  const row = (e: ListEntry) => {
    const veiled = isVeiled(e)
    const accent = list ? listLook(list.icon, list.name, list.color).tone.base : palette.teal
    return (
      <Pressable
        key={e.id}
        onPress={() => (selecting ? toggleSelected(e.id) : router.push(`/bookmark/${e.id}`))}
        onLongPress={() => canEdit && toggleSelected(e.id)}
        style={({ pressed }) => [
          { height: e.done ? 66 : 74, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 10, paddingRight: 12, transform: [{ scale: pressed ? 0.98 : 1 }] },
          e.done ? inset(palette) : raised(palette, 0.7),
          selected?.has(e.id) ? { borderWidth: 2, borderColor: palette.teal } : null,
        ]}
      >
        {e.image ? (
          <Thumb src={e.image} blur={veiled} style={{ width: e.done ? 46 : 54, height: e.done ? 46 : 54, borderRadius: e.done ? 13 : 15, opacity: e.done ? 0.55 : 1 }} />
        ) : (
          <View style={[{ width: e.done ? 46 : 54, height: e.done ? 46 : 54, borderRadius: e.done ? 13 : 15, alignItems: "center", justifyContent: "center", opacity: e.done ? 0.55 : 1 }, inset(palette)]}>
            <ListIcon icon={list?.icon} name={list?.name} tone={list?.color} size={20} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text
            numberOfLines={e.done ? 1 : 2}
            style={{ fontSize: 14, lineHeight: 18, fontWeight: e.done ? "600" : "700", color: e.done ? palette.sub : palette.ink, textDecorationLine: e.done ? "line-through" : "none" }}
          >
            {veiled ? "Contenu voilé" : e.title}
          </Text>
          <Text numberOfLines={1} style={{ fontFamily: fonts.mono, fontSize: 10.5, color: palette.sub, marginTop: 3 }}>
            {e.done && e.doneAt ? `${list?.doneLabel.toLowerCase()} ${when(e.doneAt)}` : [veiled ? "" : domain(e.url) || typeLabel(e.type), added(e.addedAt)].filter(Boolean).join(" · ")}
          </Text>
        </View>
        {/* Read only: no box to tick, only the ticks already made. */}
        {!canEdit ? (
          e.done ? (
            <View accessibilityLabel={`${list?.doneLabel}`} style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: alpha(accent, 0.18) }}>
              <Check size={18} color={accent} strokeWidth={3} />
            </View>
          ) : null
        ) : (
        <Pressable
          onPress={() => (selecting ? toggleSelected(e.id) : void toggle(e))}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: e.done }}
          accessibilityLabel={e.done ? `Décocher ${veiled ? "ce contenu voilé" : e.title}` : `Cocher ${veiled ? "ce contenu voilé" : e.title}`}
          hitSlop={8}
          style={({ pressed }) => [
            { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.92 : 1 }] },
            e.done ? { backgroundColor: accent, boxShadow: "inset 2px 2px 5px rgba(0,0,0,0.25)" } : raised(palette, 0.55),
          ]}
        >
          {e.done ? <Check size={18} color="#fff" strokeWidth={3} /> : null}
        </Pressable>
        )}
      </Pressable>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: 18, paddingBottom: 4 }}>
        {/* The title centred on the screen: the + sits on the right, the same room kept free on the left. */}
        <View style={{ justifyContent: "center" }}>
          <View pointerEvents="box-none" style={{ paddingHorizontal: 54 }}>
            <Title>Listes</Title>
          </View>
          {/* Your own lists, besides the four the app starts with: name, icon, and what "done" is called. */}
          <Pressable
            onPress={() => setEditing(null)}
            accessibilityRole="button"
            accessibilityLabel="Créer une liste"
            hitSlop={6}
            style={({ pressed }) => [{ position: "absolute", right: 0, width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.95 : 1 }] }, raised(palette, 0.6)]}
          >
            <Plus size={20} color={palette.ink} strokeWidth={2.2} />
          </Pressable>
        </View>
        {lists?.length ? (
          <Text style={{ fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.4, color: palette.sub, marginTop: 6, textAlign: "center" }}>
            {lists.length} LISTE{lists.length > 1 ? "S" : ""} · {lists.reduce((n, l) => n + l.todo, 0)} À FAIRE
          </Text>
        ) : null}
      </View>

      {lists === null && listsFailed ? (
        <View style={{ alignItems: "center", gap: 14, marginTop: 40, paddingHorizontal: 24 }}>
          <Muted style={{ textAlign: "center" }}>Impossible de charger tes listes. Vérifie la connexion.</Muted>
          <Button label="Réessayer" kind="ghost" onPress={() => void loadLists()} />
        </View>
      ) : lists === null ? (
        <ActivityIndicator color={palette.teal} style={{ marginTop: 40 }} />
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 18 }}>
            <ListTabs
              lists={lists}
              current={list?.id ?? null}
              onPick={(id) => {
                setCurrent(id)
                setShowDone(false)
              }}
              onEdit={(l) => (!l.role || l.role === "owner") && setEditing(l)}
            />
            <Pressable
              onPress={() => setEditing(null)}
              accessibilityRole="button"
              accessibilityLabel="Nouvelle liste"
              style={[{ height: 38, flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 19, paddingHorizontal: 14 }, raised(palette, 0.5)]}
            >
              <Plus size={15} color={palette.teal} strokeWidth={2.6} />
              <Text style={{ fontSize: 13, fontWeight: "800", color: palette.teal }}>Nouvelle</Text>
            </Pressable>
            {lists.filter((l) => !l.role || l.role === "owner").length > 1 ? (
              <Pressable
                onPress={() => setOrdering(true)}
                accessibilityRole="button"
                accessibilityLabel="Réorganiser les listes"
                style={({ pressed }) => [{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.92 : 1 }] }, raised(palette, 0.5)]}
              >
                <ArrowUpDown size={16} color={palette.ink} strokeWidth={2.4} />
              </Pressable>
            ) : null}
          </ScrollView>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 2, paddingBottom: 120, gap: 14 }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                tintColor={palette.teal}
                colors={[palette.teal]}
                onRefresh={async () => {
                  setRefreshing(true)
                  await Promise.all([loadLists(), listId ? loadEntries(listId) : null])
                  setRefreshing(false)
                }}
              />
            }
          >
            {!list ? (
              <Muted style={{ textAlign: "center", marginTop: 40 }}>Aucune liste. Crée-en une avec « Nouvelle ».</Muted>
            ) : items === null && entriesFailed === list.id ? (
              <View style={{ alignItems: "center", gap: 14, marginTop: 40, paddingHorizontal: 24 }}>
                <Muted style={{ textAlign: "center" }}>Impossible de charger cette liste. Vérifie la connexion.</Muted>
                <Button
                  label="Réessayer"
                  kind="ghost"
                  onPress={() => {
                    setEntriesFailed(null)
                    void loadEntries(list.id)
                  }}
                />
              </View>
            ) : items === null ? (
              <ActivityIndicator color={palette.teal} style={{ marginTop: 40 }} />
            ) : (
              <>
                <Pressable onLongPress={() => isMine && setEditing(list)} accessibilityHint={isMine ? "Appui long pour modifier la liste" : undefined} style={{ marginBottom: 8 }}>
                  <ListCover
                    list={list}
                    action={
                      Platform.OS === "android"
                        ? {
                            icon: <HousePlus size={19} color="#fff" strokeWidth={2.2} />,
                            label: `Ajouter « ${list.name} » à l'écran d'accueil`,
                            onPress: async () => {
                              if (!(await pinListWidget(list.id)))
                                void notice(
                                  "Ajout direct indisponible",
                                  "Ton écran d'accueil ne permet pas l'ajout depuis une app. Appui long sur l'écran d'accueil, puis Widgets, Muninn, « Liste Muninn » : il affichera ta première liste."
                                )
                            },
                          }
                        : undefined
                    }
                  />
                </Pressable>
                {list.owner ? (
                  <Pressable onPress={() => router.push(`/user/${list.owner!.username}`)} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: -2, marginBottom: 4, marginLeft: 4 }}>
                    <Avatar src={list.owner.avatar} name={list.owner.displayName || list.owner.username} size={22} />
                    <Text style={{ fontSize: 12.5, color: palette.sub }}>
                      Liste de {list.owner.displayName || `@${list.owner.username}`} · {list.role === "read" ? "lecture seule" : "tu peux la modifier"}
                    </Text>
                  </Pressable>
                ) : list.sharedWith ? (
                  <Text style={{ fontSize: 12.5, color: palette.sub, marginTop: -2, marginBottom: 4, marginLeft: 6 }}>
                    Partagée avec {list.sharedWith} ami{list.sharedWith > 1 ? "s" : ""} · appui long sur la carte pour gérer
                  </Text>
                ) : null}
                {todo.length === 0 ? (
                  <View style={{ alignItems: "center", padding: 22, gap: 6 }}>
                    <Text style={{ fontWeight: "600", color: alpha(palette.ink, 0.75) }}>{done.length ? "Tout est fait." : "Rien pour l'instant."}</Text>
                    <Muted style={{ textAlign: "center", fontSize: 13, lineHeight: 19 }}>
                      Ajoute des plumes à « {list.name} » en les enregistrant, depuis leur fiche, ou en sélection multiple sur l&apos;accueil.
                    </Muted>
                  </View>
                ) : (
                  todo.map(row)
                )}

                {done.length ? (
                  <>
                    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 6, paddingTop: 6 }}>
                      <Pressable onPress={() => setShowDone((v) => !v)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }} accessibilityRole="button">
                        {showDone ? <ChevronDown size={16} color={alpha(palette.ink, 0.5)} /> : <ChevronRight size={16} color={alpha(palette.ink, 0.5)} />}
                        <Text style={{ fontSize: 11, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase", color: palette.sub }}>
                          {list.doneLabel} · {done.length}
                        </Text>
                      </Pressable>
                      {canEdit ? (
                        <Text onPress={clearDone} style={{ fontSize: 13, fontWeight: "700", color: palette.sub }}>
                          Vider
                        </Text>
                      ) : null}
                    </View>
                    {showDone ? done.map(row) : null}
                  </>
                ) : null}
              </>
            )}
          </ScrollView>
        </>
      )}

      {selecting ? (
        // The selection bar takes the tab bar's place (it slides away meanwhile).
        <View
          style={[
            { position: "absolute", left: 14, right: 14, bottom: Math.max(insets.bottom, 12) + 4, borderRadius: 26, padding: 8, flexDirection: "row", alignItems: "center", gap: 6 },
            raised(palette, 0.9),
          ]}
        >
          <Pressable onPress={() => setSelected(null)} hitSlop={6} style={{ paddingHorizontal: 12, height: 40, justifyContent: "center" }} accessibilityRole="button">
            <Text style={{ fontWeight: "700", color: palette.sub }}>Annuler</Text>
          </Pressable>
          <Text style={{ flex: 1, textAlign: "center", fontWeight: "800", color: palette.ink }}>{selected.size} sélectionnée{selected.size > 1 ? "s" : ""}</Text>
          <Pressable
            onPress={() => setSelected(selected.size === (items?.length ?? 0) ? new Set() : new Set((items ?? []).map((x) => x.id)))}
            hitSlop={6}
            style={{ paddingHorizontal: 12, height: 40, justifyContent: "center" }}
            accessibilityRole="button"
          >
            <Text style={{ fontWeight: "700", color: palette.teal }}>{selected.size === (items?.length ?? 0) && selected.size > 0 ? "Aucune" : "Tout"}</Text>
          </Pressable>
          <Pressable
            onPress={() => void removeSelected()}
            disabled={!selected.size}
            accessibilityRole="button"
            style={({ pressed }) => [{ height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: palette.coral, justifyContent: "center", opacity: selected.size ? (pressed ? 0.8 : 1) : 0.4 }]}
          >
            <Text style={{ fontWeight: "800", color: "#fff" }}>Retirer</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Only my own lists move; the ones friends share stay after them. */}
      <ReorderSheet
        visible={ordering}
        title="Ordre des listes"
        endpoint="/api/lists/order"
        items={(lists ?? []).filter((l) => !l.role || l.role === "owner").map((l) => ({ id: l.id, name: l.name, icon: <ListIcon icon={l.icon} name={l.name} tone={l.color} size={20} /> }))}
        onClose={() => setOrdering(false)}
        onSaved={() => void loadLists()}
      />

      <ListEditor
        editing={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(l) => {
          setLists((ls) => (ls?.some((x) => x.id === l.id) ? ls.map((x) => (x.id === l.id ? { ...x, ...l } : x)) : [...(ls ?? []), l]))
          setCurrent(l.id)
        }}
        onDeleted={(id) => {
          setLists((ls) => ls?.filter((x) => x.id !== id) ?? ls)
          if (current === id) setCurrent(null)
        }}
      />
    </View>
  )
}

const GLIDE = { damping: 17, stiffness: 190, mass: 0.7 }
const PRESS = { damping: 14, stiffness: 320, mass: 0.5 }
const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

/**
 * The list tabs, each in its own colour. The chosen one sits on a pill of
 * that colour; picking another slides the pill across to it, stretching to
 * its width and turning to its colour on the way. Every tab sinks under the
 * finger.
 */
function ListTabs({ lists, current, onPick, onEdit }: { lists: List[]; current: string | null; onPick: (id: string) => void; onEdit: (l: List) => void }) {
  const [boxes, setBoxes] = useState<Record<string, { x: number; w: number }>>({})
  const chosen = lists.find((l) => l.id === current)
  const box = chosen ? boxes[chosen.id] : undefined
  const tone = chosen ? listLook(chosen.icon, chosen.name, chosen.color).tone : null
  const x = useSharedValue(0)
  const w = useSharedValue(0)
  const color = useSharedValue(tone?.chip ?? "transparent")
  const placed = useRef(false)

  useEffect(() => {
    if (!box || !tone) return
    if (!placed.current) {
      x.value = box.x
      w.value = box.w
      color.value = tone.chip
      placed.current = true
      return
    }
    x.value = withSpring(box.x, GLIDE)
    w.value = withSpring(box.w, GLIDE)
    color.value = withTiming(tone.chip, { duration: 260 })
  }, [box, tone, x, w, color])

  const pill = useAnimatedStyle(() => ({
    width: w.value,
    transform: [{ translateX: x.value }],
    backgroundColor: color.value,
  }))

  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      {box ? (
        <Animated.View
          pointerEvents="none"
          style={[{ position: "absolute", left: 0, top: 0, height: 38, borderRadius: 19, boxShadow: "inset 0px 1px 0px rgba(255,255,255,0.35)" }, pill]}
        />
      ) : null}
      {lists.map((l) => (
        <ListTab
          key={l.id}
          list={l}
          on={l.id === current}
          onPress={() => onPick(l.id)}
          onLongPress={() => onEdit(l)}
          onLayout={(lx, lw) => setBoxes((b) => (b[l.id]?.x === lx && b[l.id]?.w === lw ? b : { ...b, [l.id]: { x: lx, w: lw } }))}
        />
      ))}
    </View>
  )
}

function ListTab({ list, on, onPress, onLongPress, onLayout }: { list: List; on: boolean; onPress: () => void; onLongPress: () => void; onLayout: (x: number, w: number) => void }) {
  const { palette } = usePrefs()
  const press = useSharedValue(0)
  const lit = useDerivedValue(() => withTiming(on ? 1 : 0, { duration: 220 }))
  const body = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.07 * press.value }] }))
  // The tab's own relief fades out as the coloured pill arrives under it.
  const relief = useAnimatedStyle(() => ({ opacity: 1 - lit.value }))
  const name = useAnimatedStyle(() => ({ color: interpolateColor(lit.value, [0, 1], [palette.ink, "#FFFFFF"]) }))
  const count = useAnimatedStyle(() => ({ color: interpolateColor(lit.value, [0, 1], [palette.sub, "#FFFFFF"]) }))
  return (
    <AnimatedPressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => (press.value = withSpring(1, PRESS))}
      onPressOut={() => (press.value = withSpring(0, PRESS))}
      onLayout={(e) => onLayout(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityHint="Appui long pour modifier la liste"
      style={[{ height: 38, flexDirection: "row", alignItems: "center", gap: 7, borderRadius: 19, paddingHorizontal: 14 }, body]}
    >
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: 19 }, raised(palette, 0.5), relief]} />
      <ListIcon icon={list.icon} name={list.name} tone={list.color} size={16} color={on ? "#fff" : undefined} />
      <Animated.Text style={[{ fontFamily: sansFamily("800"), fontSize: 13 }, name]}>{list.name}</Animated.Text>
      {list.todo ? <Animated.Text style={[{ fontFamily: sansFamily("800"), fontSize: 13, fontVariant: ["tabular-nums"] }, count]}>{list.todo}</Animated.Text> : null}
    </AnimatedPressable>
  )
}
