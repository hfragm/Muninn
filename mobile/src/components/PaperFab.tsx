import { BlurMask, Canvas, FillType, Group, Path, Shadow, Skia, type SkPath } from "@shopify/react-native-skia"
import { Plus } from "lucide-react-native"
import { useMemo } from "react"
import { View } from "react-native"
import { usePrefs } from "@/lib/prefs"

/** Mix two #rrggbb colours: t = 0 gives `a`, t = 1 gives `b`. */
export function mix(a: string, b: string, t: number): string {
  const n = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16)
  const c = (i: number) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * t).toString(16).padStart(2, "0")
  return `#${c(0)}${c(1)}${c(2)}`
}

/** A small fixed pseudo-random sequence, so the cut is the same at every render. */
function rand(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

/**
 * A hand-cut closed outline around (cx, cy): a circle whose radius wanders with
 * a few slow waves, smoothed through the midpoints like scissors would go.
 */
function blob(cx: number, cy: number, r: number, wobble: number, seed: number): SkPath {
  const next = rand(seed)
  const waves = [2, 3, 5, 7].map((k, i) => ({ k, a: wobble / (i + 1) * (0.6 + next() * 0.8), p: next() * Math.PI * 2 }))
  const N = 56
  const pts = Array.from({ length: N }, (_, j) => {
    const t = (j / N) * Math.PI * 2
    const rr = r * (1 + waves.reduce((s, w) => s + w.a * Math.sin(w.k * t + w.p), 0))
    return [cx + rr * Math.cos(t), cy + rr * Math.sin(t)] as const
  })
  const b = Skia.PathBuilder.Make()
  const mid = (i: number) => {
    const [x1, y1] = pts[i % N]
    const [x2, y2] = pts[(i + 1) % N]
    return [(x1 + x2) / 2, (y1 + y2) / 2] as const
  }
  b.moveTo(...mid(0))
  for (let i = 1; i <= N; i++) b.quadTo(pts[i % N][0], pts[i % N][1], ...mid(i))
  b.close()
  return b.detach()
}

/** Holes from the widest (cut in the top sheet) to the narrowest (the deepest one). */
const HOLES = [0.74, 0.59, 0.45, 0.32]

/**
 * The centre button, cut like the raven of the logo: sheets of paper stacked
 * on each other, each pierced by an irregular hole a little narrower than the
 * one above, so the eye steps down to the middle. Every sheet casts its
 * shadow on the next one, in the same tones as the cut titles; the + keeps
 * the page's colour.
 */
export function PaperFab({ size = 62, tint }: { size?: number; tint?: string }) {
  const { palette, isDark: dark } = usePrefs()
  const color = tint ?? palette.teal
  // Room around the button for its shadow.
  const pad = 30
  const W = size + pad * 2
  const c = W / 2
  const R = size / 2

  const sheets = useMemo(() => {
    const outer = blob(c, c, R, 0.035, 11)
    const holes = HOLES.map((h, i) => blob(c + i * 0.4, c + i * 0.6, R * h, 0.06, 101 + i * 37))
    // Sheet i = the outer outline minus hole i (even-odd fill).
    const pierced = holes.map((hole) => {
      const b = Skia.PathBuilder.Make()
      b.addPath(outer)
      b.addPath(hole)
      b.setFillType(FillType.EvenOdd)
      return b.detach()
    })
    return { outer, pierced }
  }, [c, R])

  // The titles' strata (PaperTitle): the top sheet is the bar's paper, each
  // sheet below one step deeper in the same tones as the cut letters.
  const depth = HOLES.length
  const DEEP = dark ? ["#5C648F", "#3F456A", "#262A49", "#14162B"] : ["#DEE0EC", "#D0D3E3", "#C2C6D9", "#BBC0D4"]
  const fill = (level: number) => (level === 0 ? palette.surface : DEEP[Math.min(level, depth) - 1])
  const shade = dark ? "rgba(0,0,0,0.7)" : "rgba(42,47,98,0.42)"
  const light = dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.85)"

  return (
    <View style={{ width: size, height: size }}>
      <Canvas style={{ position: "absolute", left: -pad, top: -pad, width: W, height: W }}>
        {/* The button's own shadow on the bar. */}
        <Path path={sheets.outer} color={fill(depth)}>
          <Shadow dx={0} dy={5} blur={9} color={dark ? "rgba(0,0,0,0.55)" : "rgba(38,43,92,0.22)"} />
        </Path>
        {/* Sheets cast inside the button only, never on the bar. */}
        <Group clip={sheets.outer}>
          {sheets.pierced
            .map((p, i) => ({ p, i }))
            .reverse()
            .map(({ p, i }) => (
              <Path key={i} path={p} color={fill(i)}>
                <Shadow dx={1.3} dy={1.9} blur={1.6} color={shade} />
                <Shadow dx={-0.5} dy={-0.6} blur={0} color={light} />
              </Path>
            ))}
        </Group>
        {/* The clip edge is hard: a soft line of the top sheet blurs it a little. */}
        <Path path={sheets.outer} style="stroke" strokeWidth={2} color={fill(0)} antiAlias>
          <BlurMask blur={0.6} style="normal" />
        </Path>
      </Canvas>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }} pointerEvents="none">
        <Plus size={size * 0.32} color={dark ? mix(color, "#FFFFFF", 0.35) : mix(color, palette.ink, 0.45)} strokeWidth={2.6} />
      </View>
    </View>
  )
}
