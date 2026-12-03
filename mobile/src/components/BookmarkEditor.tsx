import { Check, Plus, RefreshCw } from "lucide-react-native"
import { useEffect, useState } from "react"
import { Pressable, View } from "react-native"
import { Text } from "@/components/Text"
import { typeLabel } from "@/lib/labels"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { alpha, inset, raised, tagColor } from "@/lib/theme"
import type { Bookmark, Collection, Tag } from "@/lib/types"
import { Sheet } from "./Sheet"
import { Chip, Field, Label } from "./ui"
import { IconPicker } from "./IconPicker"
import { ItemIcon } from "./ItemIcon"

const TYPES = ["link", "article", "image", "note"] as const

/**
 * Edit everything about a bookmark but its image and notes (notes are edited
 * in place on the page). Same PUT as the web's edit form.
 */
export function BookmarkEditor({
  bookmark,
  visible,
  onClose,
  onSaved,
}: {
  bookmark: Bookmark
  visible: boolean
  onClose: () => void
  onSaved: (b: Bookmark) => void
}) {
  return visible ? <Form key={bookmark.updatedAt ?? bookmark.id} bookmark={bookmark} onClose={onClose} onSaved={onSaved} /> : null
}

function Form({ bookmark, onClose, onSaved }: { bookmark: Bookmark; onClose: () => void; onSaved: (b: Bookmark) => void }) {
  const { palette, nsfwEnabled, namesParams } = usePrefs()
  const [title, setTitle] = useState(bookmark.title)
  const [url, setUrl] = useState(bookmark.url ?? "")
  const [description, setDescription] = useState(bookmark.description ?? "")
  const [type, setType] = useState(bookmark.type)
  const [icon, setIcon] = useState<string | null>(bookmark.icon ?? null)
  // Refreshed from the page by « Recharger depuis le site ».
  const [fetched, setFetched] = useState<{ image?: string | null; favicon?: string | null; analysis?: unknown } | null>(null)
  const [fetching, setFetching] = useState(false)
  const [picking, setPicking] = useState(false)
  const [tagIds, setTagIds] = useState(bookmark.tags.map((t) => t.id))
  const [collectionIds, setCollectionIds] = useState((bookmark.collections ?? []).map((c) => c.id))
  const [tags, setTags] = useState<Tag[]>([])
  const [collections, setCollections] = useState<Collection[]>([])
  const [newTag, setNewTag] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<Tag[]>("/api/tags").then((d) => setTags(Array.isArray(d) ? d : [])).catch(() => {})
    api<Collection[]>(`/api/collections?${namesParams()}`)
      .then((d) => setCollections(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [namesParams])

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  const addTag = async () => {
    const name = newTag.trim().toLowerCase()
    if (!name) return
    const existing = tags.find((t) => t.name === name)
    if (existing) setTagIds((l) => (l.includes(existing.id) ? l : [...l, existing.id]))
    else {
      try {
        const t = await api<Tag>("/api/tags", { method: "POST", json: { name } })
        setTags((l) => [...l, t])
        setTagIds((l) => [...l, t.id])
      } catch {}
    }
    setNewTag("")
  }

  // A hidden NSFW tag or collection stays on the bookmark even though it isn't
  // shown here: editing with NSFW off must never silently strip it.
  const hiddenTagIds = bookmark.tags.filter((t) => !nsfwEnabled && t.nsfw).map((t) => t.id)
  const hiddenCollectionIds = (bookmark.collections ?? []).filter((c) => !collections.some((v) => v.id === c.id)).map((c) => c.id)

  // Re-read the page, as the website's « Fetch »: title, description, image and favicon.
  const refetch = async () => {
    setFetching(true)
    setError(null)
    try {
      const m = await api<{ title?: string; description?: string | null; image?: string | null; favicon?: string | null; type?: string; analysis?: unknown }>("/api/fetch-meta", { method: "POST", json: { url: url.trim() } })
      if (m.title) setTitle(m.title)
      if (m.description !== undefined) setDescription(m.description ?? "")
      setFetched({ image: m.image ?? bookmark.image ?? null, favicon: m.favicon ?? bookmark.favicon ?? null, analysis: m.image ? m.analysis : undefined })
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible de lire la page")
    } finally {
      setFetching(false)
    }
  }

  const save = async () => {
    // A veiled placeholder (« Contenu voilé », no url, the blurred image, no
    // tags) must never be written back over the plume: the page only opens
    // this form once the plume is in clear, this is the last guard.
    if (bookmark.veiled) {
      setError("Dévoile la plume pour la modifier.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      // Only what this form changed: the server updates a field only when its
      // key is sent, so nothing stale from the copy we opened is written back.
      const json: Record<string, unknown> = {
        tagIds: [...new Set([...tagIds, ...hiddenTagIds])],
        collectionIds: collections.length ? [...new Set([...collectionIds, ...hiddenCollectionIds])] : collectionIds,
      }
      if (url.trim() !== (bookmark.url ?? "")) json.url = url.trim() || null
      if (title.trim() !== bookmark.title) json.title = title.trim()
      if (description.trim() !== (bookmark.description ?? "").trim()) json.description = description.trim() || null
      if (type !== bookmark.type) json.type = type
      if (icon !== (bookmark.icon ?? null)) json.icon = icon
      if (fetched?.image !== undefined) json.image = fetched.image
      if (fetched?.favicon !== undefined) json.favicon = fetched.favicon
      if (fetched?.analysis) json.analysis = fetched.analysis
      const saved = await api<Bookmark>(`/api/bookmarks/${bookmark.id}`, { method: "PUT", json })
      onSaved(saved)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de l'enregistrement")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet visible title="Modifier" action={busy ? "…" : "Enregistrer"} actionDisabled={busy || !title.trim()} onAction={save} onClose={onClose}>
      <Label>Titre</Label>
      <Field value={title} onChangeText={setTitle} placeholder="Titre *" style={{ fontWeight: "600" }} />

      <Label style={{ marginTop: 12 }}>Icône</Label>
      <Pressable
        onPress={() => setPicking(true)}
        accessibilityRole="button"
        accessibilityLabel="Choisir l'icône de la plume"
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 20, padding: 8, transform: [{ scale: pressed ? 0.98 : 1 }] }, inset(palette)]}
      >
        <View style={[{ width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" }, raised(palette, 0.45)]}>
          {icon ? <ItemIcon icon={icon} size={22} color={palette.ink} /> : <Text style={{ color: palette.sub, fontSize: 18 }}>+</Text>}
        </View>
        <Text style={{ flex: 1, fontSize: 14, fontWeight: "600", color: icon ? palette.ink : palette.sub }}>{icon ? "Changer l'icône" : "Ajouter une icône"}</Text>
      </Pressable>
      <IconPicker visible={picking} value={icon} onChange={setIcon} onClose={() => setPicking(false)} />

      <Label style={{ marginTop: 12 }}>Adresse</Label>
      <Field value={url} onChangeText={setUrl} placeholder="https://…" autoCapitalize="none" autoCorrect={false} keyboardType="url" />

      {url.trim() ? (
        <Pressable
          onPress={() => void refetch()}
          disabled={fetching}
          accessibilityRole="button"
          style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", marginTop: 8, paddingHorizontal: 14, height: 36, borderRadius: 18, opacity: fetching ? 0.6 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }, raised(palette, 0.45)]}
        >
          <RefreshCw size={14} color={palette.teal} />
          <Text style={{ fontSize: 13, fontWeight: "700", color: palette.teal }}>{fetching ? "Lecture de la page…" : "Recharger depuis le site"}</Text>
        </Pressable>
      ) : null}

      <Label style={{ marginTop: 12 }}>Description</Label>
      <Field value={description} onChangeText={setDescription} placeholder="Description" multiline style={{ minHeight: 60, textAlignVertical: "top" }} />

      <Label style={{ marginTop: 12 }}>Type</Label>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {TYPES.map((t) => (
          <Chip key={t} label={typeLabel(t)} on={type === t} onPress={() => setType(t)} />
        ))}
      </View>

      <Label style={{ marginTop: 12 }}>Collections</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {collections.map((c) => (
          <Chip key={c.id} left={<ItemIcon icon={c.icon} fallback="📁" size={15} color={collectionIds.includes(c.id) ? palette.paper : palette.ink} />} label={c.name} on={collectionIds.includes(c.id)} onPress={() => setCollectionIds((l) => toggle(l, c.id))} />
        ))}
      </View>

      <Label style={{ marginTop: 12 }}>Tags</Label>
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
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={{ flexDirection: "row", alignItems: "center", gap: 3, borderRadius: 999, borderWidth: 1, borderColor: alpha(c, on ? 0.9 : 0.3), backgroundColor: alpha(c, on ? 0.18 : 0.06), paddingHorizontal: 9, paddingVertical: 4 }}
              >
                {on ? <Check size={11} color={c} /> : null}
                <Text style={{ color: c, fontSize: 12, fontWeight: "500" }}>{t.name}</Text>
              </Pressable>
            )
          })}
      </View>
      <Field value={newTag} onChangeText={setNewTag} onSubmitEditing={addTag} placeholder="Nouveau tag…" autoCapitalize="none" returnKeyType="done" left={<Plus size={14} color={alpha(palette.ink, 0.4)} />} />

      {error ? <Text style={{ color: palette.coral, marginTop: 10 }}>{error}</Text> : null}
    </Sheet>
  )
}
