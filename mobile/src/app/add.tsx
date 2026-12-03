import { Image } from "expo-image"
import { whileAway } from "@/lib/away"
import { router, useLocalSearchParams } from "expo-router"
import * as ImagePicker from "expo-image-picker"
import * as Sharing from "expo-sharing"
import { Camera, Check, ImagePlus, Link2, Play, Plus, Sparkles, X } from "lucide-react-native"
import { useCallback, useEffect, useRef, useState } from "react"
import { ActivityIndicator, KeyboardAvoidingView, PixelRatio, Platform, Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { CollectionEditor } from "@/components/Editors"
import { ListChips } from "@/components/ListEditor"
import { Button, Chip, Field, Label, Muted, Thumb } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api, duplicateOf, resolveUrl } from "@/lib/session"
import { alpha, inset, tagColor } from "@/lib/theme"
import type { Collection, List, Tag } from "@/lib/types"
import { enqueueBookmark, isNetworkError } from "@/lib/offline"
import { uploadImage, uploadVideoWithPoster, videoPoster } from "@/lib/upload"
import { limitOf, type Plan } from "@/lib/plan"
import { LimitNotice } from "@/components/LimitNotice"
import { typeLabel } from "@/lib/labels"
import { ItemIcon } from "@/components/ItemIcon"
import { SensitiveRow } from "@/components/SensitiveRow"

const TYPES = ["link", "article", "image", "note"] as const

/** "Regarde ça https://x.y/z !" → "https://x.y/z". Share sheets add prose around links. */
function firstUrl(text: string): string | null {
  return text.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? null
}

/**
 * What another app shared ("Partager → Muninn"), consumed once: a link found
 * in shared text, or a shared photo or video, as a local file.
 */
async function takeShared(): Promise<{ url: string } | { media: LocalMedia } | null> {
  if (Platform.OS === "web") return null
  try {
    const payloads = Sharing.getSharedPayloads()
    if (payloads.length === 0) return null
    const kindOf = (shareType: string | null | undefined, mime: string | null | undefined): LocalMedia["kind"] | null =>
      shareType === "video" || String(mime ?? "").startsWith("video/")
        ? "video"
        : shareType === "image" || String(mime ?? "").startsWith("image/")
          ? "image"
          : null
    if (payloads.some((p) => kindOf(p.shareType, p.mimeType))) {
      // Files arrive as content:// references; resolving copies them into the
      // app's cache and gives that copy's URI.
      const resolved = await Sharing.getResolvedSharedPayloadsAsync()
      Sharing.clearSharedPayloads()
      for (const r of resolved) {
        if (!("contentUri" in r) || !r.contentUri) continue
        const kind = kindOf(r.contentType, r.contentMimeType ?? r.mimeType)
        if (kind) return { media: { uri: r.contentUri, kind } }
      }
      return null
    }
    Sharing.clearSharedPayloads()
    for (const p of payloads) {
      const url = firstUrl(String(p.value ?? ""))
      if (url) return { url }
    }
  } catch {}
  return null
}

/** A file from the phone, chosen in the gallery or shared from another app. */
interface LocalMedia {
  uri: string
  kind: "image" | "video"
  /** Videos: length in ms when known, and the still made from it (null if none could be). */
  durationMs?: number
  poster?: string | null
}

const today = () => new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })

interface MetaResponse {
  title?: string
  description?: string | null
  image?: string | null
  favicon?: string | null
  type?: string
  analysis?: unknown
  /**
   * Every image found on the page, best first, as remote URLs — except the
   * first, which is the page's own pick and already stored (= `image`).
   */
  candidates?: string[]
  /** The link was a video file, copied by the server: its /media/… path (no poster yet). */
  video?: string | null
  /** What the server could not keep, and why. */
  notice?: string | null
  /**
   * Video files found on the page, with their poster when it names one.
   * Remote addresses: the one kept is copied by /api/fetch-meta/video.
   */
  videos?: PageVideo[]
}

/** A video file found on a page. */
interface PageVideo {
  url: string
  poster: string | null
}

/**
 * Keep a video found on the page: the server copies the file (the copy a
 * direct video link gets, 2 GB at most), and the poster is the page's own,
 * else a frame cut here from that copy. Not copied (too large, too slow),
 * the plume stays a link with its poster, and `notice` says why.
 */
async function keepPageVideo(v: PageVideo, referer: string | null): Promise<{ video: string | null; image: string | null; analysis: unknown; notice: string | null }> {
  const copied = await api<{ video: string | null; notice: string | null }>("/api/fetch-meta/video", {
    method: "POST",
    json: { url: v.url, referer: referer ?? undefined },
  })
  let poster: { image: string; analysis: unknown } | null = null
  if (v.poster) {
    poster = await api<{ image: string; analysis: unknown }>("/api/fetch-meta/image", {
      method: "POST",
      json: { url: v.poster, referer: referer ?? undefined },
    }).catch(() => null)
  }
  if (!poster && copied.video) {
    const still = await videoPoster(resolveUrl(copied.video) ?? copied.video).catch(() => null)
    poster = still ? await uploadImage(still).catch(() => null) : null
  }
  return { video: copied.video ?? null, image: poster?.image ?? null, analysis: poster?.analysis ?? null, notice: copied.notice ?? null }
}

/**
 * The web AddBookmarkModal, as a sheet. /api/fetch-meta reads the page and
 * stores its main image; /api/fetch-meta/image stores each other image the
 * person keeps; /api/bookmarks saves one bookmark per kept image.
 */
export default function Add() {
  const params = useLocalSearchParams<{ url?: string }>()
  const { filters, palette, nsfwEnabled, nsfwParams, namesParams } = usePrefs()
  const insets = useSafeAreaInsets()
  const [url, setUrl] = useState(params.url ?? "")
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [notes, setNotes] = useState("")
  const [type, setType] = useState<string>("link")
  const [meta, setMeta] = useState<MetaResponse | null>(null)
  const [fetching, setFetching] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The plume already holding this link (the server refused a duplicate). */
  const [duplicate, setDuplicate] = useState<string | null>(null)
  /** The free plan is full: the server's words. Nothing more can be added. */
  const [limit, setLimit] = useState<string | null>(null)
  const [tags, setTags] = useState<Tag[]>([])
  const [collections, setCollections] = useState<Collection[]>([])
  const [tagIds, setTagIds] = useState<string[]>([])
  // Adding from inside a folder (the home grid filtered on it) files there by default.
  const [collectionIds, setCollectionIds] = useState<string[]>(() => (filters.collection ? [filters.collection] : []))
  /** « Sensible »: marked sensitive on its own (the server's lib/nsfw.ts). */
  const [sensitive, setSensitive] = useState(false)
  const [newTag, setNewTag] = useState("")
  /** Existing tags the server suggests for this page, title and image. */
  const [suggested, setSuggested] = useState<(Tag & { reasons: string[] })[]>([])
  /** Kept images, in the order they were picked. One bookmark each. */
  const [chosen, setChosen] = useState<string[]>([])
  /** Candidates that failed to load: hidden rather than left as broken tiles. */
  const [broken, setBroken] = useState<string[]>([])
  const [progress, setProgress] = useState<string | null>(null)
  /** undefined = closed, null = creating a collection from this sheet. */
  const [newCollection, setNewCollection] = useState<Collection | null | undefined>(undefined)
  /** Checklists (À acheter, À cuisiner…) and which ones the new bookmark goes into. */
  const [lists, setLists] = useState<List[]>([])
  const [listIds, setListIds] = useState<string[]>([])
  const fetched = useRef("")
  /**
   * A photo or a video from the phone (shared or picked), uploaded on save.
   * Replaces the link flow. A video carries its poster, made when it is
   * chosen: it is the preview here, then the plume's image.
   */
  const [local, setLocal] = useState<LocalMedia | null>(null)
  /** Fraction of the video sent, while sending. */
  const [sent, setSent] = useState<number | null>(null)

  // Said before anything is typed. A server without /api/billing (older, or
  // self-hosted before this version) simply never limits.
  useEffect(() => {
    api<Plan>("/api/billing")
      .then((p) => {
        if (p.required && p.remaining !== null && p.remaining <= 0)
          setLimit(`Tu as atteint les ${p.limit} plumes de la formule gratuite : tes plumes restent consultables, mais tu ne peux plus en ajouter.`)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    api<List[]>("/api/lists").then((d) => setLists(Array.isArray(d) ? d.filter((l) => l.role !== "read") : [])).catch(() => {})
  }, [])

  /** Put the bookmarks just saved into the chosen lists. A failure here doesn't undo the save. */
  const addToLists = (bookmarkIds: string[]) =>
    Promise.all(
      listIds.map((id) => api(`/api/lists/${id}/items`, { method: "POST", json: { bookmarkIds } }).catch(() => {}))
    )

  useEffect(() => {
    api<Tag[]>("/api/tags").then((d) => setTags(Array.isArray(d) ? d : [])).catch(() => {})
    api<Collection[]>(`/api/collections?${namesParams()}`)
      .then((d) => setCollections(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [namesParams])

  // Suggestions follow what is known so far: the page, the title as typed,
  // the image's fingerprint. Debounced so typing a title isn't a request per key.
  const phash = (meta?.analysis as { phash?: string | null } | null | undefined)?.phash ?? ""
  useEffect(() => {
    const t = setTimeout(() => {
      if (!url.trim() && !title.trim() && !phash) return setSuggested([])
      const p = nsfwParams()
      if (/^https?:\/\//i.test(url.trim())) p.set("url", url.trim())
      if (title.trim()) p.set("title", title.trim())
      if (phash) p.set("phash", phash)
      p.set("exclude", tagIds.join(","))
      api<(Tag & { reasons: string[] })[]>(`/api/tags/suggest?${p}`)
        .then((d) => setSuggested(Array.isArray(d) ? d : []))
        .catch(() => setSuggested([]))
    }, 400)
    return () => clearTimeout(t)
  }, [url, title, phash, tagIds, nsfwParams])

  const fetchMeta = useCallback(async (target: string) => {
    const clean = target.trim()
    if (!/^https?:\/\//i.test(clean) || clean === fetched.current) return
    fetched.current = clean
    setFetching(true)
    setError(null)
    try {
      const m = await api<MetaResponse>("/api/fetch-meta", { method: "POST", json: { url: clean } })
      if (m.video && !m.image) {
        // A video link: the server copied the clip but can't decode it. The
        // poster is made here from that copy, and stored like a page image.
        const still = await videoPoster(resolveUrl(m.video) ?? m.video).catch(() => null)
        const poster = still ? await uploadImage(still).catch(() => null) : null
        if (poster) Object.assign(m, { image: poster.image, analysis: poster.analysis })
      }
      setMeta(m)
      setBroken([])
      setChosen(m.image ? [m.image] : (m.candidates ?? []).slice(0, 1))
      setTitle((t) => t || m.title || "")
      setDescription(m.description ?? "")
      if (m.type) setType(m.type)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible de lire la page")
    } finally {
      setFetching(false)
    }
  }, [])

  const adoptLocal = useCallback((media: LocalMedia) => {
    setLocal(media)
    setMeta(null)
    setChosen([])
    setUrl("")
    fetched.current = ""
    setType(media.kind)
    setTitle((t) => t || `${media.kind === "video" ? "Vidéo" : "Image"} du ${today()}`)
    if (media.kind === "video" && media.poster === undefined) {
      // The still for the preview, made once; the same one is sent on save.
      void videoPoster(media.uri, media.durationMs).then((poster) =>
        setLocal((cur) => (cur?.uri === media.uri ? { ...cur, poster } : cur))
      )
    }
  }, [])

  // Arriving from the share sheet: pick up the link and read the page, or take
  // the shared image, at once.
  useEffect(() => {
    let alive = true
    void takeShared().then((shared) => {
      if (!alive) return
      if (shared && "media" in shared) return adoptLocal(shared.media)
      const link = shared?.url ?? (params.url ? firstUrl(params.url) : null)
      if (!link) return
      setUrl(link)
      void fetchMeta(link)
    })
    return () => {
      alive = false
    }
  }, [fetchMeta, params.url, adoptLocal])

  const pickMedia = async () => {
    const r = await whileAway(() => ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 1 }))
    const asset = r.canceled ? null : r.assets[0]
    if (!asset?.uri) return
    const isVideo = asset.type === "video" || String(asset.mimeType ?? "").startsWith("video/")
    adoptLocal(isVideo ? { uri: asset.uri, kind: "video", durationMs: asset.duration ?? 0 } : { uri: asset.uri, kind: "image" })
  }

  const addTag = async () => {
    const name = newTag.trim().toLowerCase()
    if (!name) return
    const existing = tags.find((t) => t.name === name)
    if (existing) {
      setTagIds((ids) => (ids.includes(existing.id) ? ids : [...ids, existing.id]))
    } else {
      try {
        const t = await api<Tag>("/api/tags", { method: "POST", json: { name } })
        setTags((prev) => [...prev, t])
        setTagIds((ids) => [...ids, t.id])
      } catch {}
    }
    setNewTag("")
  }

  const save = async () => {
    if (!title.trim()) {
      setError("Il faut un titre")
      return
    }
    setSaving(true)
    setError(null)
    setDuplicate(null)
    const pageUrl = url.trim() || null
    const images: (string | null)[] = chosen.length > 0 ? chosen : [null]
    let firstId: string | null = null
    const createdIds: string[] = []
    let failed = 0
    const notices: string[] = []
    try {
      if (local) {
        // A photo or video from the phone: upload it, then save it like a fetched one.
        setProgress("Envoi…")
        if (local.kind === "video") setSent(0)
        const stored =
          local.kind === "video"
            ? await uploadVideoWithPoster(local.uri, {
                durationMs: local.durationMs,
                poster: local.poster,
                onProgress: (f) => {
                  setSent(f)
                  setProgress(`${Math.round(f * 100)} %`)
                },
              })
            : { ...(await uploadImage(local.uri)), video: null }
        setProgress(null)
        const created: { id?: string } = await api("/api/bookmarks", {
          method: "POST",
          json: {
            url: null,
            title: title.trim(),
            description: description || null,
            notes: notes || null,
            image: stored.image,
            video: stored.video,
            type,
            tagIds,
            collectionIds,
            nsfw: sensitive,
            analysis: stored.analysis,
          },
        })
        if (created?.id) await addToLists([created.id])
        router.back()
        return
      }
      for (const [i, candidate] of images.entries()) {
        if (images.length > 1) setProgress(`${i + 1} / ${images.length}`)
        const pageVideo = candidate ? meta?.videos?.find((v) => v.url === candidate) : undefined
        if (pageVideo) {
          // A video of the page: copied by the server, then saved as a video plume.
          if (images.length === 1) setProgress("Copie de la vidéo…")
          let kept: Awaited<ReturnType<typeof keepPageVideo>>
          try {
            kept = await keepPageVideo(pageVideo, pageUrl)
          } catch (e) {
            if (isNetworkError(e)) throw e
            failed++
            continue
          }
          if (kept.notice && !notices.includes(kept.notice)) notices.push(kept.notice)
          const created: { id?: string } = await api("/api/bookmarks", {
            method: "POST",
            json: {
              url: pageUrl,
              title: title.trim(),
              description: description || null,
              notes: notes || null,
              image: kept.image,
              favicon: meta?.favicon ?? null,
              video: kept.video,
              type: kept.video ? "video" : type === "video" ? "link" : type,
              tagIds,
              collectionIds,
              nsfw: sensitive,
              analysis: kept.analysis,
              sourceBookmarkId: firstId,
            },
          })
          if (!firstId) firstId = created?.id ?? null
          if (created?.id) createdIds.push(created.id)
          continue
        }
        let image = candidate
        let analysis: unknown = candidate && candidate === meta?.image ? meta?.analysis ?? null : null
        // Anything but the page's own pick is still a remote URL: store it now,
        // only because it was kept.
        if (candidate && candidate !== meta?.image && !candidate.startsWith("/uploads/")) {
          try {
            const stored = await api<{ image: string; analysis: unknown }>("/api/fetch-meta/image", {
              method: "POST",
              json: { url: candidate, referer: pageUrl ?? undefined },
            })
            image = stored.image
            analysis = stored.analysis
          } catch {
            failed++
            continue
          }
        }
        const created: { id?: string } = await api("/api/bookmarks", {
          method: "POST",
          json: {
            url: pageUrl,
            title: title.trim(),
            description: description || null,
            notes: notes || null,
            image,
            favicon: meta?.favicon ?? null,
            // A video link's copy goes with the first plume only.
            video: firstId ? null : meta?.video ?? null,
            type,
            tagIds,
            collectionIds,
            nsfw: sensitive,
            analysis,
            // Several images from one page read as one capture in the graph.
            sourceBookmarkId: firstId,
          },
        })
        if (!firstId) firstId = created?.id ?? null
        if (created?.id) createdIds.push(created.id)
      }
      if (!firstId) throw new Error("Aucun média n'a pu être enregistré")
      await addToLists(createdIds)
      if (failed > 0 || notices.length > 0) {
        // Saved what could be saved; say what couldn't before leaving.
        const lost = failed > 0 ? `${failed} média${failed > 1 ? "s" : ""} inaccessible${failed > 1 ? "s" : ""}, ignoré${failed > 1 ? "s" : ""}.` : ""
        setError([lost, ...notices].filter(Boolean).join("\n"))
        setTimeout(() => router.back(), notices.length > 0 ? 3500 : 1600)
      } else {
        router.back()
      }
    } catch (e) {
      // The same link is already in the account: nothing was created. Point at it.
      const existing = !firstId ? duplicateOf(e) : null
      if (existing) {
        setDuplicate(existing)
        return
      }
      // Past the free plan's limit: say so with the way to the website, no retry, no queue.
      const limited = limitOf(e)
      if (limited) {
        setLimit(limited)
        return
      }
      if (isNetworkError(e) && !local && !firstId) {
        // No network: keep it, it will be sent (and its page read) when the
        // connection is back. The home screen shows it as waiting.
        const stored = chosen[0] && chosen[0] === meta?.image ? chosen[0] : null
        await enqueueBookmark({
          url: pageUrl,
          title: title.trim(),
          description: description || null,
          notes: notes || null,
          image: stored,
          favicon: stored ? meta?.favicon ?? null : null,
          analysis: stored ? meta?.analysis ?? null : null,
          type,
          tagIds,
          collectionIds,
          nsfw: sensitive,
        })
        router.back()
        return
      }
      setError(
        isNetworkError(e)
          ? local
            ? `Pas de réseau : ${local.kind === "video" ? "la vidéo" : "l'image"} ne peut pas être envoyée maintenant. Réessaie une fois connecté.`
            : "Pas de réseau."
          : e instanceof Error
            ? e.message
            : "Échec de l'enregistrement"
      )
    } finally {
      setSaving(false)
      setProgress(null)
      setSent(null)
    }
  }

  /** The first medium kept, when it is one of the page's videos. */
  const chosenVideo = chosen[0] ? meta?.videos?.find((v) => v.url === chosen[0]) : undefined

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: palette.paper }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: insets.top + 10, paddingHorizontal: 18, paddingBottom: 12 }}>
        <Text onPress={() => router.back()} style={{ fontSize: 15, color: alpha(palette.ink, 0.5) }}>
          Annuler
        </Text>
        <Text style={{ fontWeight: "650" as never, fontSize: 16, color: palette.ink }}>Nouvelle plume</Text>
        <Text onPress={saving || limit ? undefined : save} style={{ fontSize: 15, fontWeight: "600", color: saving || limit ? alpha(palette.teal, 0.4) : palette.teal }}>
          {saving ? (progress ?? "…") : "Enregistrer"}
        </Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 40, gap: 4 }} keyboardShouldPersistTaps="handled">
        <Field
          value={url}
          onChangeText={(v) => {
            setUrl(v)
            setDuplicate(null)
          }}
          onBlur={() => void fetchMeta(url)}
          onSubmitEditing={() => void fetchMeta(url)}
          placeholder="https://…"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          left={<Link2 size={15} color={alpha(palette.ink, 0.5)} />}
          containerStyle={{ marginBottom: 8 }}
        />
        {limit ? <LimitNotice message={limit} /> : null}
        {duplicate ? (
          <View accessibilityRole="alert" style={[{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 10 }, inset(palette)]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: "700", fontSize: 14, color: palette.ink }}>Déjà dans ta collection</Text>
              <Muted style={{ fontSize: 12 }}>Ce lien y est déjà : rien n&apos;a été ajouté.</Muted>
            </View>
            <Button label="Voir la plume" kind="ghost" onPress={() => router.replace(`/bookmark/${duplicate}`)} />
          </View>
        ) : null}
        {!local ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 18, marginBottom: 10 }}>
            <Pressable onPress={pickMedia} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 }}>
              <ImagePlus size={15} color={palette.teal} />
              <Text style={{ color: palette.teal, fontWeight: "600", fontSize: 13 }}>Ou choisir une photo / vidéo</Text>
            </Pressable>
            {/* A whole photo session, filed straight into the folder chosen below. */}
            <Pressable
              onPress={() => router.replace({ pathname: "/capture", params: collectionIds[0] ? { collection: collectionIds[0] } : {} })}
              accessibilityRole="button"
              style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 }}
            >
              <Camera size={15} color={palette.teal} />
              <Text style={{ color: palette.teal, fontWeight: "600", fontSize: 13 }}>Prendre des photos / vidéos</Text>
            </Pressable>
          </View>
        ) : null}
        {fetching ? (
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center", marginBottom: 12 }}>
            <ActivityIndicator size="small" color={palette.teal} />
            <Muted style={{ fontSize: 13 }}>Lecture de la page…</Muted>
          </View>
        ) : null}

        {meta?.notice ? <Muted style={{ fontSize: 12, marginBottom: 10 }}>{meta.notice}</Muted> : null}

        <View style={{ flexDirection: "row", gap: 12 }}>
          {local ? (
            <View>
              {local.kind === "video" ? (
                <View style={{ width: 96, height: 96, borderRadius: 12, overflow: "hidden", backgroundColor: palette.muted, alignItems: "center", justifyContent: "center" }}>
                  {local.poster ? <Thumb src={local.poster} style={{ position: "absolute", top: 0, left: 0, width: 96, height: 96 }} /> : null}
                  {local.poster === undefined ? (
                    <ActivityIndicator size="small" color={palette.teal} />
                  ) : (
                    <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" }}>
                      <Play size={14} color="#fff" fill="#fff" />
                    </View>
                  )}
                </View>
              ) : (
                <Thumb src={local.uri} style={{ width: 96, height: 96, borderRadius: 12 }} />
              )}
              <Pressable
                onPress={() => {
                  setLocal(null)
                  setType("link")
                }}
                disabled={saving}
                accessibilityLabel={local.kind === "video" ? "Retirer la vidéo" : "Retirer l'image"}
                hitSlop={8}
                style={{ position: "absolute", top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" }}
              >
                <X size={13} color="#fff" />
              </Pressable>
            </View>
          ) : meta?.video ? (
            <View style={{ width: 96, height: 96, borderRadius: 12, overflow: "hidden", backgroundColor: palette.muted, alignItems: "center", justifyContent: "center" }}>
              {chosen[0] ? <Thumb src={chosen[0]} style={{ position: "absolute", top: 0, left: 0, width: 96, height: 96 }} /> : null}
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" }}>
                <Play size={14} color="#fff" fill="#fff" />
              </View>
            </View>
          ) : chosenVideo ? (
            // A video of the page kept first: its poster (or a dark tile), with the play badge.
            <View style={{ width: 96, height: 96, borderRadius: 12, overflow: "hidden", backgroundColor: alpha(palette.ink, 0.8), alignItems: "center", justifyContent: "center" }}>
              {chosenVideo.poster ? <Thumb src={chosenVideo.poster} style={{ position: "absolute", top: 0, left: 0, width: 96, height: 96 }} /> : null}
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" }}>
                <Play size={14} color="#fff" fill="#fff" />
              </View>
            </View>
          ) : chosen[0] ? (
            <Thumb src={chosen[0]} style={{ width: 96, height: 96, borderRadius: 12 }} />
          ) : null}
          <View style={{ flex: 1, gap: 6 }}>
            <Field value={title} onChangeText={setTitle} placeholder="Titre *" style={{ fontWeight: "600" }} />
            {sent !== null ? (
              <View accessibilityRole="progressbar" accessibilityLabel="Envoi de la vidéo" accessibilityValue={{ min: 0, max: 100, now: Math.round(sent * 100) }}>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: alpha(palette.ink, 0.1), overflow: "hidden" }}>
                  <View style={{ height: 6, borderRadius: 3, width: `${Math.round(sent * 100)}%`, backgroundColor: palette.teal }} />
                </View>
                <Muted style={{ fontSize: 11, marginTop: 3 }}>Envoi de la vidéo… {Math.round(sent * 100)} %</Muted>
              </View>
            ) : null}
            {description ? <Muted numberOfLines={3} style={{ fontSize: 12, lineHeight: 17 }}>{description}</Muted> : null}
          </View>
        </View>

        <PageImagePicker
          videos={(meta?.videos ?? []).filter((v) => !(meta?.candidates ?? []).includes(v.url))}
          candidates={(meta?.candidates ?? []).filter((c) => !broken.includes(c))}
          chosen={chosen}
          onToggle={(src) => setChosen((l) => toggle(l, src))}
          onSet={setChosen}
          onBroken={(src) => {
            setBroken((b) => [...b, src])
            setChosen((l) => l.filter((c) => c !== src))
          }}
        />

        <Label style={{ marginTop: 16 }}>Type</Label>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {(type === "video" ? [...TYPES, "video"] : TYPES).map((t) => (
            <Chip key={t} label={typeLabel(t)} on={type === t} onPress={() => setType(t)} />
          ))}
        </View>

        {lists.length ? (
          <>
            <Label style={{ marginTop: 16 }}>Listes</Label>
            <ListChips lists={lists} chosen={listIds} onToggle={(id) => setListIds((l) => toggle(l, id))} />
          </>
        ) : null}

        {/* « Sensible », and the suggestion for a known adult site (decided here, lib/nsfwSites.ts). */}
        <SensitiveRow value={sensitive} onChange={setSensitive} url={url} style={{ marginTop: 16 }} />

        <Label style={{ marginTop: 16 }}>Collection</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {collections.map((c) => (
            <Chip key={c.id} left={<ItemIcon icon={c.icon} fallback="📁" size={15} color={collectionIds.includes(c.id) ? palette.paper : palette.sub} />} label={c.name} on={collectionIds.includes(c.id)} onPress={() => setCollectionIds((l) => toggle(l, c.id))} />
          ))}
          <Chip label="+ Nouvelle" tone="teal" onPress={() => setNewCollection(null)} />
        </View>
        <CollectionEditor
          editing={newCollection}
          onClose={() => setNewCollection(undefined)}
          onSaved={(c) => {
            // Created from here: show it and put the bookmark in it.
            setCollections((l) => [...l, c])
            setCollectionIds((l) => [...l, c.id])
          }}
        />

        <Label style={{ marginTop: 16 }}>Tags</Label>
        {suggested.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 10 }}>
            <Sparkles size={13} color={palette.teal} />
            <Text style={{ fontSize: 12, color: alpha(palette.ink, 0.5) }}>Suggérés :</Text>
            {suggested.map((t) => {
              const c = tagColor(palette, t.color)
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setTagIds((l) => (l.includes(t.id) ? l : [...l, t.id]))}
                  accessibilityRole="button"
                  accessibilityLabel={`Ajouter le tag ${t.name}`}
                  style={{ flexDirection: "row", alignItems: "center", gap: 3, borderRadius: 999, borderWidth: 1, borderStyle: "dashed", borderColor: alpha(c, 0.6), paddingHorizontal: 9, paddingVertical: 4 }}
                >
                  <Plus size={11} color={c} />
                  <Text style={{ color: c, fontSize: 12, fontWeight: "600" }}>{t.name}</Text>
                </Pressable>
              )
            })}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {tags
            .filter((t) => nsfwEnabled || !t.nsfw)
            .map((t) => {
              const on = tagIds.includes(t.id)
              const c = tagColor(palette, t.color)
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setTagIds((l) => toggle(l, t.id))}
                  style={{ flexDirection: "row", alignItems: "center", gap: 3, borderRadius: 999, borderWidth: 1, borderColor: alpha(c, on ? 0.9 : 0.3), backgroundColor: alpha(c, on ? 0.18 : 0.06), paddingHorizontal: 9, paddingVertical: 4 }}
                >
                  {on ? <Check size={11} color={c} /> : null}
                  <Text style={{ color: c, fontSize: 12, fontWeight: "500" }}>{t.name}</Text>
                </Pressable>
              )
            })}
        </View>
        <Field
          value={newTag}
          onChangeText={setNewTag}
          onSubmitEditing={addTag}
          placeholder="Nouveau tag…"
          autoCapitalize="none"
          returnKeyType="done"
          left={<Plus size={14} color={alpha(palette.ink, 0.4)} />}
        />

        <Label style={{ marginTop: 16 }}>Notes</Label>
        <Field value={notes} onChangeText={setNotes} placeholder="Notes…" multiline style={{ minHeight: 70, textAlignVertical: "top" }} />

        {error ? <Text style={{ color: palette.coral, marginTop: 10 }}>{error}</Text> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

/**
 * Every medium found on the page: its videos (poster, or a dark tile, with a
 * play badge), then its images. Tap to keep or drop; the badge is the order,
 * and the first kept one is the main bookmark. Thumbnails load straight from
 * the page: nothing is stored until save, and then only what was kept.
 */
function PageImagePicker({
  videos,
  candidates,
  chosen,
  onToggle,
  onSet,
  onBroken,
}: {
  videos: PageVideo[]
  candidates: string[]
  chosen: string[]
  onToggle: (src: string) => void
  onSet: (list: string[]) => void
  onBroken: (src: string) => void
}) {
  const { palette } = usePrefs()
  const { width: windowWidth } = useWindowDimensions()
  // The row's own width, measured, rather than the window's minus the
  // gutters: the two differ as soon as anything around the sheet takes room
  // (a scrollbar gutter, split screen, a tablet's modal), and four tiles
  // sized from the window then overflow and lose the edge of the fourth.
  const [rowWidth, setRowWidth] = useState(0)
  const all = [...videos.map((v) => v.url), ...candidates]
  if (all.length === 0) return null
  const available = rowWidth || windowWidth - 36
  // Four across, 6px apart, rounded down to a whole device pixel so the
  // four always fit on one line.
  const tile = Math.floor(((available - 3 * 6) / 4) * PixelRatio.get()) / PixelRatio.get()
  const kept = chosen.filter((c) => all.includes(c)).length
  const badge = (rank: number) => (
    <View style={{ position: "absolute", top: 3, right: 3, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: palette.teal, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontSize: 10, fontWeight: "700" }}>{rank}</Text>
    </View>
  )

  return (
    <View style={{ marginTop: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
        <Label style={{ marginBottom: 0, flex: 1 }}>
          {videos.length ? "Médias" : "Images"} de la page · {kept} / {all.length} retenu{videos.length ? "" : "e"}{kept > 1 ? "s" : ""}
        </Label>
        {all.length > 1 ? (
          <View style={{ flexDirection: "row", gap: 14 }}>
            <Text onPress={() => onSet(all)} style={{ fontSize: 12, color: palette.teal, fontWeight: "600" }}>
              Tout
            </Text>
            <Text onPress={() => onSet([])} style={{ fontSize: 12, color: alpha(palette.ink, 0.5), fontWeight: "600" }}>
              Aucune
            </Text>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
        {videos.map((v) => {
          const rank = chosen.indexOf(v.url) + 1
          const on = rank > 0
          return (
            <Pressable
              key={v.url}
              onPress={() => onToggle(v.url)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={on ? `Vidéo retenue, numéro ${rank}` : "Vidéo"}
              style={{ width: tile, height: tile, borderRadius: 8, overflow: "hidden", borderWidth: 2, borderColor: on ? palette.teal : "transparent", opacity: on ? 1 : 0.55, backgroundColor: alpha(palette.ink, 0.8), alignItems: "center", justifyContent: "center" }}
            >
              {v.poster ? (
                <Image source={v.poster} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" recyclingKey={v.poster} />
              ) : null}
              {/* The badge of a video plume's card. */}
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" }}>
                <Play size={14} color="#fff" fill="#fff" style={{ marginLeft: 2 }} />
              </View>
              {on ? badge(rank) : null}
            </Pressable>
          )
        })}
        {candidates.map((src) => {
          const rank = chosen.indexOf(src) + 1
          const on = rank > 0
          return (
            <Pressable
              key={src}
              onPress={() => onToggle(src)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={on ? `Image retenue, numéro ${rank}` : "Image non retenue"}
              style={{ width: tile, height: tile, borderRadius: 8, overflow: "hidden", borderWidth: 2, borderColor: on ? palette.teal : "transparent", opacity: on ? 1 : 0.55 }}
            >
              <Image
                source={resolveUrl(src)}
                style={{ flex: 1, backgroundColor: palette.muted }}
                contentFit="cover"
                recyclingKey={src}
                onError={() => onBroken(src)}
              />
              {on ? badge(rank) : null}
            </Pressable>
          )
        })}
      </View>
      {kept > 1 ? (
        <Muted style={{ fontSize: 11.5, marginTop: 6 }}>
          {kept} {videos.length ? "médias" : "images"} = {kept} bookmarks, avec les mêmes tags, collections et notes.
        </Muted>
      ) : null}
    </View>
  )
}
