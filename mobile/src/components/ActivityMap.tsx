import { type ComponentRef, useMemo, useRef } from "react"
import { ScrollView, View } from "react-native"
import { usePrefs } from "@/lib/prefs"
import { alpha } from "@/lib/theme"
import { Text } from "./Text"

const CELL = 11
const GAP = 3
const DAY_MS = 86_400_000
const MONTHS = ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"]

/** UTC day key, as the server counts them (app/api/stats). */
const key = (t: number) => new Date(t).toISOString().slice(0, 10)

/**
 * The last year, one square per day, a column per week (Monday first), as
 * the website's activity map: the darker, the more plumes saved that day.
 * Scrolls sideways, opened on the latest weeks.
 */
export function ActivityMap({ counts }: { counts: Record<string, number> }) {
  const { palette } = usePrefs()
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)

  const { weeks, max, total } = useMemo(() => {
    const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())
    // Start on the Monday 52 weeks before this week's Monday.
    const dow = (new Date(today).getUTCDay() + 6) % 7
    const start = today - (dow + 52 * 7) * DAY_MS
    const cols: { t: number; n: number }[][] = []
    let m = 0
    let sum = 0
    for (let t = start; t <= today; t += DAY_MS) {
      const i = Math.floor((t - start) / (7 * DAY_MS))
      const n = counts[key(t)] ?? 0
      m = Math.max(m, n)
      sum += n
      ;(cols[i] ??= []).push({ t, n })
    }
    return { weeks: cols, max: m, total: sum }
  }, [counts])

  const shade = (n: number) => (n === 0 ? alpha(palette.sub, 0.12) : alpha(palette.teal, 0.25 + 0.75 * Math.min(1, n / Math.max(1, max))))

  return (
    <View>
      <Text style={{ fontSize: 12.5, color: palette.sub, marginBottom: 8 }}>
        {total} plume{total > 1 ? "s" : ""} sur les 12 derniers mois
      </Text>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
        <View>
          <View style={{ flexDirection: "row", height: 14, marginBottom: 4 }}>
            {weeks.map((w, i) => {
              const first = new Date(w[0].t)
              const label = i === 0 || first.getUTCDate() <= 7 ? MONTHS[first.getUTCMonth()] : ""
              return (
                <View key={i} style={{ width: CELL + GAP }}>
                  {label ? <Text style={{ position: "absolute", width: 40, fontSize: 9.5, color: palette.sub }}>{label}</Text> : null}
                </View>
              )
            })}
          </View>
          <View style={{ flexDirection: "row" }}>
            {weeks.map((w, i) => (
              <View key={i} style={{ marginRight: GAP, gap: GAP }}>
                {w.map((d) => (
                  <View key={d.t} accessibilityLabel={`${new Date(d.t).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} : ${d.n}`} style={{ width: CELL, height: CELL, borderRadius: 3, backgroundColor: shade(d.n) }} />
                ))}
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  )
}
