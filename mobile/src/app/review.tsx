import { router, useFocusEffect } from "expo-router"
import { Check, ChevronLeft, Clock, Trash2 } from "lucide-react-native"
import { useCallback, useMemo, useState } from "react"
import { ActivityIndicator, Animated, PanResponder, Pressable, useWindowDimensions, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Muted, Thumb, Title } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api, goneIsDone } from "@/lib/session"
import { alpha } from "@/lib/theme"
import type { Bookmark } from "@/lib/types"
import { refreshWidgets } from "@/widget/refresh"
import { confirmDestructive } from "@/lib/confirm"

type Action = "keep" | "snooze" | "delete"

function age(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (days >= 365) {
    const y = Math.floor(days / 365)
    return `il y a ${y} an${y > 1 ? "s" : ""}`
  }
  return days >= 31 ? `il y a ${Math.floor(days / 30)} mois` : `il y a ${days} j`
}

/**
 * The review queue as a deck: right keeps, left deletes, up snoozes 90 days.
 * The buttons do the same for anyone who'd rather not swipe.
 */
export default function Review() {
  const { palette, nsfwParams, panicEpoch, nsfwMode } = usePrefs()
  // In "Voilé", Élagage stays hidden: its route doesn't send each bookmark's
  // collections, so a bookmark NSFW by collection couldn't be veiled.
  const reviewParams = useCallback(() => {
    const p = nsfwParams()
    if (nsfwMode === "veiled") p.set("nsfw", "0")
    return p
  }, [nsfwParams, nsfwMode])
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  // Tagged with the panic epoch they were loaded under: a panic hides them at
  // once, before any refetch.
  const [deck, setDeck] = useState<{ epoch: number; items: Bookmark[] }>({ epoch: 0, items: [] })
  const items = useMemo(() => (deck.epoch === panicEpoch ? deck.items : []), [deck, panicEpoch])
  const setItems = useCallback(
    (next: Bookmark[] | ((cur: Bookmark[]) => Bookmark[])) =>
      setDeck((d) => ({ epoch: panicEpoch, items: typeof next === "function" ? next(d.epoch === panicEpoch ? d.items : []) : next })),
    [panicEpoch]
  )
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [pos] = useState(() => new Animated.ValueXY())

  const load = useCallback(
    () =>
      api<{ items: Bookmark[]; totalStale: number }>(`/api/bookmarks/review?${reviewParams()}`)
        .then((d) => {
          setItems(Array.isArray(d.items) ? d.items : [])
          setTotal(d.totalStale ?? 0)
        })
        .catch(() => setItems([]))
        .finally(() => setLoading(false)),
    [reviewParams, setItems]
  )

  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load])
  )

  const top = items[0]

  const decide = useCallback(
    async (action: Action) => {
      if (!top || busy) return
      // Deleting is final: ask first. Cancelled, the card springs back.
      if (action === "delete") {
        const ok = await confirmDestructive("Supprimer cette plume ?", `« ${top.title} » sera supprimée définitivement.`)
        if (!ok) {
          Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start()
          return
        }
      }
      setBusy(true)
      const to =
        action === "keep" ? { x: width * 1.4, y: 0 } : action === "delete" ? { x: -width * 1.4, y: 0 } : { x: 0, y: -900 }
      Animated.timing(pos, { toValue: to, duration: 220, useNativeDriver: false }).start()
      try {
        if (action === "delete") {
          await api(`/api/bookmarks/${top.id}`, { method: "DELETE" }).catch(goneIsDone)
          refreshWidgets()
        }
        else await api("/api/bookmarks/review", { method: "POST", json: { id: top.id, action } })
        const rest = items.slice(1)
        setItems(rest)
        setTotal((t) => Math.max(0, t - 1))
        // Keep the deck full: fetch a replacement, excluding what is on screen.
        const p = reviewParams()
        p.set("limit", "1")
        p.set("exclude", rest.map((b) => b.id).join(","))
        const more = await api<{ items: Bookmark[] }>(`/api/bookmarks/review?${p}`).catch(() => ({ items: [] }))
        if (more.items?.length) setItems((cur) => [...cur, ...more.items.filter((m) => !cur.some((c) => c.id === m.id))])
      } catch {
        // The card comes back; nothing was decided.
      } finally {
        pos.setValue({ x: 0, y: 0 })
        setBusy(false)
      }
    },
    [top, busy, width, pos, items, reviewParams, setItems]
  )

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
        onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false }),
        onPanResponderRelease: (_, g) => {
          if (g.dx > 110) void decide("keep")
          else if (g.dx < -110) void decide("delete")
          else if (g.dy < -130) void decide("snooze")
          else Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start()
        },
      }),
    [decide, pos]
  )

  const rotate = pos.x.interpolate({ inputRange: [-width, 0, width], outputRange: ["-12deg", "0deg", "12deg"] })
  const keepOpacity = pos.x.interpolate({ inputRange: [20, 110], outputRange: [0, 1], extrapolate: "clamp" })
  const dropOpacity = pos.x.interpolate({ inputRange: [-110, -20], outputRange: [1, 0], extrapolate: "clamp" })
  const snoozeOpacity = pos.y.interpolate({ inputRange: [-130, -20], outputRange: [1, 0], extrapolate: "clamp" })

  const stamp = (label: string, color: string, opacity: Animated.AnimatedInterpolation<number>, side: object) => (
    <Animated.Text
      style={[
        { position: "absolute", top: 18, opacity, borderWidth: 2.5, borderColor: color, color, backgroundColor: alpha(palette.surface, 0.9), fontWeight: "800", fontSize: 15, letterSpacing: 1.2, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
        side,
      ]}
    >
      {label}
    </Animated.Text>
  )

  const roundBtn = (icon: React.ReactNode, onPress: () => void, label: string) => (
    <Pressable
      onPress={onPress}
      disabled={!top || busy}
      accessibilityLabel={label}
      style={{ width: 58, height: 58, borderRadius: 29, alignItems: "center", justifyContent: "center", backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.muted, opacity: !top ? 0.4 : 1 }}
    >
      {icon}
    </Pressable>
  )

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper, paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 }}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/more"))} accessibilityLabel="Retour" hitSlop={10} style={{ padding: 4 }}>
          <ChevronLeft size={24} color={palette.ink} />
        </Pressable>
        <Title>Élagage</Title>
      </View>
      <Muted style={{ fontSize: 13, paddingHorizontal: 18, paddingTop: 4, paddingBottom: 14 }}>
        {total > 0 ? `${total} plume${total > 1 ? "s" : ""} jamais rouverte${total > 1 ? "s" : ""} depuis longtemps.` : " "}
      </Muted>

      <View style={{ flex: 1, marginHorizontal: 22 }}>
        {loading ? (
          <ActivityIndicator color={palette.teal} style={{ marginTop: 60 }} />
        ) : !top ? (
          <View style={{ alignItems: "center", marginTop: 60, gap: 8, padding: 24, borderRadius: 18, borderWidth: 1, borderColor: palette.muted, backgroundColor: palette.surface }}>
            <Check size={30} color={palette.green} />
            <Text style={{ fontWeight: "600", color: palette.ink }}>Rien à élaguer.</Text>
            <Muted style={{ textAlign: "center", fontSize: 13 }}>Tout ce que tu as gardé a été rouvert récemment.</Muted>
          </View>
        ) : (
          <>
            {items.slice(1, 3).reverse().map((b, i, arr) => {
              const depth = arr.length - i
              return (
                <View
                  key={b.id}
                  style={{ position: "absolute", left: 0, right: 0, top: depth * 9, bottom: 0, transform: [{ scale: 1 - depth * 0.04 }], opacity: 1 - depth * 0.25, borderRadius: 16, borderWidth: 1, borderColor: palette.muted, backgroundColor: palette.surface }}
                />
              )
            })}
            <Animated.View
              {...pan.panHandlers}
              style={{
                flex: 1,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: palette.muted,
                backgroundColor: palette.surface,
                overflow: "hidden",
                transform: [{ translateX: pos.x }, { translateY: pos.y }, { rotate }],
                elevation: 4,
                shadowColor: "#000",
                shadowOpacity: 0.15,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 10 },
              }}
            >
              <Pressable style={{ flex: 1 }} onPress={() => router.push(`/bookmark/${top.id}`)}>
                {top.image ? (
                  <Thumb src={top.image} style={{ flex: 1 }} />
                ) : (
                  <View style={{ flex: 1, backgroundColor: palette.muted }} />
                )}
                <View style={{ padding: 14 }}>
                  <Text numberOfLines={2} style={{ fontSize: 16, fontWeight: "600", color: palette.ink }}>{top.title}</Text>
                  {top.description ? <Muted numberOfLines={2} style={{ fontSize: 12.5, marginTop: 4 }}>{top.description}</Muted> : null}
                  <Text style={{ marginTop: 8, fontSize: 10, letterSpacing: 0.8, textTransform: "uppercase", color: alpha(palette.ink, 0.35) }}>
                    Ajouté {age(top.createdAt)} · {top.openCount ? `ouvert ${top.openCount} fois` : "jamais ouvert"}
                  </Text>
                </View>
              </Pressable>
              {stamp("GARDER", palette.green, keepOpacity, { left: 16, transform: [{ rotate: "-8deg" }] })}
              {stamp("SUPPRIMER", palette.coral, dropOpacity, { right: 16, transform: [{ rotate: "8deg" }] })}
              {stamp("PLUS TARD", palette.orange, snoozeOpacity, { alignSelf: "center", bottom: 120, top: undefined })}
            </Animated.View>
          </>
        )}
      </View>

      <View style={{ flexDirection: "row", justifyContent: "center", gap: 22, paddingTop: 18, paddingBottom: 18 + insets.bottom }}>
        {roundBtn(<Trash2 size={22} color={palette.coral} />, () => void decide("delete"), "Supprimer")}
        {roundBtn(<Clock size={22} color={palette.orange} />, () => void decide("snooze"), "Reporter de 90 jours")}
        {roundBtn(<Check size={22} color={palette.green} />, () => void decide("keep"), "Garder")}
      </View>
    </View>
  )
}
