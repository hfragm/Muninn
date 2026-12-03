import { LinearGradient } from "expo-linear-gradient"
import { whileAway } from "@/lib/away"
import * as ImagePicker from "expo-image-picker"
import { Camera, Palette as PaletteIcon, X } from "lucide-react-native"
import { useEffect, useMemo, useState } from "react"
import { ActivityIndicator, PanResponder, Pressable, View } from "react-native"
import { Text } from "@/components/Text"
import { usePrefs } from "@/lib/prefs"
import { alpha, SPECTRUM, glass, inset, raised } from "@/lib/theme"
import { api } from "@/lib/session"
import { readCameraColor } from "@/lib/upload"

const RANGES = [12, 25, 50]
const DIM = "rgba(0,0,0,0.6)"

/**
 * The spectrum strip from components/ColorFilter.tsx, sized for a thumb:
 * drag along it and the grid refilters to that hue.
 */
export function ColorFilter({
  hue,
  range,
  onHue,
  onRange,
  count,
  onAnalysed,
}: {
  hue: number | null
  range: number
  onHue: (h: number | null) => void
  onRange: (r: number) => void
  count?: number
  /** After a re-analysis: the grid refetches, matches have changed. */
  onAnalysed?: () => void
}) {
  const { palette } = usePrefs()
  const [width, setWidth] = useState(1)
  const [reading, setReading] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  /** The colour last read through the camera, shown as a swatch while its hue is active. */
  const [swatch, setSwatch] = useState<{ color: string; hue: number } | null>(null)

  // Images analysed before every colour of an image was kept still match on
  // one hue only (often the backdrop): offer to analyse them again.
  const active = hue !== null
  const [pending, setPending] = useState(0)
  const [analysing, setAnalysing] = useState(false)
  useEffect(() => {
    if (!active) return
    api<{ pending?: number }>("/api/bookmarks/colors")
      .then((d) => setPending(d.pending ?? 0))
      .catch(() => {})
  }, [active])
  const analyse = async () => {
    setAnalysing(true)
    try {
      // Each call handles a batch; loop until the queue is empty.
      for (let guard = 0; guard < 200; guard++) {
        const d = await api<{ pending: number }>("/api/bookmarks/colors", { method: "POST" })
        setPending(d.pending)
        if (d.pending === 0) break
      }
    } catch {
      setNote("Analyse interrompue, réessaie plus tard.")
    } finally {
      setAnalysing(false)
      onAnalysed?.()
    }
  }

  // Point the camera at something; the grid filters to its colour.
  const fromCamera = async () => {
    setNote(null)
    const perm = await ImagePicker.requestCameraPermissionsAsync()
    if (!perm.granted) {
      setNote("Autorise l'appareil photo pour filtrer par la couleur d'un objet.")
      return
    }
    const shot = await whileAway(() => ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7 }))
    if (shot.canceled || !shot.assets[0]?.uri) return
    setReading(true)
    try {
      const c = await readCameraColor(shot.assets[0].uri)
      // Below this saturation the hue is noise: a grey, white or black object.
      if (c.colorSat < 12) {
        setNote("Cette couleur est trop grise pour filtrer par teinte.")
        return
      }
      const hue = Math.round(c.colorHue)
      setSwatch({ color: c.dominantColor, hue })
      onHue(hue)
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Lecture de la couleur impossible.")
    } finally {
      setReading(false)
    }
  }

  const pan = useMemo(() => {
    const apply = (x: number) => onHue(Math.round(Math.min(1, Math.max(0, x / width)) * 360))
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // The strip sits inside a vertical ScrollView; keep the gesture once it starts.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => apply(e.nativeEvent.locationX),
      onPanResponderMove: (e) => apply(e.nativeEvent.locationX),
    })
  }, [onHue, width])

  const lo = hue === null ? 0 : Math.max(0, (hue - range) / 360)
  const hi = hue === null ? 1 : Math.min(1, (hue + range) / 360)

  return (
    <View style={{ paddingHorizontal: 18, marginBottom: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {swatch && hue === swatch.hue ? (
          <View accessibilityLabel="Couleur lue par l'appareil photo" style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: swatch.color, borderWidth: 1, borderColor: alpha(palette.ink, 0.2) }} />
        ) : (
          <PaletteIcon size={14} color={alpha(palette.ink, 0.35)} />
        )}
        <View
          {...pan.panHandlers}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width || 1)}
          accessibilityRole="adjustable"
          accessibilityLabel="Filtrer par teinte"
          style={[{ flex: 1, height: 22, borderRadius: 11, padding: 5, justifyContent: "center" }, inset(palette)]}
        >
          <LinearGradient
            colors={SPECTRUM as unknown as [string, string, ...string[]]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ height: 12, borderRadius: 6, overflow: "hidden", flexDirection: "row" }}
            pointerEvents="none"
          >
            {hue !== null ? (
              <>
                <View style={{ width: `${lo * 100}%`, backgroundColor: DIM }} />
                <View style={{ width: `${(hi - lo) * 100}%` }} />
                <View style={{ flex: 1, backgroundColor: DIM }} />
              </>
            ) : null}
          </LinearGradient>
          {hue !== null ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: `${(hue / 360) * 100}%`,
                top: -4,
                marginLeft: -11,
                width: 22,
                height: 30,
                borderRadius: 11,
                ...glass,
                backgroundColor: "rgba(255,255,255,0.35)",
              }}
            />
          ) : null}
        </View>
        <Pressable
          onPress={fromCamera}
          disabled={reading}
          accessibilityRole="button"
          accessibilityLabel="Filtrer par la couleur d'un objet, avec l'appareil photo"
          hitSlop={8}
          style={[{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" }, raised(palette, 0.6)]}
        >
          {reading ? <ActivityIndicator size="small" color={palette.teal} /> : <Camera size={18} color={palette.ink} strokeWidth={1.8} />}
        </Pressable>
      </View>
      {note ? <Text style={{ fontSize: 11.5, color: alpha(palette.ink, 0.5), marginLeft: 24 }}>{note}</Text> : null}
      {hue !== null ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2, marginLeft: 24 }}>
          {RANGES.map((r) => (
            <Pressable
              key={r}
              onPress={() => onRange(r)}
              style={{ borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: range === r ? palette.ink : "transparent" }}
            >
              <Text style={{ fontSize: 10.5, fontWeight: "500", color: range === r ? palette.paper : alpha(palette.ink, 0.4) }}>±{r}°</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => onHue(null)} accessibilityLabel="Retirer le filtre couleur" hitSlop={10} style={{ paddingHorizontal: 6 }}>
            <X size={14} color={alpha(palette.ink, 0.4)} />
          </Pressable>
          <Text style={{ marginLeft: 6, fontSize: 11, color: alpha(palette.ink, 0.4), fontVariant: ["tabular-nums"] }}>
            {Math.round(hue)}°{count !== undefined ? ` · ${count} résultat${count > 1 ? "s" : ""}` : ""}
          </Text>
        </View>
      ) : null}
      {hue !== null && pending > 0 ? (
        <Pressable onPress={analyse} disabled={analysing} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 24 }}>
          {analysing ? <ActivityIndicator size="small" color={palette.teal} /> : null}
          <Text style={{ fontSize: 11.5, color: alpha(palette.ink, 0.5) }}>
            {pending} image{pending > 1 ? "s" : ""} pas encore lue{pending > 1 ? "s" : ""} en entier ·{" "}
            <Text style={{ color: palette.teal, fontWeight: "600" }}>{analysing ? "Analyse…" : "Réanalyser"}</Text>
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}
