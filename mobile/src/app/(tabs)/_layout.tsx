import { Tabs, type BottomTabBarProps } from "expo-router/js-tabs"
import { router } from "expo-router"
import { Accelerometer } from "expo-sensors"
import { Ellipsis, FolderOpen, Home, ListChecks } from "lucide-react-native"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Canvas, Group, Path, PathOp, Skia } from "@shopify/react-native-skia"
import { AppState, Platform, Pressable, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { usePanicTaps, usePrefs, type PanicTrigger } from "@/lib/prefs"
import * as Network from "expo-network"
import { flushOutbox, loadOutboxCount } from "@/lib/offline"
import { alpha, inset } from "@/lib/theme"
import { CenterButton } from "@/components/CenterButton"
import { notice } from "@/components/Dialog"
import { usePageTint } from "@/lib/pageTint"
import { useTabBarHidden } from "@/lib/tabBar"
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated"
import { scrollToTop } from "@/lib/scrollTop"
import { LinearGradient } from "expo-linear-gradient"
import { useUnread } from "@/lib/unread"

/**
 * The web sidebar, folded into five tabs. The centre one is the web's floating
 * "Add" button. Everything else the sidebar held lives under "Plus".
 */
export default function TabsLayout() {
  useShakeToPanic()
  useOutboxSync()
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="collections" />
      <Tabs.Screen name="lists" />
      <Tabs.Screen name="more" />
    </Tabs>
  )
}

const TABS: { name: string; label: string; Icon: typeof Home; panic?: PanicTrigger }[] = [
  { name: "index", label: "Accueil", Icon: Home },
  // Took Discover's place, and its panic trigger with it (stored value unchanged).
  { name: "collections", label: "Collections", Icon: FolderOpen, panic: "discover" },
  { name: "lists", label: "Listes", Icon: ListChecks, panic: "lists" },
  { name: "more", label: "Plus", Icon: Ellipsis },
]

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const { palette, filters, setFilters, isDark } = usePrefs()
  const insets = useSafeAreaInsets()
  // Multi-select puts its own bar at the bottom: this one slides away meanwhile.
  const hidden = useTabBarHidden()
  const slide = useAnimatedStyle(() => ({
    opacity: withTiming(hidden ? 0 : 1, { duration: 180 }),
    transform: [{ translateY: withTiming(hidden ? 140 : 0, { duration: 220 }) }],
  }))
  const [barWidth, setBarWidth] = useState(0)
  const [fabCenter, setFabCenter] = useState<{ x: number; y: number; r: number } | null>(null)
  const route = state.routes[state.index]?.name
  // A folder opened from Collections shows on the home grid, filtered: the
  // bar says where the person is, in Collections, not on the home page.
  const inFolder = route === "index" && filters.folder
  const active = inFolder ? "collections" : route
  // A page can announce its own colour (the chosen list on Lists).
  const announced = usePageTint(active)

  const go = useCallback(
    (name: string) => {
      // Home from inside a folder: back to all the plumes.
      if (name === "index" && filters.folder) setFilters({ collection: "" })
      // Collections from inside a folder: back to the folders.
      const target = state.routes.find((r) => r.name === name)
      // The tab already shown: back to the top of its page.
      if (name === route && name === active) scrollToTop(name)
      else if (target) navigateToTab(target.key)
    },
    [state.routes, navigateToTab, filters.folder, setFilters, route, active]
  )

  // Notifications live under « Plus »: its tab carries the unread count.
  const unread = useUnread()
  const tab = (t: (typeof TABS)[number]) => <Tab key={t.name} {...t} on={active === t.name} badge={t.name === "more" ? unread : 0} go={go} />

  return (
    // Floats over the screen: pages scroll on behind the bar, seen through its light glass.
    <Animated.View pointerEvents={hidden ? "none" : "box-none"} style={[{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 14, paddingBottom: Math.max(insets.bottom, 12) }, slide]}>
      {/* The page fades into its own colour behind the bar: through bare
          translucency, text under the bar stayed readable (no real blur
          without a native module). */}
      <LinearGradient
        pointerEvents="none"
        colors={[alpha(palette.paper, 0), alpha(palette.paper, 0.85), palette.paper]}
        locations={[0, 0.45, 1]}
        style={{ position: "absolute", left: 0, right: 0, top: -36, bottom: 0 }}
      />
      {/* The bar and the bump around the + are one sheet, drawn behind the tabs. */}
      {barWidth && fabCenter ? <BarShape width={barWidth} fab={fabCenter} color={palette.surface} isDark={isDark} /> : null}
      <View
        onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
        style={{ height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingHorizontal: 6 }}
      >
        {tab(TABS[0])}
        {tab(TABS[1])}
        <Pressable
          onPress={() => router.push("/add")}
          accessibilityRole="button"
          accessibilityLabel="Ajouter une plume"
          onLayout={(e) => {
            const { x, y, width, height } = e.nativeEvent.layout
            setFabCenter({ x: x + width / 2, y: y + height / 2, r: width / 2 })
          }}
          style={({ pressed }) => ({ marginTop: -34, transform: [{ scale: pressed ? 0.95 : 1 }] })}
        >
          {({ pressed }) => <CenterButton pressed={pressed} tint={announced ?? palette[FAB_TINT[active] ?? "teal"]} />}
        </Pressable>
        {tab(TABS[2])}
        {tab(TABS[3])}
      </View>
    </Animated.View>
  )
}

/** Each tab lends the centre button a hint of its own colour. */
const FAB_TINT: Record<string, "teal" | "soleil" | "ciel" | "prune"> = {
  index: "teal",
  collections: "soleil",
  lists: "ciel",
  more: "prune",
}

function Tab({
  name,
  label,
  Icon,
  panic,
  on,
  badge,
  go,
}: (typeof TABS)[number] & { on: boolean; badge: number; go: (name: string) => void }) {
  const { palette } = usePrefs()
  const single = useCallback(() => go(name), [go, name])
  // A tab that is the panic trigger counts taps; any other tab navigates at once.
  const onPress = usePanicTaps(panic ?? ("none" as PanicTrigger), single)
  const color = on ? palette.teal : palette.sub
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={badge > 0 ? `${label}, ${badge} non lue${badge > 1 ? "s" : ""}` : label}
      accessibilityState={{ selected: on }}
      style={[{ width: 52, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }, on ? inset(palette) : null]}
    >
      <View>
        <Icon size={22} color={color} strokeWidth={on ? 2.1 : 1.8} />
        {badge > 0 ? (
          <View
            style={{
              position: "absolute",
              top: -4,
              right: -10,
              minWidth: 16,
              height: 16,
              paddingHorizontal: 4,
              borderRadius: 8,
              backgroundColor: palette.green,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: palette.paper, fontSize: 9.5, fontWeight: "700" }}>{badge > 99 ? "99+" : badge}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  )
}

/** The "secouer le téléphone" panic trigger. */
function useShakeToPanic() {
  const { panic, triggerPanic } = usePrefs()
  const armed = panic.enabled && panic.trigger === "shake" && Platform.OS !== "web"
  useEffect(() => {
    if (!armed) return
    let last = 0
    let hits = 0
    Accelerometer.setUpdateInterval(80)
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      const g = Math.sqrt(x * x + y * y + z * z)
      if (g < 2.2) return
      const now = Date.now()
      hits = now - last < 600 ? hits + 1 : 1
      last = now
      // Several hard jolts in a row: a deliberate shake, not a bump.
      if (hits >= 3) {
        hits = 0
        triggerPanic()
      }
    })
    return () => sub.remove()
  }, [armed, triggerPanic])
}

/** The limit is told once per launch, not at every return to the foreground. */
let limitTold = false

/**
 * Send bookmarks saved offline: at start, when the app comes back to the
 * foreground, and when the network returns. Refreshes the grid if any went out.
 */
function useOutboxSync() {
  const { setFilters } = usePrefs()
  useEffect(() => {
    const flush = () =>
      void flushOutbox().then(({ sent, duplicates, limited }) => {
        if (sent > 0) setFilters({})
        // Kept on the phone: they go out once the account can add plumes again.
        if (limited && !limitTold) {
          limitTold = true
          void notice("Limite de la formule gratuite", `${limited}\n\nLes plumes enregistrées hors ligne restent sur le téléphone en attendant.`)
        }
        // Saved offline, but the link was already there: nothing was added.
        if (duplicates > 0)
          void notice(
            "Déjà dans ta collection",
            duplicates > 1
              ? `${duplicates} plumes enregistrées hors ligne avaient un lien déjà présent : elles n'ont pas été ajoutées une seconde fois.`
              : "Une plume enregistrée hors ligne avait un lien déjà présent : elle n'a pas été ajoutée une seconde fois."
          )
      })
    void loadOutboxCount().then(flush)
    const app = AppState.addEventListener("change", (s) => {
      if (s === "active") flush()
    })
    const net = Platform.OS === "web" ? null : Network.addNetworkStateListener((n) => {
      if (n.isInternetReachable) flush()
    })
    return () => {
      app.remove()
      net?.remove()
    }
  }, [setFilters])
}

const BAR_HEIGHT = 70
/** How far the bump stands around the + button. */
const BUMP_MARGIN = 9
/** Radius of the rounded joins where the bump meets the bar. */
const FILLET = 12
/** Room around the shape for its shadows. */
const PAD = 30

/**
 * The tab bar and the bump around the + as one sheet: the bar's pill and a
 * circle around the button, merged, the joins rounded (a morphological
 * close: grow then shrink by FILLET, which fills the inner corners), then
 * one soft shadow all round. The + then reads as rising out of the bar
 * itself rather than floating above it.
 */
function BarShape(props: { width: number; fab: { x: number; y: number; r: number }; color: string; isDark: boolean }) {
  return Platform.OS === "web" ? <WebBarShape {...props} /> : <SkiaBarShape {...props} />
}

/**
 * The web preview's bar: Skia's web build lacks the image filters the sheet
 * needs (erode, dilate, drop shadows), so a pill and a disc around the +,
 * with CSS shadows. The bump's shadow is cast upward only, so it does not
 * fall across the pill.
 */
function WebBarShape({ width, fab, color, isDark }: { width: number; fab: { x: number; y: number; r: number }; color: string; isDark: boolean }) {
  const r = fab.r + BUMP_MARGIN
  const fill = alpha(color, isDark ? 0.92 : 0.9)
  const lo = isDark ? "rgba(0,0,0,0.55)" : "rgba(98,106,160,0.22)"
  const hi = isDark ? "rgba(0,0,0,0.4)" : "rgba(98,106,160,0.12)"
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 16, top: 14, width, height: BAR_HEIGHT }}>
      <View style={{ position: "absolute", left: fab.x - r, top: fab.y - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: fill, boxShadow: `0px -2px 6px ${hi}` }} />
      <View style={{ position: "absolute", left: 0, top: 0, width, height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, backgroundColor: fill, boxShadow: `0px 8px 12px ${lo}, 0px -2px 6px ${hi}` }} />
      {/* Covers the pill's top shadow under the bump, so the two read as one sheet. */}
      <View style={{ position: "absolute", left: fab.x - r, top: fab.y - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: fill }} />
    </View>
  )
}

function SkiaBarShape({ width, fab, color, isDark }: { width: number; fab: { x: number; y: number; r: number }; color: string; isDark: boolean }) {
  const rise = Math.max(0, fab.r + BUMP_MARGIN - fab.y)
  const shape = useMemo(() => {
    const bar = Skia.PathBuilder.Make()
      .addRRect(Skia.RRectXY(Skia.XYWHRect(PAD, PAD + rise, width, BAR_HEIGHT), BAR_HEIGHT / 2, BAR_HEIGHT / 2))
      .detach()
    const bump = Skia.PathBuilder.Make().addCircle(PAD + fab.x, PAD + rise + fab.y, fab.r + BUMP_MARGIN).detach()
    const merged = Skia.Path.MakeFromOp(bar, bump, PathOp.Union) ?? bar
    const closed = Skia.ImageFilter.MakeErode(FILLET, FILLET, Skia.ImageFilter.MakeDilate(FILLET, FILLET, null))
    const lo = isDark ? "rgba(0,0,0,0.55)" : "rgba(98,106,160,0.22)"
    // Shadows only (no fill): drawn outside the shape, so the glass does not
    // darken what scrolls behind it.
    const soft = Skia.ImageFilter.MakeDropShadowOnly(0, 8, 12, 12, Skia.Color(lo), closed)
    const top = Skia.ImageFilter.MakeDropShadowOnly(0, -2, 6, 6, Skia.Color(isDark ? "rgba(0,0,0,0.4)" : "rgba(98,106,160,0.12)"), closed)
    const shadows = Skia.ImageFilter.MakeCompose(null, Skia.ImageFilter.MakeMerge([soft, top], null))
    const shadowPaint = Skia.Paint()
    shadowPaint.setImageFilter(shadows)
    // The fill and the rim take the same fillet as the shadows.
    const fillPaint = Skia.Paint()
    fillPaint.setImageFilter(closed)
    return { merged, shadowPaint, fillPaint }
  }, [width, fab.x, fab.y, fab.r, rise, isDark])

  return (
    <Canvas
      pointerEvents="none"
      style={{ position: "absolute", left: 16 - PAD, top: 14 - rise - PAD, width: width + PAD * 2, height: BAR_HEIGHT + rise + PAD * 2 }}
    >
      <Group clip={shape.merged} invertClip>
        <Group layer={shape.shadowPaint}>
          <Path path={shape.merged} color={color} />
        </Group>
      </Group>
      {/* Light glass: the page shows through. No stroked rim: drawn on the raw outline it sat off the filleted fill and showed as a line on the sides. */}
      <Group layer={shape.fillPaint}>
        <Path path={shape.merged} color={alpha(color, isDark ? 0.92 : 0.9)} />
      </Group>
    </Canvas>
  )
}
