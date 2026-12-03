import { AlertTriangle, Camera, History, Info } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native"
import { Text } from "@/components/Text"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { alpha } from "@/lib/theme"
import { ImageViewer } from "./ImageViewer"
import { Label, Muted, Thumb } from "./ui"

interface Snapshot {
  id: string
  imageUrl: string
  distanceFromPrevious?: number | null
  changed: boolean
  capturedAt: string
}

const fmt = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })

/**
 * The page archive, as on the web's SnapshotTimeline: every capture of the
 * page, a warning where it changed, before/after to compare, and a button to
 * capture now. Dates are chips to tap rather than a slider, which is easier
 * with a thumb; a capture opens full screen to read it.
 */
export function SnapshotTimeline({ bookmarkId, hasUrl }: { bookmarkId: string; hasUrl: boolean }) {
  const { palette } = usePrefs()
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [index, setIndex] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [unavailable, setUnavailable] = useState<string | null>(null)
  const [threshold, setThreshold] = useState(12)
  const [capturing, setCapturing] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [compare, setCompare] = useState(false)
  const [viewing, setViewing] = useState<Snapshot | null>(null)

  const load = useCallback(
    (selectLast: boolean) =>
      api<{ snapshots: Snapshot[]; unavailableReason: string | null; driftThreshold: number }>(`/api/bookmarks/${bookmarkId}/snapshot`)
        .then((d) => {
          const list = Array.isArray(d.snapshots) ? d.snapshots : []
          setSnapshots(list)
          setUnavailable(d.unavailableReason ?? null)
          setThreshold(d.driftThreshold ?? 12)
          if (selectLast) setIndex(Math.max(0, list.length - 1))
        })
        .catch(() => {})
        .finally(() => setLoaded(true)),
    [bookmarkId]
  )

  useEffect(() => {
    void load(true)
  }, [load])

  const capture = async () => {
    setCapturing(true)
    setMessage(null)
    try {
      const r = await api<{ unchanged?: boolean; snapshot?: { changed?: boolean; distanceFromPrevious?: number } }>(
        `/api/bookmarks/${bookmarkId}/snapshot`,
        { method: "POST" }
      )
      setMessage(
        r.snapshot?.changed
          ? `La page a changé (${r.snapshot.distanceFromPrevious}/64 bits).`
          : r.unchanged
            ? "Capture identique à la précédente."
            : "Capture enregistrée."
      )
      await load(true)
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Capture échouée.")
    } finally {
      setCapturing(false)
    }
  }

  // Nothing archived and no way to archive: don't advertise a dead feature.
  if (!loaded || !hasUrl || (snapshots.length === 0 && unavailable)) return null

  const current = snapshots[index]
  const previous = index > 0 ? snapshots[index - 1] : null
  const drifts = snapshots.filter((s) => s.changed).length

  const shot = (s: Snapshot, caption?: string) => (
    <Pressable
      onPress={() => setViewing(s)}
      accessibilityLabel={`Capture du ${fmt(s.capturedAt)}, plein écran`}
      style={{ flex: 1, height: compare ? 260 : 340, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: palette.muted }}
    >
      {/* Page captures are tall: show the top, the whole page opens on tap. */}
      <Thumb src={s.imageUrl} style={{ flex: 1 }} contentPosition="top" />
      {caption ? (
        <Text style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 8, paddingVertical: 4, fontSize: 10.5, color: "#fff", backgroundColor: "rgba(34,37,43,0.7)" }}>
          {caption}
        </Text>
      ) : null}
    </Pressable>
  )

  return (
    <View style={{ marginTop: 22 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
          <History size={13} color={alpha(palette.ink, 0.4)} />
          <Label style={{ marginBottom: 0 }}>Archive de la page</Label>
          {snapshots.length > 0 ? (
            <Text style={{ fontSize: 11, color: alpha(palette.ink, 0.35) }}>
              · {snapshots.length} · {drifts} changement{drifts > 1 ? "s" : ""}
            </Text>
          ) : null}
        </View>
        <Pressable
          onPress={capture}
          disabled={capturing || !!unavailable}
          accessibilityRole="button"
          style={{ flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 999, borderWidth: 1, borderColor: palette.muted, paddingHorizontal: 10, paddingVertical: 5, opacity: capturing || unavailable ? 0.45 : 1 }}
        >
          {capturing ? <ActivityIndicator size="small" color={palette.ink} /> : <Camera size={13} color={palette.ink} />}
          <Text style={{ fontSize: 12, fontWeight: "500", color: alpha(palette.ink, 0.75) }}>{capturing ? "Capture…" : "Capturer"}</Text>
        </Pressable>
      </View>

      {unavailable ? (
        <View style={{ flexDirection: "row", gap: 6, borderRadius: 10, backgroundColor: palette.muted, padding: 10, marginBottom: 8 }}>
          <Info size={13} color={alpha(palette.ink, 0.5)} style={{ marginTop: 1 }} />
          <Text style={{ flex: 1, fontSize: 11.5, color: alpha(palette.ink, 0.55) }}>{unavailable}</Text>
        </View>
      ) : null}
      {message ? <Muted style={{ fontSize: 12, marginBottom: 8 }}>{message}</Muted> : null}

      {snapshots.length === 0 ? (
        <Muted style={{ fontSize: 12 }}>Aucune capture. Archive la page pour suivre ses changements dans le temps.</Muted>
      ) : current ? (
        <>
          {current.changed && previous ? (
            <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start", borderRadius: 10, borderWidth: 1, borderColor: alpha(palette.orange, 0.4), backgroundColor: alpha(palette.orange, 0.1), padding: 10, marginBottom: 8 }}>
              <AlertTriangle size={14} color={palette.orange} style={{ marginTop: 1 }} />
              <Text style={{ flex: 1, fontSize: 12, lineHeight: 17, color: alpha(palette.ink, 0.75) }}>
                <Text style={{ fontWeight: "700", color: palette.orange }}>La page a changé</Text> entre le {fmt(previous.capturedAt)} et le{" "}
                {fmt(current.capturedAt)} : {current.distanceFromPrevious}/64 bits d&apos;écart (seuil {threshold}).
              </Text>
              <Text onPress={() => setCompare((c) => !c)} style={{ fontSize: 12, fontWeight: "600", color: palette.orange }}>
                {compare ? "Simple" : "Comparer"}
              </Text>
            </View>
          ) : null}

          <View style={{ flexDirection: "row", gap: 8 }}>
            {compare && previous && current.changed ? shot(previous, `Avant · ${fmt(previous.capturedAt)}`) : null}
            {shot(current, compare && previous && current.changed ? `Après · ${fmt(current.capturedAt)}` : undefined)}
          </View>

          {snapshots.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingTop: 10 }}>
              {snapshots.map((s, i) => {
                const on = i === index
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => {
                      setIndex(i)
                      setCompare(false)
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={{ flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: on ? palette.ink : palette.muted }}
                  >
                    {s.changed ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: palette.orange }} /> : null}
                    <Text style={{ fontSize: 11.5, fontWeight: "500", color: on ? palette.paper : alpha(palette.ink, 0.7) }}>{fmt(s.capturedAt)}</Text>
                  </Pressable>
                )
              })}
            </ScrollView>
          ) : null}
        </>
      ) : null}

      <ImageViewer src={viewing?.imageUrl ?? null} title={viewing ? `Capture du ${fmt(viewing.capturedAt)}` : undefined} onClose={() => setViewing(null)} />
    </View>
  )
}
