import { useEffect, useRef, useState } from "react"
import { Modal, Pressable, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useSegments } from "expo-router"
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated"
import { Text } from "@/components/Text"
import { usePrefs } from "@/lib/prefs"
import { alpha, glass, raised } from "@/lib/theme"

export interface DialogAction {
  key: string
  label: string
  /** « cancel »: the quiet raised pill; « destructive »: coral; « primary »: teal. */
  kind?: "cancel" | "destructive" | "primary"
}
interface Request {
  title: string
  message?: string
  actions: DialogAction[]
  resolve: (key: string | null) => void
}

let show: ((r: Request) => void) | null = null
const queue: Request[] = []

/**
 * Ask something in the app's own look instead of Android's grey alert:
 * resolves with the key of the button pressed, or null when dismissed
 * (back button, tap outside). Needs <DialogHost/> mounted once at the root.
 */
export function ask(title: string, message: string | undefined, actions: DialogAction[]): Promise<string | null> {
  return new Promise((resolve) => {
    const r = { title, message, actions, resolve }
    if (show) show(r)
    else queue.push(r)
  })
}

let showToast: ((text: string) => void) | null = null

/**
 * A short message that fades in above the tab bar and goes by itself, in
 * the app's clear glass (replaces Android's grey ToastAndroid). Never blocks touch.
 */
export function toast(text: string) {
  showToast?.(text)
}

/** A plain message with a single « OK ». */
export function notice(title: string, message?: string): Promise<void> {
  return ask(title, message, [{ key: "ok", label: "OK", kind: "primary" }]).then(() => undefined)
}

/** Renders the dialog asked for with ask() or notice(). Mount once, inside PrefsProvider. */
export function DialogHost() {
  return (
    <>
      <ToastHost />
      <DialogModal />
    </>
  )
}

function ToastHost() {
  const { palette } = usePrefs()
  const insets = useSafeAreaInsets()
  // Above the tab bar on the tabs; elsewhere (sign-in, pages) at the very
  // bottom, clear of the form fields.
  const onTabs = useSegments()[0] === "(tabs)"
  const [text, setText] = useState<string | null>(null)
  const fade = useSharedValue(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    showToast = (t) => {
      setText(t)
      fade.value = withTiming(1, { duration: 160 })
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        fade.value = withTiming(0, { duration: 220 })
      }, 1900)
    }
    return () => {
      showToast = null
      if (timer.current) clearTimeout(timer.current)
    }
  }, [fade])
  const style = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateY: (1 - fade.value) * 10 }] }))
  if (!text) return null
  return (
    // On the tabs: above the bar and its + (about 110 pt tall), clear of both.
    <View pointerEvents="none" style={{ position: "absolute", left: 24, right: 24, bottom: insets.bottom + (onTabs ? 128 : 20), alignItems: "center" }}>
      {/* The app's clear glass (theme.glass), as on the cards' type pill: content shows through. */}
      <Animated.View style={[{ borderRadius: 22, paddingHorizontal: 18, paddingVertical: 11 }, glass, { backgroundColor: "rgba(255,255,255,0.34)" }, style]}>
        <Text style={{ fontSize: 13.5, fontWeight: "700", color: palette.ink, textAlign: "center" }}>{text}</Text>
      </Animated.View>
    </View>
  )
}

function DialogModal() {
  const { palette } = usePrefs()
  const [current, setCurrent] = useState<Request | null>(null)
  const scale = useSharedValue(0.92)
  const fade = useSharedValue(0)

  useEffect(() => {
    show = (r) => setCurrent((c) => (c ? (queue.push(r), c) : r))
    const first = queue.shift()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows a dialog asked for before this host mounted
    if (first) setCurrent(first)
    return () => {
      show = null
    }
  }, [])
  useEffect(() => {
    if (!current) return
    scale.value = 0.92
    fade.value = 0
    scale.value = withSpring(1, { damping: 16, stiffness: 260 })
    fade.value = withTiming(1, { duration: 160 })
  }, [current, scale, fade])

  const card = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ scale: scale.value }] }))
  const backdrop = useAnimatedStyle(() => ({ opacity: fade.value }))

  const close = (key: string | null) => {
    const r = current
    if (!r) return
    r.resolve(key)
    setCurrent(queue.shift() ?? null)
  }
  if (!current) return null
  const many = current.actions.length > 2

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => close(null)}>
      <Animated.View style={[{ flex: 1, backgroundColor: "rgba(20,21,15,0.42)" }, backdrop]}>
        <Pressable accessibilityLabel="Fermer" onPress={() => close(null)} style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 28 }}>
          <Animated.View style={[{ width: "100%", maxWidth: 380 }, card]}>
            {/* A press on the card must not count as a press outside it. */}
            <Pressable accessible={false} onPress={() => {}} style={[{ borderRadius: 28, padding: 22, backgroundColor: palette.paper }, raised(palette, 1)]}>
              <Text accessibilityRole="header" style={{ fontSize: 18, fontWeight: "800", color: palette.ink, textAlign: "center" }}>
                {current.title}
              </Text>
              {current.message ? <Text style={{ fontSize: 14.5, lineHeight: 21, color: palette.sub, textAlign: "center", marginTop: 8 }}>{current.message}</Text> : null}
              <View style={{ flexDirection: many ? "column" : "row", gap: 10, marginTop: 20 }}>
                {current.actions.map((a) => {
                  const look =
                    a.kind === "destructive"
                      ? { backgroundColor: palette.coral, boxShadow: `0px 10px 18px ${alpha(palette.coral, 0.32)}` }
                      : a.kind === "primary"
                        ? { backgroundColor: palette.teal, boxShadow: `0px 10px 18px ${alpha(palette.teal, 0.3)}` }
                        : raised(palette, 0.6)
                  return (
                    <Pressable
                      key={a.key}
                      onPress={() => close(a.key)}
                      accessibilityRole="button"
                      style={({ pressed }) => [{ flex: many ? undefined : 1, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, transform: [{ scale: pressed ? 0.95 : 1 }] }, look]}
                    >
                      <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "800", color: a.kind === "destructive" || a.kind === "primary" ? "#FFFFFF" : palette.ink }}>
                        {a.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            </Pressable>
          </Animated.View>
        </Pressable>
      </Animated.View>
    </Modal>
  )
}
