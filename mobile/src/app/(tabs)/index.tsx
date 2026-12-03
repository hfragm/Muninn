import { ChevronLeft, CloudOff, Glasses, Rainbow, Search, X } from "lucide-react-native"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ActivityIndicator, BackHandler, Pressable, RefreshControl, ScrollView, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { LinearGradient } from "expo-linear-gradient"
import { router, useFocusEffect, useLocalSearchParams } from "expo-router"
import { FlashList, type FlashListRef } from "@shopify/flash-list"
import { BookmarkCard } from "@/components/BookmarkCard"
import { SelectionBar } from "@/components/SelectionBar"
import { ColorFilter } from "@/components/ColorFilter"
import { Chip, Field, Muted, Segmented, Title } from "@/components/ui"
import { NO_FILTERS, usePanicTaps, usePrefs } from "@/lib/prefs"
import { cacheGrid, isNetworkError, purgeLegacyCaches, readCachedGrid, useOutboxCount } from "@/lib/offline"
import { useRefreshOnReturn } from "@/lib/refresh"
import { api } from "@/lib/session"
import { alpha, glass, inset, raised, SPECTRUM } from "@/lib/theme"
import type { Bookmark, Collection } from "@/lib/types"
import { typeLabel } from "@/lib/labels"
import { ItemIcon } from "@/components/ItemIcon"
import { useHideTabBar } from "@/lib/tabBar"
import { useScrollToTop } from "@/lib/scrollTop"
import { ROW, SEEN_PERCENT, setGridCovered, setSeenVideos } from "@/lib/videoTurn"

const PAGE = 24
/** The most /api/bookmarks returns in one request. */
const MAX_PAGE = 100
const TYPES = ["link", "article", "image", "note"] as const

export default function Home() {
  const { palette, filters, setFilters, nsfwParams, namesParams, nsfwEnabled, nsfwMode, panicEpoch, activeLens, refreshSettings, shownName, isSensitive, isVeiled } = usePrefs()
  // What the grid request actually included: veiled fetches NSFW too, so its
  // offline copy must never be the one shown when NSFW is hidden.
  const gridHasNsfw = nsfwMode !== "hidden"
  // The copy earlier versions kept had sensitive plumes in clear.
  useEffect(() => {
    void purgeLegacyCaches()
  }, [])
  const insets = useSafeAreaInsets()
  // Tagged with the panic epoch they were loaded under: a panic must blank the
  // grid this instant, not when the refetch lands.
  const [grid, setGrid] = useState<{ epoch: number; items: Bookmark[] }>({ epoch: 0, items: [] })
  const items = useMemo(() => (grid.epoch === panicEpoch ? grid.items : []), [grid, panicEpoch])
  const [collections, setCollections] = useState<Collection[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [more, setMore] = useState(true)
  const [error, setError] = useState<string | null>(null)
  /** When the grid on screen comes from the offline copy: when it was saved. */
  const [offlineSince, setOfflineSince] = useState<number | null>(null)
  const outbox = useOutboxCount()
  // Rainbow view: the hue the grid has scrolled to, once the strip is out of sight.
  const [rainbowAt, setRainbowAt] = useState<number | null>(null)
  // Multi-select: a long press on a card starts it; empty means off.
  const [selected, setSelected] = useState<string[]>([])
  const selecting = selected.length > 0
  // A tap on the Home tab while on it: back to the top of the grid.
  const gridRef = useRef<FlashListRef<Bookmark>>(null)
  useScrollToTop("index", useCallback(() => gridRef.current?.scrollToOffset({ offset: 0, animated: true }), []))
  useHideTabBar("home", selecting)
  const [batchProblem, setBatchProblem] = useState<string | null>(null)
  const [batchBusy, setBatchBusy] = useState(false)
  const selection = useMemo(
    () => ({
      active: selecting,
      isSelected: (id: string) => selected.includes(id),
      toggle: (id: string) => {
        if (!batchBusy) setSelected((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
      },
      start: (id: string) => {
        if (batchBusy) return
        setBatchProblem(null)
        setSelected([id])
      },
    }),
    [selected, selecting, batchBusy]
  )

  // Android's back button leaves selection mode before leaving the screen.
  useFocusEffect(
    useCallback(() => {
      if (!selecting) return
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        setSelected([])
        return true
      })
      return () => sub.remove()
    }, [selecting])
  )
  // Inside a folder opened from Collections, Back returns to the folders.
  // Links from the gallery widget: muninn://?folder=<id> opens that folder,
  // muninn://?all=1 all the plumes. The filters live in PrefsProvider, so
  // they change in an effect, not while this screen renders.
  const link = useLocalSearchParams<{ folder?: string; all?: string }>()
  useEffect(() => {
    if (link.folder) setFilters({ ...NO_FILTERS, collection: link.folder, folder: true })
    else if (link.all) setFilters(NO_FILTERS)
  }, [link.folder, link.all, setFilters])

  const leaveFolder = useCallback(() => {
    setFilters({ collection: "" })
    router.navigate("/collections")
  }, [setFilters])
  useFocusEffect(
    useCallback(() => {
      if (selecting || !filters.folder) return
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        leaveFolder()
        return true
      })
      return () => sub.remove()
    }, [selecting, filters.folder, leaveFolder])
  )
  const [q, setQ] = useState(filters.q)
  // Follow outside changes to the query (a panic clears it) without an effect.
  const [seenQ, setSeenQ] = useState(filters.q)
  if (filters.q !== seenQ) {
    setSeenQ(filters.q)
    setQ(filters.q)
  }
  const loadingMore = useRef(false)
  // Each request carries an id; a slow answer to an old filter set is dropped.
  const requestId = useRef(0)

  // Search is debounced; the other filters apply at once.
  useEffect(() => {
    const t = setTimeout(() => setFilters({ q }), 300)
    return () => clearTimeout(t)
  }, [q, setFilters])

  const params = useCallback(
    (offset: number, limit = PAGE) => {
      const p = nsfwParams()
      const f = filters
      if (f.q) p.set("q", f.q)
      if (f.type) p.set("type", f.type)
      if (f.tag) p.set("tag", f.tag)
      if (f.collection) p.set("collection", f.collection)
      if (f.hue !== null) {
        p.set("hue", String(f.hue))
        p.set("hueRange", String(f.hueRange))
      }
      // The default order is left unsaid, so an active lens can apply its own (Titre A à Z).
      if (f.sort !== "createdAt") p.set("sort", f.sort)
      p.set("limit", String(limit))
      p.set("offset", String(offset))
      return p
    },
    [filters, nsfwParams]
  )

  const unfiltered = !(filters.q || filters.type || filters.tag || filters.collection || filters.hue !== null)

  // `limit` above a page: a silent refresh keeps what was already scrolled in.
  const load = useCallback((limit = PAGE) => {
    const id = ++requestId.current
    // The server sends at most MAX_PAGE per request: a refresh that must keep
    // more than that (scrolled far, then back from a plume) asks in slices,
    // or the grid was cut at 100 with no way to load the rest.
    const fetchAll = async (): Promise<Bookmark[]> => {
      const out: Bookmark[] = []
      for (let offset = 0; offset < limit; offset += MAX_PAGE) {
        const take = Math.min(MAX_PAGE, limit - offset)
        const page = await api<Bookmark[]>(`/api/bookmarks?${params(offset, take)}`)
        const got = Array.isArray(page) ? page : []
        out.push(...got)
        if (got.length < take) break
      }
      return out
    }
    return fetchAll()
      .then((data) => {
        if (id !== requestId.current) return
        const items = data
        setGrid({ epoch: panicEpoch, items })
        setMore(items.length === limit)
        setError(null)
        setOfflineSince(null)
        // Keep the plain grid for offline use, one copy per NSFW state.
        if (unfiltered) void cacheGrid(gridHasNsfw, items, isSensitive)
      })
      .catch(async (e) => {
        if (id !== requestId.current) return
        // No network: show the last grid saved for the *current* NSFW state.
        const cached = isNetworkError(e) && unfiltered ? await readCachedGrid(gridHasNsfw) : null
        if (id !== requestId.current) return
        if (cached) {
          setGrid({ epoch: panicEpoch, items: cached.items })
          setMore(false)
          setOfflineSince(cached.savedAt)
          setError(null)
        } else {
          setError(isNetworkError(e) ? "Pas de réseau." : e instanceof Error ? e.message : "Erreur réseau")
        }
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false)
      })
  }, [params, panicEpoch, unfiltered, gridHasNsfw, isSensitive])

  useEffect(() => {
    void load()
  }, [load])

  // Back on the grid (from a bookmark, the add sheet, another tab, or the app
  // coming back to the front): fetch again, so changes made here or on the
  // website show without a pull. Not mid-selection: the cards must stay put.
  const shown = useRef(0)
  const holdRefresh = useRef(false)
  useEffect(() => {
    shown.current = items.length
    holdRefresh.current = selecting || batchBusy
  }, [items.length, selecting, batchBusy])
  useRefreshOnReturn(
    useCallback(() => {
      if (holdRefresh.current || loadingMore.current) return
      void load(Math.max(PAGE, Math.ceil(shown.current / PAGE) * PAGE))
    }, [load])
  )

  // On focus, not just on mount: a collection created or renamed under Plus
  // must show up here when you come back.
  useFocusEffect(
    useCallback(() => {
      api<Collection[]>(`/api/collections?${namesParams()}`)
        .then((d) => setCollections(Array.isArray(d) ? d : []))
        .catch(() => {})
      // panicEpoch: refetch after a panic too.
    }, [nsfwEnabled, panicEpoch]) // eslint-disable-line react-hooks/exhaustive-deps
  )

  const loadMore = async () => {
    if (!more || loadingMore.current || loading) return
    loadingMore.current = true
    const id = requestId.current
    try {
      const data = await api<Bookmark[]>(`/api/bookmarks?${params(items.length)}`)
      if (id !== requestId.current) return
      setGrid((g) => ({ epoch: g.epoch, items: [...g.items, ...data] }))
      setMore(data.length === PAGE)
    } catch {
      // The next scroll will retry.
    } finally {
      loadingMore.current = false
    }
  }

  // The videos seen, for the silent loop (lib/videoTurn): the cards at least
  // 60 % on screen with a video that may play, in reading order — top to
  // bottom, then left to right, tops a few points apart counting as one row.
  const isVeiledRef = useRef(isVeiled)
  useEffect(() => {
    isVeiledRef.current = isVeiled
    // « Voilé » switched on or off: which cards may play changed under a still list.
    gridRef.current?.recomputeViewableItems()
  }, [isVeiled])
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { item: Bookmark; index: number | null }[] }) => {
    const cards = viewableItems
      .filter(({ item, index }) => index != null && !!item.image && !!item.video && !isVeiledRef.current(item))
      .map(({ item, index }) => {
        const at = gridRef.current?.getLayout(index as number)
        return { id: item.id, x: at?.x ?? 0, y: at?.y ?? (index as number) }
      })
      .sort((a, b) => a.y - b.y)
    const rows: (typeof cards)[] = []
    for (const c of cards) {
      const row = rows[rows.length - 1]
      if (row && c.y - row[0].y < ROW) row.push(c)
      else rows.push([c])
    }
    setSeenVideos(rows.flatMap((row) => row.sort((a, b) => a.x - b.x)).map((c) => c.id))
  }, [])
  const viewabilityConfig = useMemo(() => ({ itemVisiblePercentThreshold: SEEN_PERCENT }), [])
  // Another screen over the grid (a plume, the add sheet, another tab): hold the video.
  useFocusEffect(
    useCallback(() => {
      setGridCovered(false)
      return () => setGridCovered(true)
    }, [])
  )
  // Leaving the grid for good: no card is seen any more.
  useEffect(() => () => setSeenVideos([]), [])

  const renderCard = useCallback(
    ({ item }: { item: Bookmark }) => (
      <View style={{ paddingHorizontal: 7 }}>
        <BookmarkCard bookmark={item} selection={selection} />
      </View>
    ),
    [selection]
  )

  const onTitle = usePanicTaps("title", () => {})
  const activeCollection = collections.find((c) => c.id === filters.collection)
  const filtered = !!(filters.q || filters.type || filters.tag || filters.collection || filters.hue !== null)

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
    {/* Virtualised: only the cards near the screen stay mounted. The plain
        ScrollView kept every loaded card and its decoded image alive, so the
        grid slowed down with each page (60 % janky frames past 200 cards). */}
    <FlashList
      ref={gridRef}
      data={loading || error ? [] : items}
      keyExtractor={(b) => b.id}
      renderItem={renderCard}
      extraData={selection}
      masonry
      numColumns={2}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={onViewableItemsChanged}
      // Card heights settle only when each image has loaded. By default the
      // masonry layout then moves cards to the shorter column, and the list
      // shifts the scroll offset to keep what is visible in place: together,
      // a fast fling runs away and scrolling up gets pushed back down. Fixed
      // columns and an untouched offset keep the scroll where the finger put it.
      optimizeItemArrangement={false}
      maintainVisibleContentPosition={{ disabled: true }}
      style={{ flex: 1, backgroundColor: palette.paper }}
      contentContainerStyle={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 128, paddingHorizontal: 11 }}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={200}
      onEndReached={() => void loadMore()}
      onEndReachedThreshold={1}
      onScroll={({ nativeEvent: n }) => {
        if (filters.sort === "hue" && items.length) {
          // Roughly which card is at the top: the share scrolled, mapped onto the list.
          const ratio = Math.max(0, n.contentOffset.y - 250) / Math.max(1, n.contentSize.height - n.layoutMeasurement.height - 250)
          const b = items[Math.min(items.length - 1, Math.floor(ratio * items.length))]
          const at = n.contentOffset.y < 250 || b?.colorHue == null || (b.colorSat ?? 0) < 12 ? null : Math.round(b.colorHue / 5) * 5
          if (at !== rainbowAt) setRainbowAt(at)
        }
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={palette.teal}
          colors={[palette.teal]}
          onRefresh={async () => {
            setRefreshing(true)
            await load()
            setRefreshing(false)
          }}
        />
      }
      ListHeaderComponent={
      <View style={{ marginHorizontal: -11 }}>
      {selecting ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingBottom: 10, minHeight: 44 }}>
          <Pressable onPress={() => setSelected([])} accessibilityLabel="Quitter la sélection" hitSlop={10}>
            <X size={22} color={palette.ink} />
          </Pressable>
          <Text style={{ flex: 1, fontSize: 18, fontWeight: "650" as never, color: palette.ink }}>
            {selected.length} sélectionné{selected.length > 1 ? "s" : ""}
          </Text>
          <Text
            onPress={() => setSelected(selected.length === items.length ? [] : items.map((b) => b.id))}
            style={{ color: palette.teal, fontWeight: "600", fontSize: 14 }}
          >
            {selected.length === items.length ? "Aucun" : `Tout (${items.length})`}
          </Text>
        </View>
      ) : null}
      {batchProblem ? <Text style={{ color: palette.coral, fontSize: 12.5, paddingHorizontal: 18, paddingBottom: 8 }}>{batchProblem}</Text> : null}
      {/* As in the redesign: the title alone on its line, as wide as it goes; search and the two round buttons below. */}
      <View style={{ display: selecting ? "none" : "flex", justifyContent: "center", paddingHorizontal: 18, paddingBottom: 12 }}>
        {/* In a folder: back on the left, the name centred with the same room kept on both sides, as on the other pages. */}
        <View pointerEvents="box-none" style={{ paddingHorizontal: filters.folder ? 54 : 0 }}>
          <Title onPress={onTitle}>
            {activeCollection ? shownName("collection", activeCollection) : filters.folder ? "Collection voilée" : "Muninn"}
          </Title>
        </View>
        {filters.folder ? (
          <Pressable
            onPress={leaveFolder}
            accessibilityLabel="Retour aux collections"
            hitSlop={8}
            style={({ pressed }) => [{ position: "absolute", left: 18, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.95 : 1 }] }, raised(palette, 0.6)]}
          >
            <ChevronLeft size={22} color={palette.ink} strokeWidth={2.2} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 18, marginBottom: 10 }}>
        <Field
          value={q}
          onChangeText={setQ}
          placeholder="Rechercher"
          returnKeyType="search"
          autoCorrect={false}
          left={<Search size={15} color={alpha(palette.ink, 0.4)} />}
          right={
            q ? (
              <Pressable onPress={() => setQ("")} accessibilityRole="button" accessibilityLabel="Effacer la recherche" hitSlop={10} style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: alpha(palette.ink, 0.08) }}>
                <X size={13} color={palette.sub} strokeWidth={2.6} />
              </Pressable>
            ) : null
          }
          containerStyle={{ flex: 1 }}
        />
        <Pressable
          onPress={() => setFilters({ sort: filters.sort === "hue" ? "createdAt" : "hue" })}
          accessibilityRole="switch"
          accessibilityState={{ checked: filters.sort === "hue" }}
          accessibilityLabel="Classer par couleur"
          style={[{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }, filters.sort === "hue" ? inset(palette) : raised(palette, 0.6)]}
        >
          <Rainbow size={20} color={filters.sort === "hue" ? palette.prune : palette.ink} strokeWidth={1.8} />
        </Pressable>
        <Pressable
          onPress={() => router.push("/lenses")}
          accessibilityLabel="Lentilles"
          style={[{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }, raised(palette, 0.6)]}
        >
          <Glasses size={20} color={palette.ink} strokeWidth={1.8} />
        </Pressable>
      </View>

      {activeLens && !selecting ? (
        // A lens is filtering the grid: say which, and let it go in one tap.
        <View style={{ flexDirection: "row", paddingHorizontal: 18, paddingBottom: 10 }}>
          <View style={[{ flexDirection: "row", alignItems: "center", gap: 7, height: 32, borderRadius: 16, paddingLeft: 12, paddingRight: 4 }, glass, { backgroundColor: alpha(palette.teal, 0.1) }]}>
            <ItemIcon icon={activeLens.icon} fallback="lucide:glasses" size={14} color={palette.teal} />
            <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.teal }}>Lentille : {activeLens.name}</Text>
            <Pressable
              onPress={async () => {
                await api("/api/lenses", { method: "PATCH", json: { activeLensId: null } }).catch(() => {})
                await refreshSettings()
                void load()
              }}
              accessibilityRole="button"
              accessibilityLabel={`Désactiver la lentille ${activeLens.name}`}
              hitSlop={8}
              style={{ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" }}
            >
              <X size={14} color={palette.teal} strokeWidth={2.4} />
            </Pressable>
          </View>
        </View>
      ) : null}
      {/* Remounted when entering or leaving a folder, so it starts at its beginning instead of halfway along. */}
      <ScrollView key={filters.folder ? "folder" : "all"} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 18, paddingBottom: 10 }}>
        {/* The kinds, as the sunk switch of the settings: the chosen one raised, sliding along. */}
        <Segmented
          fill={false}
          track={false}
          height={48}
          style={{ marginVertical: 2 }}
          accessibilityLabel="Type de plume"
          value={filters.type || (!filters.collection && !filters.tag ? "" : null)}
          onChange={(t) => setFilters(t ? { type: filters.type === t ? "" : t } : { type: "", collection: "", tag: "" })}
          options={[{ key: "", label: "Tout" }, ...TYPES.map((t) => ({ key: t as string, label: typeLabel(t) }))]}
        />
        <Chip label="A à Z" on={filters.sort === "title"} onPress={() => setFilters({ sort: filters.sort === "title" ? "createdAt" : "title" })} />
        {filters.tag ? <Chip label={`#${filters.tag}`} tone="teal" left={null} onPress={() => setFilters({ tag: "" })} /> : null}
        {/* Inside a folder the other collections are noise: the title says where we are. */}
        {(filters.folder ? [] : collections).map((c) => (
          <Chip
            key={c.id}
            left={<ItemIcon icon={c.icon} fallback="📁" size={15} color={filters.collection === c.id ? palette.paper : palette.sub} />}
            label={c.name}
            on={filters.collection === c.id}
            onPress={() => setFilters({ collection: filters.collection === c.id ? "" : c.id })}
          />
        ))}
      </ScrollView>

      <ColorFilter
        hue={filters.hue}
        range={filters.hueRange}
        onHue={(hue) => setFilters({ hue })}
        onRange={(hueRange) => setFilters({ hueRange })}
        count={filters.hue !== null && !loading ? items.length : undefined}
        onAnalysed={() => void load()}
      />

      {offlineSince !== null || outbox > 0 ? (
        <View style={{ marginHorizontal: 18, marginBottom: 10, borderRadius: 10, backgroundColor: palette.muted, paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <CloudOff size={14} color={alpha(palette.ink, 0.55)} />
          <Text style={{ flex: 1, fontSize: 12, color: alpha(palette.ink, 0.65) }}>
            {offlineSince !== null
              ? `Hors ligne · grille du ${new Date(offlineSince).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
              : "En ligne"}
            {outbox > 0 ? ` · ${outbox} plume${outbox > 1 ? "s" : ""} en attente d'envoi` : ""}
          </Text>
        </View>
      ) : null}
      </View>
      }
      ListEmptyComponent={
      loading ? (
        <ActivityIndicator color={palette.teal} style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={{ alignItems: "center", padding: 32, gap: 8 }}>
          <Muted>{error}</Muted>
          <Text onPress={() => void load()} style={{ color: palette.teal, fontWeight: "600" }}>
            Réessayer
          </Text>
        </View>
      ) : items.length === 0 ? (
        <View style={{ alignItems: "center", padding: 32, gap: 6 }}>
          <Text style={{ color: alpha(palette.ink, 0.7), fontWeight: "600" }}>{filtered ? "Aucun résultat" : "Aucune plume"}</Text>
          <Muted style={{ textAlign: "center", fontSize: 13 }}>
            {filters.hue !== null
              ? "Aucune image dont la couleur dominante tombe dans cette teinte."
              : filtered
                ? "Aucune plume ne correspond à ces filtres."
                : "Ajoute ta première plume avec le bouton +."}
          </Muted>
          {filtered ? (
            <Pressable onPress={() => setFilters({ q: "", type: "", tag: "", collection: "", hue: null })} style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 }}>
              <X size={13} color={palette.teal} />
              <Text style={{ color: palette.teal, fontWeight: "600" }}>Effacer les filtres</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null
      }
      ListFooterComponent={
        <>
          {more && items.length > 0 && !loading && !error ? <ActivityIndicator color={alpha(palette.ink, 0.3)} style={{ marginVertical: 16 }} /> : null}
          {selecting ? <View style={{ height: 90 }} /> : null}
        </>
      }
    />
    {filters.sort === "hue" && rainbowAt !== null && !selecting ? (
      <View pointerEvents="none" style={{ position: "absolute", top: insets.top + 4, left: 18, right: 18, height: 10 }}>
        <LinearGradient
          colors={SPECTRUM as unknown as [string, string, ...string[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ height: 6, marginTop: 4, borderRadius: 999, opacity: 0.9 }}
        />
        <View style={{ position: "absolute", top: 0, left: `${(rainbowAt / 360) * 100}%`, marginLeft: -7, width: 14, height: 14, borderRadius: 7, backgroundColor: `hsl(${rainbowAt}, 70%, 50%)`, borderWidth: 2, borderColor: "#fff" }} />
      </View>
    ) : null}
    {selecting ? (
      <SelectionBar
        selected={items.filter((b) => selected.includes(b.id))}
        onBusy={setBatchBusy}
        onDone={(problem) => {
          setSelected([])
          setBatchProblem(problem)
          void load()
        }}
      />
    ) : null}
    </View>
  )
}
