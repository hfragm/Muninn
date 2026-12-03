import { router, useLocalSearchParams } from "expo-router"
import { Avatar } from "@/components/Avatar"
import { ChevronLeft, ExternalLink, MapPin, Pencil, Play, Send, Share2, Trash2 } from "lucide-react-native"
import { useEffect, useState } from "react"
import { ActivityIndicator, Linking, Pressable, ScrollView, Share, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { VeilHandle } from "@/components/BookmarkCard"
import { BookmarkEditor } from "@/components/BookmarkEditor"
import { ListChips } from "@/components/ListEditor"
import { ImageViewer } from "@/components/ImageViewer"
import { VideoPlayer } from "@/components/VideoPlayer"
import { SnapshotTimeline } from "@/components/SnapshotTimeline"
import { SensitiveRow } from "@/components/SensitiveRow"
import { Button, Field, Label, Muted, TagBadge, Thumb } from "@/components/ui"
import { confirmDestructive } from "@/lib/confirm"
import { usePrefs } from "@/lib/prefs"
import { fetchRevealed, LOCKED, useReveal } from "@/lib/reveal"
import { api, ApiError, goneIsDone } from "@/lib/session"
import { refreshWidgets } from "@/widget/refresh"
import Svg, { G, Path } from "react-native-svg"
import { fonts, glass, inset, raised } from "@/lib/theme"
import type { Bookmark, List } from "@/lib/types"
import { typeLabel } from "@/lib/labels"
import { ItemIcon } from "@/components/ItemIcon"
import { Markdown } from "@/components/Markdown"
import { notice, toast } from "@/components/Dialog"
import { ShareSheet } from "@/components/ShareSheet"

function domain(url?: string | null) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : ""
  } catch {
    return ""
  }
}

function ago(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (days < 1) return "aujourd'hui"
  if (days < 31) return `il y a ${days} j`
  if (days < 365) return `il y a ${Math.floor(days / 30)} mois`
  const y = Math.floor(days / 365)
  return `il y a ${y} an${y > 1 ? "s" : ""}`
}

export default function BookmarkScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { palette, setFilters, nsfwParams, panicEpoch, isVeiled, shownName, ensureUnlocked, nsfwMode } = usePrefs()
  // Veiled bookmark: the server sent a placeholder. Holding the eye fetches the
  // plume in clear for as long as it is held; « Dévoiler la page » fetches it
  // for the rest of the visit. Neither copy outlives this screen.
  const { plume: peek, reveal } = useReveal(String(id))
  const [clear, setClear] = useState<Bookmark | null>(null)
  const unveiled = clear !== null
  const insets = useSafeAreaInsets()
  const [base, setB] = useState<Bookmark | null>(null)
  const b = clear ?? peek ?? base
  const held = !!peek
  const [similarState, setSimilar] = useState<{ epoch: number; items: Bookmark[] }>({ epoch: 0, items: [] })
  const [notes, setNotes] = useState("")
  const [savedNotes, setSavedNotes] = useState("")
  const [writing, setWriting] = useState(false)
  /** retry: false for a plume that is not there (404), true for a failure worth another go. */
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null)
  /** Bumped by « Réessayer »: a dropped connection is not a missing plume. */
  const [attempt, setAttempt] = useState(0)
  const [viewing, setViewing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [sharing, setSharing] = useState(false)
  /** The checklists, and whether this bookmark is in each. */
  const [lists, setLists] = useState<List[]>([])
  useEffect(() => {
    api<List[]>(`/api/lists?bookmark=${id}`)
      .then((d) => setLists(Array.isArray(d) ? d.filter((l) => l.role !== "read") : []))
      .catch(() => {})
  }, [id])
  const toggleList = async (listId: string) => {
    const l = lists.find((x) => x.id === listId)
    if (!l) return
    const into = !l.contains
    setLists((ls) => ls.map((x) => (x.id === listId ? { ...x, contains: into, done: false } : x)))
    try {
      if (into) await api(`/api/lists/${listId}/items`, { method: "POST", json: { bookmarkIds: [id] } })
      else await api(`/api/lists/${listId}/items/${id}`, { method: "DELETE" })
    } catch {
      setLists((ls) => ls.map((x) => (x.id === listId ? l : x)))
    }
  }

  useEffect(() => {
    // With the app's NSFW params: during a panic a lens forcing NSFW on must not
    // let a hidden bookmark open from a stale link. Hidden answers 404.
    api<Bookmark>(`/api/bookmarks/${id}?${nsfwParams()}`)
      .then((d) => {
        setClear(null)
        setB(d)
        setNotes(d.notes ?? "")
        setSavedNotes(d.notes ?? "")
      })
      .catch((e) =>
        setError(
          e instanceof ApiError && e.status === 404
            ? { message: "Plume introuvable.", retry: false }
            : { message: "Impossible de charger cette plume. Vérifie la connexion.", retry: true }
        )
      )
    const p = nsfwParams()
    p.set("similar", String(id))
    p.set("limit", "8")
    api<Bookmark[]>(`/api/bookmarks?${p}`)
      .then((d) => setSimilar({ epoch: panicEpoch, items: Array.isArray(d) ? d : [] }))
      .catch(() => {})
  }, [id, nsfwParams, panicEpoch, attempt])

  // A panic while a bookmark is open drops the similar strip at once, even when
  // "revenir à l'accueil" is off.
  const similar = similarState.epoch === panicEpoch ? similarState.items : []

  // Opened from a widget or a link on a cold start, there is nothing behind.
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"))

  if (error) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: palette.paper }}>
        <Muted style={{ textAlign: "center", paddingHorizontal: 24 }}>{error.message}</Muted>
        {error.retry ? (
          <Button
            label="Réessayer"
            onPress={() => {
              setError(null)
              setAttempt((n) => n + 1)
            }}
          />
        ) : null}
        <Button label="Retour" kind="ghost" onPress={goBack} />
      </View>
    )
  }
  if (!b) return <ActivityIndicator color={palette.teal} style={{ flex: 1, backgroundColor: palette.paper }} />

  const open = () => {
    if (!b.url) return
    // Opening counts as reading it, as on the web. Fire and forget.
    void api(`/api/bookmarks/${b.id}/open`, { method: "POST" }).catch(() => {})
    void Linking.openURL(b.url)
  }

  const saveNotes = async () => {
    const next = notes
    try {
      await api(`/api/bookmarks/${b.id}`, {
        method: "PUT",
        // The route assigns these fields wholesale, so send them back unchanged.
        json: {
          url: b.url,
          title: b.title,
          description: b.description,
          image: b.image,
          type: b.type,
          favicon: b.favicon,
          notes: next,
        },
      })
      setSavedNotes(next)
    } catch {
      setNotes(savedNotes)
    }
  }

  const remove = async () => {
    if (!(await confirmDestructive("Supprimer cette plume ?", "Elle disparaît pour de bon, ici et sur le site."))) return
    try {
      await api(`/api/bookmarks/${b.id}`, { method: "DELETE" }).catch(goneIsDone)
    } catch {
      // Leaving would make it look deleted; it would come back on the grid.
      void notice("Suppression impossible", "La plume n'a pas été supprimée. Vérifie la connexion et réessaie.")
      return
    }
    refreshWidgets()
    goBack()
  }

  /**
   * « Sensible » on this plume alone. Marked while sensitive content is
   * hidden, it leaves the screen at once; veiled, it reloads as the placeholder.
   */
  const setSensitive = async (v: boolean) => {
    try {
      await api(`/api/bookmarks/${b.id}`, { method: "PUT", json: { nsfw: v } })
    } catch {
      void notice("Changement impossible", "Vérifie la connexion et réessaie.")
      return
    }
    refreshWidgets()
    if (v && nsfwMode !== "visible") {
      setClear(null)
      toast(nsfwMode === "hidden" ? "Plume marquée sensible : masquée" : "Plume marquée sensible : voilée")
      if (nsfwMode === "hidden") goBack()
      else setAttempt((a) => a + 1)
      return
    }
    setB((prev) => (prev ? { ...prev, nsfw: v } : prev))
    setClear((prev) => (prev ? { ...prev, nsfw: v } : prev))
  }

  const unveil = async () => {
    let d = await fetchRevealed(b.id)
    // With a code: asked once (or the finger), then the plume again.
    if (d === LOCKED) d = (await ensureUnlocked()) ? await fetchRevealed(b.id) : null
    if (!d || d === LOCKED) {
      void notice("Impossible d'afficher ce contenu", "Vérifie la connexion et réessaie.")
      return
    }
    setClear(d)
    setNotes(d.notes ?? "")
    setSavedNotes(d.notes ?? "")
  }

  // Veiled until unveiled: holding the eye only peeks at the image and title.
  const sealed = isVeiled(base ?? b) && !unveiled
  const hidden = sealed && !held
  // Icons sit on the photo when there is one, on the page otherwise.
  const iconInk = b.image ? "#22252b" : palette.ink

  const roundBtn = { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", ...glass } as const

  return (
    <>
    <ImageViewer src={viewing && !b.video ? (b.image ?? null) : null} title={b.title} onClose={() => setViewing(false)} />
    <VideoPlayer src={viewing && b.video ? b.video : null} onClose={() => setViewing(false)} />
    <ShareSheet bookmarkId={String(id)} visible={sharing} onClose={() => setSharing(false)} />
    <BookmarkEditor bookmark={b} visible={editing} onClose={() => setEditing(false)} onSaved={(saved) => (clear ? setClear({ ...saved, notes: b.notes }) : setB({ ...saved, notes: b.notes }))} />
    <ScrollView style={{ flex: 1, backgroundColor: palette.paper }} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
      <View style={{ height: b.image ? 390 : insets.top + 70 }}>
        {b.image ? (
          <Pressable
            // Full screen would show the image sharp, with its title: not while veiled.
            onPress={() => !sealed && setViewing(true)}
            accessibilityRole="imagebutton"
            accessibilityLabel={b.video ? "Lire la vidéo" : "Voir l'image en plein écran"}
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          >
            <Thumb src={b.image} style={{ flex: 1 }} blur={hidden} />
            {b.video && !sealed ? (
              <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,.45)" }}>
                  <Play size={28} color="#fff" fill="#fff" style={{ marginLeft: 3 }} />
                </View>
              </View>
            ) : null}
          </Pressable>
        ) : null}
        {b.image && sealed ? <VeilHandle onHold={reveal} /> : null}
        {b.image ? <PaperWaves paper={palette.paper} /> : null}
        <View style={{ position: "absolute", top: insets.top + 8, left: 18, right: 18, flexDirection: "row", justifyContent: "space-between" }}>
          <Pressable onPress={goBack} accessibilityLabel="Retour" style={roundBtn}>
            <ChevronLeft size={18} color={iconInk} />
          </Pressable>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {b.url ? (
              <Pressable onPress={() => Share.share({ message: b.url!, title: b.title })} accessibilityLabel="Partager le lien" style={roundBtn}>
                <Share2 size={16} color={iconInk} />
              </Pressable>
            ) : null}
            {/* Someone else's plume, met in a shared list: read only. A veiled
                placeholder has nothing to edit (saving it would rename the
                plume « Contenu voilé » and strip its tags): unveil first. */}
            {b.readOnly || sealed ? null : (
              <>
                <Pressable onPress={() => setEditing(true)} accessibilityLabel="Modifier" style={roundBtn}>
                  <Pencil size={16} color={iconInk} />
                </Pressable>
                <Pressable onPress={remove} accessibilityLabel="Supprimer" style={roundBtn}>
                  <Trash2 size={16} color="#b04a32" />
                </Pressable>
              </>
            )}
          </View>
        </View>
      </View>

      <View style={{ paddingHorizontal: 18, paddingTop: 16 }}>
        <Text style={{ fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.4, color: palette.sub }}>
          {[typeLabel(b.type), hidden ? "" : domain(b.url), ago(b.createdAt)].filter(Boolean).join(" · ").toUpperCase()}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 8 }}>
          {b.icon && !hidden ? (
            <View style={{ marginTop: 2 }}>
              <ItemIcon icon={b.icon} size={26} color={palette.ink} />
            </View>
          ) : null}
          <Text style={{ flex: 1, fontSize: 25, fontWeight: "800", lineHeight: 29, letterSpacing: -0.3, color: palette.ink }}>{hidden ? "Contenu voilé" : b.title}</Text>
        </View>
        {b.latitude != null && b.longitude != null && !hidden ? (
          <Pressable
            onPress={() => {
              const label = encodeURIComponent(b.place ?? b.title)
              void Linking.openURL(`geo:${b.latitude},${b.longitude}?q=${b.latitude},${b.longitude}(${label})`).catch(() =>
                Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${b.latitude},${b.longitude}`)
              )
            }}
            accessibilityRole="link"
            accessibilityLabel={`Voir ${b.place ?? "le lieu"} sur une carte`}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, alignSelf: "flex-start", opacity: pressed ? 0.6 : 1 })}
          >
            <MapPin size={14} color={palette.teal} strokeWidth={2.2} />
            <Text style={{ fontSize: 13.5, fontWeight: "600", color: palette.teal }}>{b.place ?? `${b.latitude.toFixed(4)}, ${b.longitude.toFixed(4)}`}</Text>
          </Pressable>
        ) : null}

        {/* The collections it belongs to, each opening its folder on the grid. */}
        {!hidden && b.collections?.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
            {b.collections.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => {
                  setFilters({ collection: c.id, folder: true, tag: "", type: "", hue: null, q: "", sort: "createdAt" })
                  router.navigate("/")
                }}
                accessibilityRole="button"
                accessibilityLabel={`Ouvrir la collection ${shownName("collection", c)}`}
                style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 6, height: 30, borderRadius: 15, paddingHorizontal: 11, maxWidth: "100%", transform: [{ scale: pressed ? 0.95 : 1 }] }, raised(palette, 0.4)]}
              >
                <ItemIcon icon={shownName("collection", c) === c.name ? c.icon : "lucide:lock"} fallback="lucide:folder" size={13} color={palette.ink} />
                <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12.5, fontWeight: "700", color: palette.ink }}>{shownName("collection", c)}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 10 }}>
          {(hidden ? [] : b.tags).map((t) => (
            <TagBadge
              key={t.id}
              name={t.name}
              color={t.color}
              onPress={() => {
                setFilters({ tag: t.name, collection: "", type: "", hue: null, q: "", sort: "createdAt" })
                router.navigate("/")
              }}
            />
          ))}
          {b.dominantColor && b.colorHue != null ? (
            <Pressable
              onPress={() => {
                // The swatch deep-links to the home grid at this hue, as on the web.
                setFilters({ hue: Math.round(b.colorHue!), tag: "", collection: "", type: "", q: "" })
                router.navigate("/")
              }}
              accessibilityLabel="Filtrer l'accueil sur cette couleur"
              style={[{ marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 16, height: 32, paddingLeft: 6, paddingRight: 11 }, raised(palette, 0.5)]}
            >
              <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: b.dominantColor }} />
              <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: palette.sub }}>{Math.round(b.colorHue)}°</Text>
            </Pressable>
          ) : null}
        </View>

        {sealed ? (
          <Button label="Dévoiler la page" kind="ghost" onPress={() => void unveil()} style={{ marginTop: 12, height: 40 }} />
        ) : unveiled ? (
          <Button label="Revoiler" kind="ghost" onPress={() => {
            setClear(null)
            setNotes("")
            setSavedNotes("")
          }} style={{ marginTop: 12, height: 40 }} />
        ) : null}
        {b.description && !hidden ? <Muted style={{ marginTop: 12, lineHeight: 20 }} a={0.6}>{b.description}</Muted> : null}

        {b.url ? <Button label="Ouvrir le site" onPress={open} icon={<ExternalLink size={16} color="#fff" strokeWidth={2.4} />} style={{ marginTop: 20 }} /> : null}
        {/* To friends, in the app: unlike the link share above, they get the plume itself. */}
        {b.readOnly ? null : (
          <Button label="Partager à des amis" kind="ghost" onPress={() => setSharing(true)} icon={<Send size={16} color={palette.teal} strokeWidth={2.2} />} style={{ marginTop: 10, height: 46 }} />
        )}

        {b.readOnly || sealed ? null : <SensitiveRow value={!!b.nsfw} url={b.url} onChange={(v) => void setSensitive(v)} style={{ marginTop: 16 }} />}

        {b.owner ? (
          <Pressable onPress={() => router.push(`/user/${b.owner!.username}`)} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16 }}>
            <Avatar src={b.owner.avatar} name={b.owner.displayName || b.owner.username} size={24} />
            <Text style={{ fontSize: 13, color: palette.sub }}>Plume de {b.owner.displayName || `@${b.owner.username}`}</Text>
          </Pressable>
        ) : null}

        {b.keptFrom ? (
          <Pressable onPress={() => router.push(`/user/${b.keptFrom!.username}`)} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16 }}>
            <Avatar src={b.keptFrom.avatar} name={b.keptFrom.displayName || b.keptFrom.username} size={24} />
            <Text style={{ fontSize: 13, color: palette.sub }}>Gardée depuis une plume de {b.keptFrom.displayName || `@${b.keptFrom.username}`}</Text>
          </Pressable>
        ) : null}

        {lists.length && !b.readOnly ? (
          <>
            <Label style={{ marginTop: 20 }}>Listes</Label>
            <ListChips lists={lists} chosen={lists.filter((l) => l.contains).map((l) => l.id)} onToggle={(listId) => void toggleList(listId)} />
          </>
        ) : null}

        {sealed || b.readOnly ? null : (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 20 }}>
              <Label style={{ marginBottom: 8 }}>Notes</Label>
              {savedNotes && !writing ? (
                <Text onPress={() => setWriting(true)} style={{ color: palette.teal, fontWeight: "600", fontSize: 13, marginBottom: 8 }}>
                  Modifier
                </Text>
              ) : null}
            </View>
            {/* Written notes read as on the website (markdown); « Modifier » edits them. */}
            {savedNotes && !writing ? (
              <Pressable onLongPress={() => setWriting(true)} style={[{ borderRadius: 20, padding: 14 }, inset(palette)]}>
                <Markdown source={savedNotes} />
              </Pressable>
            ) : (
              <Field
                value={notes}
                onChangeText={setNotes}
                onBlur={() => {
                  if (notes !== savedNotes) void saveNotes()
                  setWriting(false)
                }}
                autoFocus={writing}
                placeholder="Notes… (markdown : **gras**, *italique*, - liste, # titre)"
                multiline
                style={{ minHeight: 70, textAlignVertical: "top", lineHeight: 20 }}
              />
            )}
            {notes !== savedNotes ? (
              <Text onPress={saveNotes} style={{ color: palette.teal, fontWeight: "600", marginTop: 6, alignSelf: "flex-end" }}>
                Enregistrer
              </Text>
            ) : null}
          </>
        )}

        {similar.length > 0 ? (
          <>
            <Label style={{ marginTop: 20 }}>Visuellement similaire</Label>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {similar.map((s) => (
                <Pressable key={s.id} onPress={() => router.push(`/bookmark/${s.id}`)}>
                  <Thumb src={s.image} blur={isVeiled(s)} style={{ width: 84, height: 84, borderRadius: 10 }} />
                  {s.similarity !== undefined ? (
                    <Text style={{ position: "absolute", right: 4, bottom: 4, fontSize: 9.5, color: "#fff", backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 4, paddingHorizontal: 4, overflow: "hidden" }}>
                      {s.similarity}
                    </Text>
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}
        {/* Page captures are full screenshots, never blurred: only once unveiled. */}
        {sealed ? null : <SnapshotTimeline bookmarkId={b.id} hasUrl={!!b.url} />}
      </View>
    </ScrollView>
    </>
  )
}

/**
 * The bottom of the photo, torn into paper: corail and soleil sheets under
 * a porcelain one, each casting a short shadow upwards (« Bookmark —
 * papercut » board).
 */
function PaperWaves({ paper }: { paper: string }) {
  const sheets = [
    { d: "M0 52 C70 18 120 78 200 52 C270 30 320 40 390 20 V150 H0Z", fill: "#FF6A4D" },
    { d: "M0 82 C60 56 140 104 220 78 C290 56 340 70 390 54 V150 H0Z", fill: "#FFB43C" },
    { d: "M0 112 C80 92 150 128 240 108 C300 96 350 104 390 92 V150 H0Z", fill: paper },
  ]
  return (
    <Svg width="100%" height={150} viewBox="0 0 390 150" preserveAspectRatio="none" style={{ position: "absolute", left: 0, right: 0, bottom: -12 }} pointerEvents="none">
      {sheets.map((s, i) => (
        <G key={i}>
          <G transform="translate(0 -5)" opacity={0.28}>
            <Path d={s.d} fill="#1E1B3A" />
          </G>
          <G transform="translate(0 -2.5)" opacity={0.18}>
            <Path d={s.d} fill="#1E1B3A" />
          </G>
          <Path d={s.d} fill={s.fill} />
        </G>
      ))}
    </Svg>
  )
}
