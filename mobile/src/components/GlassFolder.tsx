import { LinearGradient } from "expo-linear-gradient"
import { Pencil } from "lucide-react-native"
import { Pressable, View } from "react-native"
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated"
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from "react-native-svg"
import { usePrefs } from "@/lib/prefs"
import { alpha, fonts, glass } from "@/lib/theme"
import type { Collection } from "@/lib/types"
import { Text } from "./Text"
import { Thumb } from "./ui"
import { ItemIcon } from "./ItemIcon"
import { shortDate } from "@/lib/dates"

/** The folder's front pocket, from the redesign (158 × 108 units). */
const POCKET = "M17 0L52 0C66 0 70 14 90 14L141 14Q158 14 158 31L155 91Q154 108 138 108L20 108Q4 108 3 91L0 17Q0 0 17 0Z"
const FAN = [
  { left: 6, top: 11, rotate: -3 },
  { left: 44, top: 5, rotate: 1 },
  { left: 79, top: 12, rotate: 4 },
]
/** Where each image goes when the folder opens, from the redesign: up and fanned out. */
const OPEN = [
  { x: -10, y: -14, rotate: -6 },
  { x: 0, y: -22, rotate: 0 },
  { x: 10, y: -14, rotate: 6 },
]
/** The board's cubic-bezier(.34,1.56,.64,1): a quick move that overshoots a little. */
const SPRING = { damping: 11, stiffness: 190, mass: 0.7 }

function FanImage({ src, i, k, open, blur }: { src: string; i: number; k: number; open: SharedValue<number>; blur?: boolean }) {
  const style = useAnimatedStyle(() => {
    // The second and third follow 40 and 80 ms behind in the board; a slightly
    // softer response per image gives the same ripple.
    const o = open.value * (1 - i * 0.04)
    return {
      transform: [
        { translateX: OPEN[i].x * k * o },
        { translateY: OPEN[i].y * k * o },
        { rotate: `${FAN[i].rotate + OPEN[i].rotate * o}deg` },
      ],
    }
  })
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: FAN[i].left * k,
          top: FAN[i].top * k,
          width: 72 * k,
          height: 118 * k,
          borderRadius: 7 * k,
          overflow: "hidden",
          boxShadow: "0px 2px 10px rgba(30,27,58,0.25)",
        },
        style,
      ]}
    >
      <Thumb src={src} blur={blur} style={{ width: "100%", height: "100%" }} />
    </Animated.View>
  )
}

/**
 * A collection as a clear-glass folder: a paper sheet at the back, its three
 * newest images fanned on it, and a glass pocket in front carrying the name
 * and a mono line (« 128 · 19 août »). No blur, as the charter asks: the
 * images stay sharp behind the glass.
 */
export function GlassFolder({
  collection,
  width,
  dot,
  onPress,
  onEdit,
  veiled,
}: {
  collection: Collection
  width: number
  dot: string
  onPress: () => void
  onEdit: () => void
  /** An NSFW collection in Voilé: name masked, previews blurred. */
  veiled?: boolean
}) {
  const { isDark, nsfwMode, palette } = usePrefs()
  // « Voilé »: a sensitive plume's image in the fan is blurred, even in an ordinary folder.
  const veilMode = nsfwMode === "veiled"
  const k = width / 158
  const images = (collection.previewImages?.length ? collection.previewImages : collection.coverImage ? [collection.coverImage] : []).slice(0, 3)
  // An empty folder has only pale glass behind its name: white text vanished there, ink reads.
  const empty = images.length === 0
  const label = empty ? palette.ink : "#FFFFFF"
  // 0 closed, 1 open: the folder opens while pressed, as it does on hover in the board.
  const open = useSharedValue(0)
  const whole = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.03 * open.value }] }))
  // The glass pocket tips back on its bottom edge.
  const front = useAnimatedStyle(() => ({
    transform: [{ perspective: 700 }, { rotateX: `${-28 * open.value}deg` }],
  }))
  const last = collection.lastAddedAt
    ? shortDate(collection.lastAddedAt)
    : null
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onEdit}
      onPressIn={() => {
        open.value = withSpring(1, SPRING)
      }}
      onPressOut={() => {
        open.value = withSpring(0, SPRING)
      }}
      accessibilityRole="button"
      accessibilityLabel={veiled ? "Ouvrir la collection voilée" : `Ouvrir ${collection.name}`}
      style={{ width, height: 160 * k }}
    >
      <Animated.View style={[{ flex: 1 }, whole]}>
        <LinearGradient
          colors={isDark ? ["#2A2D4A", "#1C1F38"] : ["#FFFFFF", "#E4E7F1"]}
          style={{ position: "absolute", top: 8 * k, left: 7 * k, width: 144 * k, height: 128 * k, borderRadius: 15 * k }}
        />
        {images.map((src, i) => (
          <FanImage key={src + i} src={src} i={i} k={k} open={open} blur={veiled || (veilMode && (collection.previewImages?.length ? !!collection.previewNsfw?.[i] : !!collection.coverNsfw))} />
        ))}
        <Animated.View style={[{ position: "absolute", left: 0, top: 36 * k, width: 158 * k, height: 108 * k, transformOrigin: "bottom" }, front]}>
          <Svg width={158 * k} height={108 * k} viewBox="0 0 158 108" style={{ position: "absolute", left: 0, top: 0 }}>
            <Defs>
              <SvgGradient id="glass" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.34} />
                <Stop offset="0.45" stopColor="#B9BEDA" stopOpacity={0.3} />
                <Stop offset="1" stopColor="#141628" stopOpacity={0.62} />
              </SvgGradient>
              <SvgGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.35} />
                <Stop offset="0.3" stopColor="#FFFFFF" stopOpacity={0} />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0.12} />
              </SvgGradient>
            </Defs>
            <Path d={POCKET} fill="url(#glass)" />
            <Path d={POCKET} fill="url(#sheen)" stroke="#FFFFFF" strokeOpacity={0.75} strokeWidth={1.2} />
          </Svg>
          <View style={{ position: "absolute", left: 15 * k, right: 12 * k, bottom: 9 * k }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              {collection.icon && !veiled ? (
                <ItemIcon icon={collection.icon} size={15} color={label} />
              ) : (
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.8)" }} />
              )}
              <Text numberOfLines={1} style={{ flex: 1, color: label, fontSize: 14, fontWeight: "700", textShadowColor: empty ? "transparent" : "rgba(20,22,40,0.45)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 }}>
                {veiled ? "Collection voilée" : collection.name}
              </Text>
            </View>
            <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: empty ? alpha(label, 0.6) : "rgba(255,255,255,0.88)", marginTop: 3 }}>
              {[collection.nsfw ? "NSFW" : null, String(collection.bookmarkCount ?? 0), last].filter(Boolean).join(" · ")}
            </Text>
          </View>
          <Pressable
            onPress={onEdit}
            accessibilityRole="button"
            accessibilityLabel={veiled ? "Modifier la collection voilée" : `Modifier ${collection.name}`}
            hitSlop={8}
            style={[{ position: "absolute", right: 6 * k, top: 8 * k, width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" }, glass]}
          >
            <Pencil size={12} color="#fff" strokeWidth={2.4} />
          </Pressable>
        </Animated.View>
      </Animated.View>
    </Pressable>
  )
}
