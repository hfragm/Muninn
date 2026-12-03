import { router } from "expo-router"
import { useEffect, useMemo, useState } from "react"
import { ActivityIndicator, Pressable, View } from "react-native"
import { Text } from "@/components/Text"
import { ActivityMap } from "@/components/ActivityMap"
import { SubScreen } from "@/components/SubScreen"
import { Label, Muted, TagBadge } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { alpha } from "@/lib/theme"
import type { Bookmark } from "@/lib/types"

interface Stats {
  total: number
  totalTags: number
  totalCollections: number
  avgPerMonth: number
  topDomains: { domain: string; count: number }[]
  topTags: { name: string; color: string; count: number }[]
  monthly: { label: string; count: number }[]
  /** Plumes saved per day (UTC, "YYYY-MM-DD"), last 365 days. */
  dailyCounts?: Record<string, number>
  strata: { key: string; label: string; count: number; colors: string[] }[]
}

/**
 * Colour families. Each is a hue window: its centre filters the home grid,
 * its half-width is the filter's range. The bars wear the family's own colour
 * because here the colour is the data.
 */
const FAMILIES = [
  { name: "Rouges", from: 345, to: 15 },
  { name: "Oranges", from: 15, to: 45 },
  { name: "Jaunes", from: 45, to: 70 },
  { name: "Verts", from: 70, to: 165 },
  { name: "Cyans", from: 165, to: 200 },
  { name: "Bleus", from: 200, to: 255 },
  { name: "Violets", from: 255, to: 290 },
  { name: "Roses", from: 290, to: 345 },
] as const
const GREY_SAT = 12

function inFamily(h: number, f: { from: number; to: number }) {
  return f.from <= f.to ? h >= f.from && h < f.to : h >= f.from || h < f.to
}
function centre(f: { from: number; to: number }) {
  const width = (f.to - f.from + 360) % 360
  return { hue: (f.from + width / 2) % 360, range: Math.ceil(width / 2) }
}

/**
 * The collection in numbers, on the phone. Same data as the site's Stats page
 * (/api/stats), plus a colour breakdown from the bookmarks themselves.
 *
 * NSFW counts only in "Visible": in "Voilé" a top-tags list could otherwise
 * print an NSFW tag's name.
 */
export default function StatsScreen() {
  const { palette, nsfwEnabled, panicLocked, setFilters } = usePrefs()
  const [stats, setStats] = useState<Stats | null>(null)
  const [hues, setHues] = useState<Bookmark[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [month, setMonth] = useState<number | null>(null)

  useEffect(() => {
    const p = new URLSearchParams({ nsfw: nsfwEnabled ? "1" : "0" })
    if (panicLocked) p.set("lens", "none")
    api<Stats>(`/api/stats?${p}`)
      .then(setStats)
      .catch((e) => setError(e instanceof Error ? e.message : "Statistiques indisponibles"))
    p.set("hasImage", "true")
    p.set("limit", "500")
    p.set("sort", "hue")
    api<Bookmark[]>(`/api/bookmarks?${p}`)
      .then((d) => setHues(Array.isArray(d) ? d : []))
      .catch(() => setHues([]))
  }, [nsfwEnabled, panicLocked])

  const colours = useMemo(() => {
    if (!hues) return null
    const analysed = hues.filter((b) => b.colorHue != null)
    const greys = analysed.filter((b) => (b.colorSat ?? 0) < GREY_SAT).length
    const rows = FAMILIES.map((f) => ({
      ...f,
      ...centre(f),
      count: analysed.filter((b) => (b.colorSat ?? 0) >= GREY_SAT && inFamily(b.colorHue!, f)).length,
    }))
    return { rows, greys, analysed: analysed.length }
  }, [hues])

  const goHome = (f: Parameters<typeof setFilters>[0]) => {
    setFilters({ q: "", type: "", tag: "", collection: "", hue: null, sort: "createdAt", ...f })
    router.navigate("/")
  }

  if (error) return <SubScreen title="Statistiques"><Muted>{error}</Muted></SubScreen>
  if (!stats) return <SubScreen title="Statistiques"><ActivityIndicator color={palette.teal} style={{ marginTop: 40 }} /></SubScreen>

  const tile = (value: string, label: string) => (
    <View style={{ flex: 1, borderRadius: 14, borderWidth: 1, borderColor: palette.muted, backgroundColor: palette.surface, padding: 12 }}>
      <Text style={{ fontSize: 26, fontWeight: "700", color: palette.ink, fontVariant: ["tabular-nums"] }}>{value}</Text>
      <Text style={{ fontSize: 12, color: alpha(palette.ink, 0.55), marginTop: 2 }}>{label}</Text>
    </View>
  )
  const maxMonth = Math.max(1, ...stats.monthly.map((m) => m.count))
  const maxTag = Math.max(1, ...stats.topTags.map((t) => t.count))
  const maxFamily = Math.max(1, ...(colours?.rows.map((r) => r.count) ?? [0]), colours?.greys ?? 0)
  const shownMonth = month ?? stats.monthly.length - 1

  return (
    <SubScreen title="Statistiques">
      <View style={{ flexDirection: "row", gap: 8 }}>
        {tile(String(stats.total), "plumes")}
        {tile(String(stats.totalTags), "tags")}
        {tile(String(stats.totalCollections), "collections")}
      </View>
      <Muted style={{ fontSize: 12.5, marginTop: 6 }}>≈ {stats.avgPerMonth.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} plume{stats.avgPerMonth >= 2 ? "s" : ""} sauvegardée{stats.avgPerMonth >= 2 ? "s" : ""} par mois</Muted>

      {colours && colours.analysed > 0 ? (
        <>
          <Label style={{ marginTop: 20 }}>Tes couleurs</Label>
          <Muted style={{ fontSize: 12, marginBottom: 8 }}>{colours.analysed} images analysées · touche une couleur pour la voir</Muted>
          {colours.rows.map((r) => (
            <Pressable
              key={r.name}
              onPress={() => r.count && goHome({ hue: Math.round(r.hue), hueRange: r.range })}
              disabled={!r.count}
              accessibilityRole="button"
              accessibilityLabel={`${r.name} : ${r.count} image${r.count > 1 ? "s" : ""}`}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 }}
            >
              <Text style={{ width: 62, fontSize: 13, color: palette.ink }}>{r.name}</Text>
              <View style={{ flex: 1, height: 12, justifyContent: "center" }}>
                {r.count ? (
                  <View style={{ width: `${(r.count / maxFamily) * 100}%`, height: 12, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: `hsl(${r.hue}, 65%, 50%)` }} />
                ) : (
                  <View style={{ height: 1, backgroundColor: palette.muted }} />
                )}
              </View>
              <Text style={{ width: 28, textAlign: "right", fontSize: 12.5, color: alpha(palette.ink, 0.6), fontVariant: ["tabular-nums"] }}>{r.count}</Text>
            </Pressable>
          ))}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 }}>
            <Text style={{ width: 62, fontSize: 13, color: palette.ink }}>Gris</Text>
            <View style={{ flex: 1 }}>
              {colours.greys ? (
                <View style={{ width: `${(colours.greys / maxFamily) * 100}%`, height: 12, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: alpha(palette.ink, 0.35) }} />
              ) : (
                <View style={{ height: 1, backgroundColor: palette.muted }} />
              )}
            </View>
            <Text style={{ width: 28, textAlign: "right", fontSize: 12.5, color: alpha(palette.ink, 0.6), fontVariant: ["tabular-nums"] }}>{colours.greys}</Text>
          </View>
        </>
      ) : null}

      <Label style={{ marginTop: 20 }}>Rythme · 12 derniers mois</Label>
      <Text style={{ fontSize: 13, color: palette.ink, marginBottom: 8 }}>
        {stats.monthly[shownMonth]?.label} : <Text style={{ fontWeight: "700" }}>{stats.monthly[shownMonth]?.count ?? 0}</Text> sauvegardé
        {(stats.monthly[shownMonth]?.count ?? 0) > 1 ? "s" : ""}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: 110, gap: 4, borderBottomWidth: 1, borderBottomColor: palette.muted }}>
        {stats.monthly.map((m, i) => (
          <Pressable
            key={i}
            onPress={() => setMonth(i)}
            accessibilityRole="button"
            accessibilityLabel={`${m.label} : ${m.count}`}
            style={{ flex: 1, height: "100%", justifyContent: "flex-end" }}
          >
            <View
              style={{
                height: m.count ? Math.max(3, (m.count / maxMonth) * 104) : 0,
                borderTopLeftRadius: 4,
                borderTopRightRadius: 4,
                backgroundColor: i === shownMonth ? palette.teal : alpha(palette.teal, 0.45),
              }}
            />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 4, marginTop: 4 }}>
        {stats.monthly.map((m, i) => (
          <Text key={i} style={{ flex: 1, textAlign: "center", fontSize: 9.5, color: alpha(palette.ink, i === shownMonth ? 0.8 : 0.4) }}>
            {m.label.slice(0, 1).toUpperCase()}
          </Text>
        ))}
      </View>

      {stats.dailyCounts ? (
        <>
          <Label style={{ marginTop: 20 }}>Activité · un carré par jour</Label>
          <ActivityMap counts={stats.dailyCounts} />
        </>
      ) : null}

      {stats.topTags.length ? (
        <>
          <Label style={{ marginTop: 20 }}>Tags les plus utilisés</Label>
          {stats.topTags.slice(0, 8).map((t) => (
            <Pressable
              key={t.name}
              onPress={() => goHome({ tag: t.name })}
              accessibilityRole="button"
              accessibilityLabel={`${t.name} : ${t.count} plume${t.count > 1 ? "s" : ""}`}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 }}
            >
              <View style={{ width: 96 }}>
                <TagBadge name={t.name} color={t.color} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ width: `${(t.count / maxTag) * 100}%`, height: 10, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: palette.teal }} />
              </View>
              <Text style={{ width: 28, textAlign: "right", fontSize: 12.5, color: alpha(palette.ink, 0.6), fontVariant: ["tabular-nums"] }}>{t.count}</Text>
            </Pressable>
          ))}
        </>
      ) : null}

      {stats.topDomains.length ? (
        <>
          <Label style={{ marginTop: 20 }}>Sites</Label>
          {stats.topDomains.slice(0, 6).map((d) => (
            <View key={d.domain} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: palette.muted }}>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 13.5, color: palette.ink }}>{d.domain}</Text>
              <Text style={{ fontSize: 13, color: alpha(palette.ink, 0.6), fontVariant: ["tabular-nums"] }}>{d.count}</Text>
            </View>
          ))}
        </>
      ) : null}

      {stats.strata.length ? (
        <>
          <Label style={{ marginTop: 20 }}>Strates · tes mois en couleurs</Label>
          {[...stats.strata].reverse().slice(0, 12).map((s) => (
            <View key={s.key} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
              <Text style={{ width: 104, fontSize: 12, color: alpha(palette.ink, 0.7) }}>{s.label}</Text>
              <View style={{ flex: 1, flexDirection: "row", gap: 2, height: 14 }}>
                {s.colors.slice(0, 12).map((c, i) => (
                  <View key={i} style={{ flex: 1, maxWidth: 22, borderRadius: 3, backgroundColor: c }} />
                ))}
              </View>
              <Text style={{ width: 24, textAlign: "right", fontSize: 12, color: alpha(palette.ink, 0.6), fontVariant: ["tabular-nums"] }}>{s.count}</Text>
            </View>
          ))}
        </>
      ) : null}
    </SubScreen>
  )
}
