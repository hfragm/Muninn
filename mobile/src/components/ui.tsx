import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, useRef, useState } from "react"
import Animated, { interpolateColor, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, withTiming } from "react-native-reanimated"
import { Platform, Pressable, StyleSheet, View, type TextInputProps, type TextStyle, type ViewStyle } from "react-native"
import { Text, TextInput } from "@/components/Text"
import { rawEndpoint, resolveUrl } from "@/lib/session"
import { isVeilUrl } from "@/lib/reveal"
import { PaperTitle } from "./PaperTitle"
import { usePrefs } from "@/lib/prefs"
import { alpha, fonts, inset, raised, sansFamily, tagColor, text } from "@/lib/theme"

/**
 * Page title cut into paper, layer under layer (see PaperTitle), in capitals
 * and as large as the width allows. The largest size comes from
 * `style.fontSize` (76 by default); anything that is not a plain string falls back to
 * flat Archivo Black.
 */
export function Title({ children, style, onPress }: { children: React.ReactNode; style?: TextStyle; onPress?: () => void }) {
  const { palette } = usePrefs()
  const size = (StyleSheet.flatten(style)?.fontSize as number | undefined) ?? 76
  const label = typeof children === "string" || typeof children === "number" ? String(children) : null
  // Skia's web build cannot cut the paper (no erode, displacement or font manager): flat capitals there.
  if (label !== null && Platform.OS === "web") return <WebTitle size={size} minSize={Math.min(26, size)} onPress={onPress}>{label}</WebTitle>
  if (label !== null) return <PaperTitle size={size} minSize={Math.min(26, size)} onPress={onPress}>{label}</PaperTitle>
  return (
    <Text onPress={onPress} suppressHighlighting style={[{ fontFamily: fonts.display, fontSize: size, color: palette.ink }, style]}>
      {children}
    </Text>
  )
}

/** PaperTitle's layout in flat Archivo Black, for the web preview: centred capitals, shrunk to fit the width. */
function WebTitle({ children, size, minSize, onPress }: { children: string; size: number; minSize: number; onPress?: () => void }) {
  const { palette } = usePrefs()
  const [avail, setAvail] = useState(0)
  const word = children.toLocaleUpperCase("fr-FR")
  // Archivo Black capitals run about 0.8 em wide.
  const fit = avail ? Math.floor(Math.max(minSize, Math.min(size, avail / (word.length * 0.8)))) : size
  return (
    <View style={{ alignSelf: "stretch", alignItems: "center" }} onLayout={(e) => setAvail(Math.floor(e.nativeEvent.layout.width) - 6)}>
      <Text
        numberOfLines={1}
        onPress={onPress}
        suppressHighlighting
        accessibilityRole="header"
        accessibilityLabel={children}
        style={{ fontFamily: fonts.display, fontSize: fit, letterSpacing: (fit * 2) / 80, lineHeight: (fit * 92) / 80, color: palette.ink, textAlign: "center", alignSelf: "stretch" }}
      >
        {word}
      </Text>
    </View>
  )
}

export function Label({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  const { palette } = usePrefs()
  return (
    <Text
      style={[
        { fontSize: text["2xs"], fontWeight: "800", letterSpacing: 0.9, textTransform: "uppercase", color: palette.sub, marginBottom: 8 },
        style,
      ]}
    >
      {children}
    </Text>
  )
}

export function Muted({ children, style, a = 0.5, numberOfLines }: { children: React.ReactNode; style?: TextStyle; a?: number; numberOfLines?: number }) {
  const { palette } = usePrefs()
  return (
    <Text numberOfLines={numberOfLines} style={[{ color: alpha(palette.ink, a), fontSize: text.sm }, style]}>
      {children}
    </Text>
  )
}

/** Pressed things sink a little and spring back: every tap answers. */
const PRESS = { damping: 14, stiffness: 320, mass: 0.5 }
/** How the selection travels: quick, with a small overshoot at the end. */
const GLIDE = { damping: 17, stiffness: 190, mass: 0.7 }

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

/**
 * A pill to switch on and off (filters, collections, durations). It sinks
 * under the finger, and its ink fills in and fades out instead of flipping.
 */
export function Chip({
  label,
  on,
  onPress,
  tone,
  left,
}: {
  label: string
  on?: boolean
  onPress?: () => void
  tone?: "teal"
  left?: React.ReactNode
}) {
  const { palette } = usePrefs()
  const press = useSharedValue(0)
  const fill = useDerivedValue(() => withTiming(on ? 1 : 0, { duration: 220 }))
  const off = tone === "teal" ? palette.teal : palette.sub
  const body = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.07 * press.value }] }))
  const ink = useAnimatedStyle(() => ({ opacity: fill.value, transform: [{ scale: 0.85 + 0.15 * fill.value }] }))
  const word = useAnimatedStyle(() => ({ color: interpolateColor(fill.value, [0, 1], [off, palette.paper]) }))
  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={() => (press.value = withSpring(1, PRESS))}
      onPressOut={() => (press.value = withSpring(0, PRESS))}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      style={[{ flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 18, height: 36, paddingHorizontal: 15, marginVertical: 6, maxWidth: "100%" }, raised(palette, 0.6), body]}
    >
      <Animated.View
        pointerEvents="none"
        style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: 18, backgroundColor: palette.ink, boxShadow: `0px 8px 16px ${alpha(palette.ink, 0.25)}` }, ink]}
      />
      {left}
      {/* A long name ends in « … » instead of running off the screen. */}
      <Animated.Text numberOfLines={1} style={[{ flexShrink: 1, fontFamily: sansFamily(on ? "700" : "600"), fontSize: 13 }, word]}>{label}</Animated.Text>
    </AnimatedPressable>
  )
}

export interface SegmentOption<T> {
  key: T
  label: string
  left?: React.ReactNode
}

/**
 * The sunk segmented control of the redesign (« Masqué · Voilé · Visible »):
 * a groove with the chosen option raised out of it. The raised piece slides
 * from one option to the next and stretches to its width, so switching reads
 * as a movement rather than a jump. `fill` shares the width equally;
 * otherwise each option takes its label's width (the home filters, inside a
 * horizontal scroll). No option chosen (`value` null): no raised piece.
 */
export function Segmented<T extends string | null>({
  options,
  value,
  onChange,
  fill = true,
  track = true,
  height = 52,
  disabled,
  style,
  accessibilityLabel,
}: {
  options: SegmentOption<T>[]
  value: T | null | undefined
  onChange: (v: T) => void
  fill?: boolean
  /** The sunk groove; without it only the raised piece shows (the home filters). */
  track?: boolean
  height?: number
  disabled?: boolean
  style?: ViewStyle
  accessibilityLabel?: string
}) {
  const { palette } = usePrefs()
  const pad = height >= 48 ? 6 : 4
  const [boxes, setBoxes] = useState<Record<string, { x: number; w: number }>>({})
  const index = options.findIndex((o) => o.key === value)
  const box = index >= 0 ? boxes[String(options[index].key)] : undefined
  const x = useSharedValue(0)
  const w = useSharedValue(0)
  const shown = useSharedValue(0)
  const placed = useRef(false)

  useEffect(() => {
    if (!box) {
      shown.value = withTiming(0, { duration: 160 })
      return
    }
    // The first time, appear in place; afterwards, travel.
    if (!placed.current) {
      x.value = box.x
      w.value = box.w
      placed.current = true
    } else {
      x.value = withSpring(box.x, GLIDE)
      w.value = withSpring(box.w, GLIDE)
    }
    shown.value = withTiming(1, { duration: 160 })
  }, [box?.x, box?.w, box, x, w, shown])

  const thumb = useAnimatedStyle(() => ({ opacity: shown.value, width: w.value, transform: [{ translateX: x.value }] }))

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[{ flexDirection: "row", height, borderRadius: height / 2, padding: pad, gap: pad, opacity: disabled ? 0.5 : 1 }, track ? inset(palette) : null, style]}
    >
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: pad, bottom: pad, borderRadius: (height - 2 * pad) / 2 }, raised(palette, 0.45), thumb]} />
      {options.map((o) => (
        <Segment
          key={String(o.key)}
          option={o}
          on={o.key === value}
          fill={fill}
          radius={(height - 2 * pad) / 2}
          disabled={disabled}
          onPress={() => onChange(o.key)}
          onLayout={(lx, lw) => setBoxes((b) => (b[String(o.key)]?.x === lx && b[String(o.key)]?.w === lw ? b : { ...b, [String(o.key)]: { x: lx, w: lw } }))}
        />
      ))}
    </View>
  )
}

function Segment<T>({
  option,
  on,
  fill,
  radius,
  disabled,
  onPress,
  onLayout,
}: {
  option: SegmentOption<T>
  on: boolean
  fill: boolean
  radius: number
  disabled?: boolean
  onPress: () => void
  onLayout: (x: number, w: number) => void
}) {
  const { palette } = usePrefs()
  const press = useSharedValue(0)
  const lit = useDerivedValue(() => withTiming(on ? 1 : 0, { duration: 200 }))
  const body = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.06 * press.value }] }))
  const word = useAnimatedStyle(() => ({ color: interpolateColor(lit.value, [0, 1], [palette.sub, palette.ink]) }))
  return (
    <AnimatedPressable
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => (press.value = withSpring(1, PRESS))}
      onPressOut={() => (press.value = withSpring(0, PRESS))}
      onLayout={(e) => onLayout(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
      accessibilityRole="radio"
      accessibilityState={{ selected: on, disabled }}
      style={[{ flexDirection: "row", gap: 5, borderRadius: radius, alignItems: "center", justifyContent: "center", paddingHorizontal: fill ? 4 : 15 }, fill ? { flex: 1 } : null, body]}
    >
      {option.left}
      <Animated.Text style={[{ fontFamily: sansFamily("700"), fontSize: 13 }, word]}>{option.label}</Animated.Text>
    </AnimatedPressable>
  )
}

export function TagBadge({ name, color, onPress }: { name: string; color: string; onPress?: () => void }) {
  const { palette } = usePrefs()
  const c = tagColor(palette, color)
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={{ borderRadius: 8, backgroundColor: alpha(c, 0.14), paddingHorizontal: 8, paddingVertical: 3, maxWidth: "100%" }}
    >
      {/* One line: a very long tag ended up broken mid-word over five lines. */}
      <Text numberOfLines={1} style={{ color: c, fontSize: 10.5, fontWeight: "700" }}>{name}</Text>
    </Pressable>
  )
}

export function Button({
  label,
  onPress,
  kind = "primary",
  icon,
  disabled,
  style,
}: {
  label: string
  onPress?: () => void
  kind?: "primary" | "ghost" | "link"
  icon?: React.ReactNode
  disabled?: boolean
  style?: ViewStyle
}) {
  const { palette } = usePrefs()
  const fg = kind === "primary" ? "#FFFFFF" : kind === "ghost" ? palette.ink : palette.teal
  const look =
    kind === "primary"
      ? { backgroundColor: palette.teal, boxShadow: `0px 12px 22px ${alpha(palette.teal, 0.35)}, inset 0px 1px 0px rgba(255,255,255,0.3)` }
      : kind === "ghost"
        ? raised(palette, 0.7)
        : { backgroundColor: "transparent" }
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        { height: 52, borderRadius: 18, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 18, opacity: disabled ? 0.4 : pressed ? 0.85 : 1 },
        look,
        style,
      ]}
    >
      {icon}
      <Text style={{ color: fg, fontSize: 15, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  )
}

export function Field(props: TextInputProps & { left?: React.ReactNode; right?: React.ReactNode; containerStyle?: ViewStyle }) {
  const { palette } = usePrefs()
  const { left, right, containerStyle, style, ...rest } = props
  return (
    <View
      style={[
        { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 24, paddingHorizontal: 16, minHeight: 48 },
        inset(palette),
        containerStyle,
      ]}
    >
      {left}
      <TextInput
        placeholderTextColor={alpha(palette.sub, 0.75)}
        style={[{ flex: 1, color: palette.ink, fontSize: 15, paddingVertical: 10 }, style]}
        {...rest}
      />
      {right}
    </View>
  )
}

/** Grouped list, the phone's version of the web sidebar sections. */
export function List({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { palette } = usePrefs()
  return (
    <View style={[{ borderRadius: 22 }, raised(palette, 0.7), style]}>
      {children}
    </View>
  )
}

export function Row({
  icon,
  label,
  value,
  right,
  onPress,
  first,
  tone,
  sub,
  tint,
  badge,
}: {
  icon?: React.ReactNode
  label: string
  value?: string
  right?: React.ReactNode
  onPress?: () => void
  first?: boolean
  tone?: "coral"
  /** A second line under the label. */
  sub?: string
  /** Colours the icon's well instead of sinking it. */
  tint?: string
  /** Shows `value` as a pill in the tint colour. */
  badge?: boolean
}) {
  const { palette } = usePrefs()
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 11,
        borderTopWidth: first ? 0 : StyleSheet.hairlineWidth * 2,
        borderTopColor: alpha(palette.sub, 0.15),
        borderRadius: 22,
        backgroundColor: pressed ? alpha(palette.ink, 0.04) : "transparent",
      })}
    >
      {icon && (
        <View
          style={[
            { width: tint ? 40 : 34, height: tint ? 40 : 34, borderRadius: tint ? 14 : 12, alignItems: "center", justifyContent: "center" },
            tint ? { backgroundColor: alpha(tint, 0.14) } : inset(palette),
          ]}
        >
          {icon}
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: sub ? 14.5 : 15, fontWeight: sub || tint ? "700" : "600", color: tone === "coral" ? palette.coral : palette.ink }}>{label}</Text>
        {sub ? <Text style={{ fontSize: 12, color: palette.sub, marginTop: 2 }}>{sub}</Text> : null}
      </View>
      {value ? (
        badge ? (
          <Text style={{ fontSize: 12, fontWeight: "700", color: tint ?? palette.teal, backgroundColor: alpha(tint ?? palette.teal, 0.14), borderRadius: 10, overflow: "hidden", paddingHorizontal: 9, paddingVertical: 4 }}>
            {value}
          </Text>
        ) : (
          <Text style={{ fontFamily: fonts.mono, fontSize: 11.5, color: palette.sub }}>{value}</Text>
        )
      ) : null}
      {right}
    </Pressable>
  )
}

/**
 * A relief switch from the redesign: a sunk track with ON or OFF engraved in
 * it, and a raised slider carrying a dot grid and a lamp that lights up in
 * the setting's colour.
 */
export function Toggle({ value, onChange, disabled, color }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean; color?: string }) {
  const { palette } = usePrefs()
  const lamp = color ?? palette.teal
  const k = 0.82
  const dots = value ? alpha(lamp, 0.9) : alpha(palette.sub, 0.45)
  // The slider travels with a little overshoot, like a real rocker.
  const on = useDerivedValue(() => withSpring(value ? 1 : 0, { damping: 13, stiffness: 220, mass: 0.6 }))
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: 40 * k * on.value }] }))
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      hitSlop={6}
      style={[{ width: 108 * k, height: 46 * k, borderRadius: 23 * k, opacity: disabled ? 0.5 : 1, overflow: "hidden" }, inset(palette)]}
    >
      {value ? (
        <LinearGradient
          colors={[alpha(lamp, 0.26), alpha(lamp, 0)]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 80 * k }}
        />
      ) : null}
      <Text
        style={{
          position: "absolute",
          left: value ? 15 * k : 68 * k,
          top: 0,
          lineHeight: 46 * k,
          fontSize: 11,
          fontWeight: "800",
          letterSpacing: 1,
          color: value ? lamp : alpha(palette.sub, 0.75),
        }}
      >
        {value ? "OUI" : "NON"}
      </Text>
      <Animated.View style={[{ position: "absolute", top: 5 * k, left: 4 * k, width: 60 * k, height: 36 * k, borderRadius: 18 * k }, raised(palette, 0.45), slide]}>
        <View style={{ position: "absolute", left: 9 * k, top: 11 * k, width: 20 * k, flexDirection: "row", flexWrap: "wrap", gap: 5 * k - 2 }}>
          {Array.from({ length: 12 }, (_, i) => (
            <View key={i} style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: dots }} />
          ))}
        </View>
        <View
          style={[
            { position: "absolute", right: 5 * k, top: 5 * k, width: 26 * k, height: 26 * k, borderRadius: 13 * k, alignItems: "center", justifyContent: "center" },
            inset(palette),
          ]}
        >
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: value ? lamp : alpha(palette.sub, 0.3), boxShadow: value ? `0px 0px 6px ${lamp}` : undefined }} />
        </View>
      </Animated.View>
    </Pressable>
  )
}

/** Remote image from the user's server; relative `/uploads/…` paths resolved. */
export function Thumb({
  src,
  style,
  onRatio,
  contentPosition,
  blur,
}: {
  src?: string | null
  style?: object
  onRatio?: (r: number) => void
  /** The NSFW veil: no detail of the image ever reaches the screen. */
  blur?: boolean
  /** Which part of the image stays in frame when cropped, e.g. "top" for page captures. */
  contentPosition?: "top" | "center"
}) {
  const { palette } = usePrefs()
  // The server already sent the blurred stand-in (a veiled plume): always drawn as a veil.
  if (blur || isVeilUrl(src)) {
    // The veil is a 16 px picture made by the server (/api/veil), never the
    // real image blurred here: Android reused a sharp copy it had cached for
    // a plume seen unveiled, and both blurRadius and a tiny decode were
    // skipped on it. Without the real bytes, nothing can show through.
    const veil = src ? rawEndpoint(isVeilUrl(src) ? src : `/api/veil?src=${encodeURIComponent(src)}`) : null
    return (
      <View style={[{ backgroundColor: palette.muted, overflow: "hidden" }, style]}>
        {veil ? (
          <Image
            key={`veil:${src}`}
            recyclingKey={`veil:${src}`}
            source={{ uri: veil.url, headers: veil.headers }}
            style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
            contentFit="cover"
            transition={120}
          />
        ) : null}
        {/* Frosted glass over the soft picture. */}
        <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "#FFFFFF", opacity: 0.22 }} />
      </View>
    )
  }
  return (
    <Image
      key={src ?? undefined}
      source={resolveUrl(src)}
      // In a recycled list row, drop the previous image at once instead of
      // showing it until the new one has loaded.
      recyclingKey={src ?? undefined}
      style={[{ backgroundColor: palette.muted }, style]}
      contentFit="cover"
      contentPosition={contentPosition ?? "center"}
      transition={150}
      onLoad={(e) => {
        const { width, height } = e.source
        if (onRatio && width > 0) onRatio(height / width)
      }}
    />
  )
}
