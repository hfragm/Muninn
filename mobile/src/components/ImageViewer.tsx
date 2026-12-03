import { Image } from "expo-image"
import { StatusBar } from "expo-status-bar"
import { X } from "lucide-react-native"
import { useState } from "react"
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from "react-native"
import { Text } from "@/components/Text"
import {
  GestureDetector,
  GestureHandlerRootView,
  useExclusiveGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler"
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { scheduleOnRN } from "react-native-worklets"
import { resolveUrl } from "@/lib/session"

const MAX_SCALE = 5
const DOUBLE_TAP_SCALE = 2.5
/** How far a downward drag must go, unzoomed, to close the viewer. */
const DISMISS_DISTANCE = 120

/**
 * A bookmark's image, full screen.
 *
 * Pinch to zoom, drag to move around a zoomed image, double tap to zoom in or
 * back out, single tap to hide or show the close button, and at normal size
 * drag down (or press back) to close. Always on black, whatever the theme: a
 * photograph is judged on black, not on the app's paper.
 */
export function ImageViewer({ src, title, onClose }: { src: string | null; title?: string; onClose: () => void }) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [chrome, setChrome] = useState(true)

  const scale = useSharedValue(1)
  const savedScale = useSharedValue(1)
  const tx = useSharedValue(0)
  const ty = useSharedValue(0)
  const savedTx = useSharedValue(0)
  const savedTy = useSharedValue(0)
  /** Vertical drag at normal size, which closes the viewer. */
  const dismissY = useSharedValue(0)

  const reset = () => {
    scale.value = 1
    savedScale.value = 1
    tx.value = 0
    ty.value = 0
    savedTx.value = 0
    savedTy.value = 0
    dismissY.value = 0
  }

  const toggleChrome = () => setChrome((c) => !c)

  const close = () => {
    reset()
    setChrome(true)
    onClose()
  }

  // Keep a zoomed image from being dragged entirely off screen.
  const clamp = (v: number, s: number, size: number) => {
    "worklet"
    const max = ((s - 1) * size) / 2
    return Math.min(max, Math.max(-max, v))
  }

  const pinch = usePinchGesture({
    onUpdate: (e) => {
      scale.value = Math.min(MAX_SCALE * 1.2, Math.max(0.8, savedScale.value * e.scale))
    },
    onDeactivate: () => {
      const s = Math.min(MAX_SCALE, Math.max(1, scale.value))
      scale.value = withSpring(s)
      savedScale.value = s
      if (s === 1) {
        tx.value = withSpring(0)
        ty.value = withSpring(0)
        savedTx.value = 0
        savedTy.value = 0
      } else {
        savedTx.value = clamp(tx.value, s, width)
        savedTy.value = clamp(ty.value, s, height)
        tx.value = withSpring(savedTx.value)
        ty.value = withSpring(savedTy.value)
      }
    },
  })

  const pan = usePanGesture({
    onUpdate: (e) => {
      if (savedScale.value > 1) {
        tx.value = savedTx.value + e.translationX
        ty.value = savedTy.value + e.translationY
      } else {
        dismissY.value = Math.max(0, e.translationY)
      }
    },
    onDeactivate: (e) => {
      if (savedScale.value > 1) {
        savedTx.value = clamp(tx.value, savedScale.value, width)
        savedTy.value = clamp(ty.value, savedScale.value, height)
        tx.value = withSpring(savedTx.value)
        ty.value = withSpring(savedTy.value)
      } else if (dismissY.value > DISMISS_DISTANCE || e.velocityY > 1200) {
        dismissY.value = withTiming(height, { duration: 160 })
        scheduleOnRN(close)
      } else {
        dismissY.value = withSpring(0)
      }
    },
  })

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: (e) => {
      if (e.canceled) return
      const zoomIn = savedScale.value === 1
      const s = zoomIn ? DOUBLE_TAP_SCALE : 1
      scale.value = withTiming(s, { duration: 200 })
      savedScale.value = s
      // Zoom in towards where the finger was, not the middle of the screen.
      const nx = zoomIn ? clamp((width / 2 - e.x) * (s - 1), s, width) : 0
      const ny = zoomIn ? clamp((height / 2 - e.y) * (s - 1), s, height) : 0
      tx.value = withTiming(nx, { duration: 200 })
      ty.value = withTiming(ny, { duration: 200 })
      savedTx.value = nx
      savedTy.value = ny
    },
  })

  const singleTap = useTapGesture({
    onDeactivate: (e) => {
      if (!e.canceled) scheduleOnRN(toggleChrome)
    },
  })

  const gestures = useSimultaneousGestures(pinch, pan, useExclusiveGestures(doubleTap, singleTap))

  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value + dismissY.value },
      { scale: scale.value * interpolate(dismissY.value, [0, height], [1, 0.75], "clamp") },
    ],
  }))
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dismissY.value, [0, height * 0.6], [1, 0.2], "clamp"),
  }))

  return (
    <Modal visible={!!src} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar hidden={!chrome} style="light" />
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }, backdropStyle]} />
        <GestureDetector gesture={gestures}>
          <Animated.View style={[{ flex: 1 }, imageStyle]}>
            <Image source={resolveUrl(src)} style={{ flex: 1 }} contentFit="contain" transition={150} accessibilityLabel={title} />
          </Animated.View>
        </GestureDetector>
        {chrome ? (
          <View pointerEvents="box-none" style={{ position: "absolute", top: insets.top + 8, left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text numberOfLines={1} style={{ flex: 1, color: "rgba(255,255,255,0.85)", fontSize: 14, fontWeight: "500" }}>
              {title}
            </Text>
            <Pressable
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel="Fermer l'image"
              hitSlop={10}
              style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.16)" }}
            >
              <X size={20} color="#fff" />
            </Pressable>
          </View>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  )
}
