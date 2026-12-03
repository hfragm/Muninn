import { useKeepAwake } from "expo-keep-awake"
import { Image } from "expo-image"
import { router } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { CalendarClock, ChevronLeft } from "lucide-react-native"
import { useCallback, useEffect, useRef, useState } from "react"
import { Pressable, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Text } from "@/components/Text"
import { api, resolveUrl } from "@/lib/session"
import { glass } from "@/lib/theme"

interface Slide {
  id: string
  image: string
  title: string
}
interface WallState {
  programId: string | null
  programName: string | null
  schedule: string | null
  slideSeconds: number
  shuffle: boolean
  slides: Slide[]
}

/** How often to ask which programme is in force, so a time slot change takes effect on its own. */
const POLL_MS = 60_000
/** The controls fade away after this long without a touch. */
const CHROME_MS = 3_500

function shuffled<T>(input: T[]): T[] {
  const out = [...input]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * The ambient wall on the phone or a tablet on a stand, as on the website:
 * full screen, one image at a time with a slow crossfade, the screen kept on.
 * What it shows is decided by the server (the programme in force, see
 * lib/wall.ts), never by this screen. A touch brings the controls back.
 */
export default function Wall() {
  useKeepAwake()
  const insets = useSafeAreaInsets()
  const [state, setState] = useState<WallState | null>(null)
  const [order, setOrder] = useState<Slide[]>([])
  const [index, setIndex] = useState(0)
  const [chrome, setChrome] = useState(true)
  const programRef = useRef<string | null | undefined>(undefined)

  const load = useCallback(
    () =>
      api<WallState>("/api/wall/current")
        .then((s) => {
          setState(s)
          // A new programme (or the first load) starts a new run; the same one keeps its place.
          if (programRef.current !== s.programId || !order.length) {
            programRef.current = s.programId
            setOrder(s.shuffle ? shuffled(s.slides) : s.slides)
            setIndex(0)
          }
        })
        // Keep showing what we have; the next poll retries.
        .catch(() => {}),
    [order.length]
  )

  useEffect(() => {
    void load()
    const t = setInterval(() => void load(), POLL_MS)
    return () => clearInterval(t)
  }, [load])

  const seconds = state?.slideSeconds ?? 20
  useEffect(() => {
    if (order.length < 2) return
    const t = setInterval(() => setIndex((i) => (i + 1) % order.length), seconds * 1000)
    return () => clearInterval(t)
  }, [order.length, seconds])

  // Warm the next image so the crossfade never waits on the network.
  const next = order.length ? order[(index + 1) % order.length] : null
  useEffect(() => {
    const url = next ? resolveUrl(next.image) : undefined
    if (url) void Image.prefetch(url)
  }, [next])

  useEffect(() => {
    if (!chrome) return
    const t = setTimeout(() => setChrome(false), CHROME_MS)
    return () => clearTimeout(t)
  }, [chrome])

  const slide = order.length ? order[index % order.length] : null
  const uri = slide ? resolveUrl(slide.image) : undefined

  return (
    <Pressable onPress={() => setChrome((c) => !c)} style={{ flex: 1, backgroundColor: "#000" }} accessibilityLabel="Afficher les commandes">
      <StatusBar hidden />
      {uri ? (
        <>
          {/* The same image, blurred, fills the bars around a picture that doesn't match the screen. */}
          <Image source={{ uri }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.55 }} contentFit="cover" blurRadius={40} transition={1200} />
          <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" transition={1200} />
        </>
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 30 }}>
          <Text style={{ color: "rgba(255,255,255,0.7)", textAlign: "center" }}>{state ? "Rien à montrer pour ce programme." : "Chargement du mur…"}</Text>
        </View>
      )}

      {chrome ? (
        <View pointerEvents="box-none" style={{ position: "absolute", top: insets.top + 10, left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/more"))} accessibilityLabel="Quitter le mur" style={[{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }, glass]}>
            <ChevronLeft size={20} color="#fff" />
          </Pressable>
          <View style={[{ flex: 1, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 9 }, glass]}>
            <Text numberOfLines={1} style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>
              {state?.programName ?? "Mur"}
            </Text>
            <Text numberOfLines={1} style={{ color: "rgba(255,255,255,0.8)", fontSize: 11.5 }}>
              {[state?.schedule, order.length ? `${order.length} images · ${seconds} s` : null].filter(Boolean).join(" · ")}
            </Text>
          </View>
          <Pressable onPress={() => router.push("/wall-programs")} accessibilityLabel="Programmations" style={[{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }, glass]}>
            <CalendarClock size={19} color="#fff" />
          </Pressable>
        </View>
      ) : null}
      {chrome && slide ? (
        <View pointerEvents="none" style={[{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 18, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 10 }, glass]}>
          <Text numberOfLines={2} style={{ color: "#fff", fontSize: 13.5, fontWeight: "600" }}>
            {slide.title}
          </Text>
        </View>
      ) : null}
    </Pressable>
  )
}
