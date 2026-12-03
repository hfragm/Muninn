import { router } from "expo-router"
import { Calendar, ChevronLeft, ChevronRight, ExternalLink, Shuffle } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { VeilHandle } from "@/components/BookmarkCard"
import { Button, Muted, TagBadge, Thumb, Title } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { useReveal } from "@/lib/reveal"
import { useRefreshOnReturn } from "@/lib/refresh"
import { alpha, raised } from "@/lib/theme"
import type { Bookmark } from "@/lib/types"

function savedAgo(iso: string) {
  const months = Math.floor((Date.now() - new Date(iso).getTime()) / (30 * 86400000))
  if (months < 1) return "Sauvegardé ce mois-ci"
  return months < 12 ? `Sauvegardé il y a ${months} mois` : `Sauvegardé il y a ${Math.floor(months / 12)} an${months >= 24 ? "s" : ""}`
}

/**
 * One forgotten plume at a time; image whole on top, text below, as on the
 * web. A page of its own, opened from Plus, with a way back.
 */
export default function Discover() {
  const { palette, nsfwParams, panicEpoch, isVeiled } = usePrefs()
  const insets = useSafeAreaInsets()
  const [drawn, setB] = useState<Bookmark | null>(null)
  // « Voilé »: holding the eye fetches the drawn plume in clear, letting go forgets it.
  const { plume: peek, reveal } = useReveal(drawn?.id ?? "")
  const b = peek ?? drawn
  const held = !!peek
  /** Saved on this calendar day in earlier years — same list as the web's strip. */
  const [onThisDay, setOnThisDay] = useState<Bookmark[]>([])
  const [loading, setLoading] = useState(true)

  const fetchOne = useCallback(
    (exclude?: string) => {
      const p = nsfwParams()
      if (exclude) p.set("exclude", exclude)
      return api<{ bookmark: Bookmark | null; onThisDay?: Bookmark[] }>(`/api/bookmarks/discover?${p}`)
        .then((d) => {
          setB(d.bookmark)
          setOnThisDay(Array.isArray(d.onThisDay) ? d.onThisDay : [])
        })
        .catch(() => setB(null))
        .finally(() => setLoading(false))
    },
    [nsfwParams]
  )

  const next = (exclude?: string) => {
    setLoading(true)
    void fetchOne(exclude)
  }

  useEffect(() => {
    void fetchOne()
  }, [fetchOne, panicEpoch])

  // Back from the plume's page: if it was deleted there, draw another.
  useRefreshOnReturn(
    useCallback(() => {
      if (b) void api(`/api/bookmarks/${b.id}`).catch(() => fetchOne())
    }, [b, fetchOne])
  )

  const open = () => {
    if (!b?.url) return
    void api(`/api/bookmarks/${b.id}/open`, { method: "POST" }).catch(() => {})
    void Linking.openURL(b.url)
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper, paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingBottom: 10 }}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/more"))}
          accessibilityLabel="Retour"
          hitSlop={8}
          style={({ pressed }) => [{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.95 : 1 }] }, raised(palette, 0.6)]}
        >
          <ChevronLeft size={22} color={palette.ink} strokeWidth={2.2} />
        </Pressable>
        {/* Same title size as the other pages (SubScreen): at 44 it touched both round buttons. */}
        <View style={{ flex: 1, paddingHorizontal: 4 }}>
          <Title style={{ fontSize: 28, lineHeight: 36 }}>Découvrir</Title>
        </View>
        <Pressable
          onPress={() => void next(b?.id)}
          accessibilityLabel="Une autre plume"
          style={({ pressed }) => [{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.95 : 1 }] }, raised(palette, 0.6)]}
        >
          <Shuffle size={18} color={palette.ink} />
        </Pressable>
      </View>

      {loading && !b ? (
        <ActivityIndicator color={palette.teal} style={{ marginTop: 60 }} />
      ) : !b ? (
        <Muted style={{ textAlign: "center", marginTop: 60 }}>Aucune plume trouvée.</Muted>
      ) : (
        <>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 110 }}>
          <Pressable
            onPress={() => router.push(`/bookmark/${b.id}`)}
            style={[{ borderRadius: 24, overflow: "hidden", backgroundColor: palette.surface, opacity: loading ? 0.5 : 1 }, raised(palette, 0.8)]}
          >
            {b.image ? <Thumb src={b.image} blur={isVeiled(b) && !held} style={{ width: "100%", height: 380 }} /> : null}
            {isVeiled(b) ? <VeilHandle onHold={reveal} /> : null}
            <View style={{ padding: 16 }}>
              <Text style={{ fontSize: 10.5, letterSpacing: 0.8, textTransform: "uppercase", color: alpha(palette.ink, 0.35) }}>
                {savedAgo(b.createdAt)}
                {b.openCount ? "" : " · jamais rouvert"}
              </Text>
              <Text style={{ fontSize: 19, fontWeight: "650" as never, marginTop: 6, lineHeight: 25, color: palette.ink }}>{isVeiled(b) && !held ? "Contenu voilé" : b.title}</Text>
              {b.description && !(isVeiled(b) && !held) ? <Muted style={{ fontSize: 13, lineHeight: 19, marginTop: 6 }}>{b.description}</Muted> : null}
              {b.tags.length && !(isVeiled(b) && !held) ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 10 }}>
                  {b.tags.map((t) => <TagBadge key={t.id} name={t.name} color={t.color} />)}
                </View>
              ) : null}
            </View>
          </Pressable>

          {onThisDay.length > 0 ? (
            <View style={{ marginTop: 20, borderRadius: 16, backgroundColor: alpha(palette.ink, 0.88), padding: 14 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 }}>
                <Calendar size={13} color={alpha(palette.paper, 0.55)} />
                <Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.8, textTransform: "uppercase", color: alpha(palette.paper, 0.55) }}>
                  En ce jour, les années précédentes
                </Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {onThisDay.map((d) => (
                  <Pressable
                    key={d.id}
                    onPress={() => router.push(`/bookmark/${d.id}`)}
                    style={{ width: 150, borderRadius: 10, overflow: "hidden", backgroundColor: alpha(palette.paper, 0.1) }}
                  >
                    {d.image ? <Thumb src={d.image} blur={isVeiled(d)} style={{ width: "100%", height: 90 }} /> : null}
                    <View style={{ padding: 8, gap: 4 }}>
                      <Text numberOfLines={2} style={{ fontSize: 12, color: alpha(palette.paper, 0.85) }}>{isVeiled(d) ? "Contenu voilé" : d.title}</Text>
                      <Text style={{ fontSize: 11, color: alpha(palette.paper, 0.4), fontVariant: ["tabular-nums"] }}>{new Date(d.createdAt).getFullYear()}</Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </ScrollView>
        {/* Fixed at the bottom, each button always in the same place: « Suivant » moved with the card's height and the next tap opened the link. */}
        <View style={{ position: "absolute", left: 18, right: 18, bottom: insets.bottom + 16, flexDirection: "row", gap: 10 }}>
          <Button label="Suivant" kind="ghost" onPress={() => void next(b.id)} icon={<ChevronRight size={16} color={palette.ink} />} style={{ flex: 1, flexDirection: "row-reverse" }} />
          <Button label="Ouvrir" onPress={open} disabled={!b.url} icon={<ExternalLink size={15} color={palette.paper} />} style={{ flex: 1 }} />
        </View>
        </>
      )}
    </View>
  )
}
