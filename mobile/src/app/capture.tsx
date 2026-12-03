import { Image } from "expo-image"
import { router, useLocalSearchParams } from "expo-router"
import { Camera, Check, ChevronLeft, FolderPlus, Play, RotateCw, TriangleAlert } from "lucide-react-native"
import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Button, Chip, Field, Muted, Title } from "@/components/ui"
import { askGalleryAccess, importShot, openCamera, type Shot, takenSince } from "@/lib/capture"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { alpha } from "@/lib/theme"
import type { Collection } from "@/lib/types"
import { ItemIcon } from "@/components/ItemIcon"
import { LimitNotice } from "@/components/LimitNotice"
import { SensitiveRow } from "@/components/SensitiveRow"
import { limitOf } from "@/lib/plan"

type Status = "waiting" | "sending" | "done" | "failed"

/**
 * Photo session: pick the folder, open the camera, shoot freely, come back.
 * Everything taken meanwhile lands in that folder (and stays in the gallery).
 */
export default function Capture() {
  const { palette, namesParams, filters, photoPlace } = usePrefs()
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ collection?: string }>()
  const [collections, setCollections] = useState<Collection[]>([])
  const [dest, setDest] = useState<string | null>(params.collection || filters.collection || null)
  const [newName, setNewName] = useState<string | null>(null)
  const [shots, setShots] = useState<Shot[]>([])
  const [status, setStatus] = useState<Record<string, Status>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [phase, setPhase] = useState<"setup" | "camera" | "importing" | "done">("setup")
  const [problem, setProblem] = useState<string | null>(null)
  /** « Sensible »: every shot of the session marked sensitive on its own. */
  const [sensitive, setSensitive] = useState(false)
  /** The free plan is full: the rest of the session is not sent (they stay in the gallery). */
  const [limit, setLimit] = useState<string | null>(null)
  const sent = useRef(new Set<string>())

  useEffect(() => {
    api<Collection[]>(`/api/collections?${namesParams()}`)
      .then((d) => setCollections(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [namesParams])

  const destName = collections.find((c) => c.id === dest)?.name

  const createFolder = async () => {
    const name = newName?.trim()
    if (!name) return
    try {
      const c = await api<Collection>("/api/collections", { method: "POST", json: { name } })
      setCollections((l) => [...l, c])
      setDest(c.id)
      setNewName(null)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Création de la collection impossible.")
    }
  }

  const importAll = useCallback(
    async (list: Shot[]) => {
      setPhase("importing")
      for (const s of list) {
        if (sent.current.has(s.id)) continue
        setStatus((m) => ({ ...m, [s.id]: "sending" }))
        try {
          await importShot(s, dest ? [dest] : [], photoPlace, sensitive)
          sent.current.add(s.id)
          setStatus((m) => ({ ...m, [s.id]: "done" }))
        } catch (e) {
          setStatus((m) => ({ ...m, [s.id]: "failed" }))
          setErrors((m) => ({ ...m, [s.id]: e instanceof Error ? e.message : "Envoi impossible" }))
          const limited = limitOf(e)
          if (limited) {
            setLimit(limited)
            // Every next one would be refused the same way.
            for (const rest of list) if (!sent.current.has(rest.id)) setStatus((m) => ({ ...m, [rest.id]: "failed" }))
            break
          }
        }
      }
      setPhase("done")
    },
    [dest, photoPlace, sensitive]
  )

  const shoot = async () => {
    setProblem(null)
    const access = await askGalleryAccess()
    if (access === "denied") {
      setProblem("Autorise l'accès aux photos et vidéos : Muninn ne lit que celles prises pendant la session.")
      return
    }
    if (access === "limited") {
      setProblem("Muninn n'a accès qu'à certaines photos : il ne verra pas celles que tu vas prendre. Choisis « Toujours tout autoriser » dans les autorisations de l'app ; Muninn ne lira toujours que celles de la session.")
      return
    }
    setPhase("camera")
    const startedAt = await openCamera()
    const taken = await takenSince(startedAt)
    if (!taken.length) {
      setPhase(shots.length ? "done" : "setup")
      setProblem("Aucune photo ni vidéo prise pendant cette session.")
      return
    }
    setShots((l) => [...l, ...taken.filter((t) => !l.some((x) => x.id === t.id))])
    void importAll(taken)
  }

  const failed = shots.filter((s) => status[s.id] === "failed")
  const doneCount = shots.filter((s) => status[s.id] === "done").length

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper, paddingTop: insets.top + 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingBottom: 6 }}>
        <Pressable onPress={() => router.back()} accessibilityLabel="Retour" hitSlop={10} style={{ padding: 6 }}>
          <ChevronLeft size={22} color={palette.ink} />
        </Pressable>
        <Title>Photos et vidéos</Title>
      </View>

      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: insets.bottom + 120, gap: 18 }}>
        <View style={{ gap: 10 }}>
          <Muted>Elles iront dans</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Chip label="Aucune collection" on={dest === null} onPress={() => setDest(null)} />
            {collections.map((c) => (
              <Chip key={c.id} left={c.icon ? <ItemIcon icon={c.icon} size={15} color={dest === c.id ? palette.paper : palette.sub} /> : undefined} label={c.name} on={dest === c.id} onPress={() => setDest(c.id)} />
            ))}
            <Chip label="Nouvelle collection" tone="teal" left={<FolderPlus size={13} color={palette.teal} />} onPress={() => setNewName("")} />
          </View>
          {newName !== null ? (
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Field
                value={newName}
                onChangeText={setNewName}
                placeholder="Soirée 12/11"
                autoFocus
                onSubmitEditing={createFolder}
                containerStyle={{ flex: 1 }}
              />
              <Button label="Créer" onPress={createFolder} disabled={!newName.trim()} />
            </View>
          ) : null}
        </View>

        <SensitiveRow value={sensitive} onChange={setSensitive} />

        <Button
          label={shots.length ? "Reprendre des photos" : "Ouvrir l'appareil photo"}
          icon={<Camera size={18} color={palette.paper} />}
          onPress={shoot}
          disabled={phase === "camera" || phase === "importing"}
        />
        <Muted style={{ fontSize: 12 }}>
          L’appareil photo du téléphone s’ouvre avec tous ses modes, photo comme vidéo. Reviens dans Muninn quand tu as fini : tout ce que tu as pris
          pendant la session est importé{destName ? ` dans « ${destName} »` : ""}, et reste dans ta galerie. Muninn ne lit rien d’autre.
        </Muted>

        {problem ? (
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <TriangleAlert size={16} color={palette.coral} />
            <Text style={{ flex: 1, color: palette.coral, fontSize: 13 }}>{problem}</Text>
          </View>
        ) : null}

        {shots.length ? (
          <View style={{ gap: 10 }}>
            <Text style={{ color: palette.ink, fontWeight: "600" }}>
              {phase === "importing" ? `Import… ${doneCount} / ${shots.length}` : `${doneCount} importée${doneCount > 1 ? "s" : ""} sur ${shots.length}`}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {shots.map((s) => (
                <View key={s.id} style={{ width: "31.8%", aspectRatio: 1, borderRadius: 12, overflow: "hidden", backgroundColor: palette.muted }}>
                  <Image source={{ uri: s.uri }} style={{ flex: 1 }} contentFit="cover" />
                  {s.kind === "video" ? (
                    <View style={{ position: "absolute", left: 6, bottom: 6, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "rgba(0,0,0,.45)", borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 }}>
                      <Play size={10} color="#fff" fill="#fff" />
                      <Text style={{ color: "#fff", fontSize: 10, fontWeight: "600" }}>{Math.round(s.duration)} s</Text>
                    </View>
                  ) : null}
                  <View style={{ position: "absolute", top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: status[s.id] === "failed" ? palette.coral : status[s.id] === "done" ? palette.teal : alpha("#000", 0.35) }}>
                    {status[s.id] === "done" ? (
                      <Check size={14} color="#fff" />
                    ) : status[s.id] === "failed" ? (
                      <TriangleAlert size={12} color="#fff" />
                    ) : (
                      <ActivityIndicator size="small" color="#fff" />
                    )}
                  </View>
                </View>
              ))}
            </View>
            {limit && phase === "done" ? <LimitNotice message={limit} /> : null}
            {failed.length && phase === "done" && !limit ? (
              <View style={{ gap: 8 }}>
                <Muted style={{ fontSize: 12 }}>{errors[failed[0].id]}</Muted>
                <Button
                  kind="ghost"
                  label={`Réessayer (${failed.length})`}
                  icon={<RotateCw size={16} color={palette.ink} />}
                  onPress={() => void importAll(failed)}
                />
              </View>
            ) : null}
            {phase === "done" && (!failed.length || limit) ? (
              <Button kind="ghost" label="Terminé" onPress={() => router.back()} />
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  )
}
