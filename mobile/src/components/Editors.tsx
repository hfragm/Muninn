import { Check } from "lucide-react-native"
import { useState } from "react"
import { Platform, Pressable, View } from "react-native"
import { Text } from "@/components/Text"
import { confirmDestructive } from "@/lib/confirm"
import { usePrefs } from "@/lib/prefs"
import { api, goneIsDone } from "@/lib/session"
import { inset, raised, tagColor } from "@/lib/theme"
import type { Collection, Tag } from "@/lib/types"
import { pinGallery } from "@/widget/gallery-widget-data"
import { IconPicker } from "./IconPicker"
import { ItemIcon } from "./ItemIcon"
import { Sheet } from "./Sheet"
import { Field, Label, List, Muted, Row, Segmented, Toggle } from "./ui"

/** Same four as TAG_COLORS on the web: the hues of the logo. */
const TAG_COLORS = ["green", "coral", "teal", "orange"] as const

/**
 * `editing` undefined = closed, null = creating, an item = editing it.
 * Same routes as the web's Collections page, so both see the change.
 */
export function CollectionEditor({
  editing,
  onClose,
  onSaved,
  onDeleted,
}: {
  editing: Collection | null | undefined
  onClose: () => void
  onSaved: (c: Collection) => void
  onDeleted?: (id: string) => void
}) {
  return editing === undefined ? null : (
    <CollectionForm key={editing?.id ?? "new"} editing={editing} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} />
  )
}

function CollectionForm({
  editing,
  onClose,
  onSaved,
  onDeleted,
}: {
  editing: Collection | null
  onClose: () => void
  onSaved: (c: Collection) => void
  onDeleted?: (id: string) => void
}) {
  const { palette } = usePrefs()
  const [name, setName] = useState(editing?.name ?? "")
  const [icon, setIcon] = useState(editing?.icon ?? "📁")
  const [picking, setPicking] = useState(false)
  const [nsfw, setNsfw] = useState(!!editing?.nsfw)
  const [visibility, setVisibility] = useState<NonNullable<Collection["visibility"]>>(editing?.visibility ?? "private")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      let saved: Collection
      if (editing) {
        // Only a name the person changed: in « Voilé » a sensitive collection
        // arrives named « Collection voilée », which must never be saved over it.
        const renamed = name.trim() !== editing.name ? name.trim() : undefined
        saved = await api<Collection>(`/api/collections/${editing.id}`, { method: "PUT", json: { name: renamed, icon, nsfw, visibility } })
      } else {
        saved = await api<Collection>("/api/collections", { method: "POST", json: { name: name.trim(), icon } })
        // The create route takes neither the nsfw flag nor the visibility: set them right after.
        if (nsfw || visibility !== "private") saved = await api<Collection>(`/api/collections/${saved.id}`, { method: "PUT", json: { nsfw, visibility } })
      }
      onSaved(saved)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de l'enregistrement")
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!editing) return
    const n = editing.bookmarkCount ?? 0
    const ok = await confirmDestructive(
      `Supprimer « ${editing.name} » ?`,
      n > 1
        ? `Les ${n} plumes qu'elle contient sont gardées, elles sortent seulement de la collection. Sur le site aussi.`
        : n === 1
          ? "La plume qu'elle contient est gardée, elle sort seulement de la collection. Sur le site aussi."
          : "La collection est vide. Elle disparaît aussi du site."
    )
    if (!ok) return
    try {
      await api(`/api/collections/${editing.id}`, { method: "DELETE" }).catch(goneIsDone)
      onDeleted?.(editing.id)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de la suppression")
    }
  }

  return (
    <Sheet
      visible
      title={editing ? "Collection" : "Nouvelle collection"}
      action={busy ? "…" : editing ? "Enregistrer" : "Créer"}
      actionDisabled={busy || !name.trim()}
      onAction={save}
      onClose={onClose}
    >
      <Label>Nom</Label>
      <Field value={name} onChangeText={setName} placeholder="Voyages, Atelier…" autoFocus={!editing} returnKeyType="done" onSubmitEditing={() => name.trim() && save()} />

      <Label style={{ marginTop: 14 }}>Icône</Label>
      <Pressable
        onPress={() => setPicking(true)}
        accessibilityRole="button"
        accessibilityLabel="Choisir l'icône"
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 20, padding: 10, transform: [{ scale: pressed ? 0.98 : 1 }] }, inset(palette)]}
      >
        <View style={[{ width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" }, raised(palette, 0.5)]}>
          <ItemIcon icon={icon} fallback="📁" size={26} color={palette.ink} />
        </View>
        {/* Title over its hint: side by side, « Changer l'icône » broke on two lines. */}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: "600", color: palette.ink }}>Changer l&apos;icône</Text>
          <Text numberOfLines={1} style={{ fontSize: 12, color: palette.sub, marginTop: 2 }}>Emojis, OpenMoji, Lucide, Iconoir</Text>
        </View>
      </Pressable>
      <IconPicker visible={picking} value={icon} onChange={(i) => setIcon(i ?? "📁")} onClose={() => setPicking(false)} />

      <List style={{ marginTop: 14 }}>
        <Row first label="Contenu NSFW" right={<Toggle value={nsfw} onChange={setNsfw} />} />
      </List>
      <Muted style={{ fontSize: 12, marginTop: 4 }}>
        Tout ce qu&apos;elle contient est masqué quand le NSFW est désactivé, ici et sur le site.
      </Muted>

      <Label style={{ marginTop: 14 }}>Qui la voit</Label>
      <Segmented
        height={44}
        accessibilityLabel="Visibilité de la collection"
        value={visibility}
        onChange={setVisibility}
        options={[
          { key: "private", label: "Privé" },
          { key: "friends", label: "Amis" },
          { key: "public", label: "Public" },
        ]}
      />
      <Muted style={{ fontSize: 12, marginTop: 4 }}>
        {visibility === "private"
          ? "Privée : toi seul la vois."
          : visibility === "friends"
            ? "Tes amis pourront la voir. Le contenu sensible y reste voilé."
            : "Visible des personnes connectées, et bientôt dans le fil public. Le contenu sensible y reste voilé."}
      </Muted>

      {error ? <Text style={{ color: palette.coral, marginTop: 10 }}>{error}</Text> : null}

      {editing ? (
        <List style={{ marginTop: 18 }}>
          {Platform.OS === "android" ? (
            <Row first label="Galerie sur l'écran d'accueil" onPress={() => void pinGallery(editing.id)} />
          ) : null}
          <Row first={Platform.OS !== "android"} label="Supprimer la collection" tone="coral" onPress={remove} />
        </List>
      ) : null}
    </Sheet>
  )
}

export function TagEditor({
  editing,
  onClose,
  onSaved,
  onDeleted,
}: {
  editing: Tag | null | undefined
  onClose: () => void
  onSaved: (t: Tag) => void
  onDeleted?: (id: string) => void
}) {
  return editing === undefined ? null : (
    <TagForm key={editing?.id ?? "new"} editing={editing} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} />
  )
}

function TagForm({
  editing,
  onClose,
  onSaved,
  onDeleted,
}: {
  editing: Tag | null
  onClose: () => void
  onSaved: (t: Tag) => void
  onDeleted?: (id: string) => void
}) {
  const { palette } = usePrefs()
  const [name, setName] = useState(editing?.name ?? "")
  const [color, setColor] = useState(editing?.color ?? "")
  const [nsfw, setNsfw] = useState(!!editing?.nsfw)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setBusy(true)
    setError(null)
    const clean = name.trim().toLowerCase()
    try {
      let saved: Tag
      if (editing) {
        saved = await api<Tag>(`/api/tags/${editing.id}`, { method: "PUT", json: { name: clean, color, nsfw } })
      } else {
        // The server picks the least-used colour; only override it if one was chosen.
        saved = await api<Tag>("/api/tags", { method: "POST", json: { name: clean } })
        if (color || nsfw) saved = await api<Tag>(`/api/tags/${saved.id}`, { method: "PUT", json: { ...(color ? { color } : {}), nsfw } })
      }
      onSaved(saved)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de l'enregistrement")
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!editing) return
    const n = editing.bookmarkCount ?? 0
    const ok = await confirmDestructive(
      `Supprimer le tag « ${editing.name} » ?`,
      n > 1
        ? `Il est retiré de ${n} plumes, qui sont gardées. Sur le site aussi.`
        : n === 1
          ? "Il est retiré d'une plume, qui est gardée. Sur le site aussi."
          : "Il n'est utilisé par aucune plume."
    )
    if (!ok) return
    try {
      await api(`/api/tags/${editing.id}`, { method: "DELETE" }).catch(goneIsDone)
      onDeleted?.(editing.id)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de la suppression")
    }
  }

  return (
    <Sheet
      visible
      title={editing ? "Tag" : "Nouveau tag"}
      action={busy ? "…" : editing ? "Enregistrer" : "Créer"}
      actionDisabled={busy || !name.trim()}
      onAction={save}
      onClose={onClose}
    >
      <Label>Nom</Label>
      <Field value={name} onChangeText={setName} placeholder="voyage, recette…" autoCapitalize="none" autoFocus={!editing} returnKeyType="done" onSubmitEditing={() => name.trim() && save()} />

      <Label style={{ marginTop: 14 }}>Couleur</Label>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {TAG_COLORS.map((c) => {
          const v = tagColor(palette, c)
          const on = color === c
          return (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={c}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: v, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: on ? palette.ink : "transparent" }}
            >
              {on ? <Check size={16} color="#fff" /> : null}
            </Pressable>
          )
        })}
      </View>
      {!editing && !color ? <Muted style={{ fontSize: 12, marginTop: 4 }}>Sans choix, la couleur la moins utilisée est prise.</Muted> : null}

      <List style={{ marginTop: 14 }}>
        <Row first label="Tag NSFW" right={<Toggle value={nsfw} onChange={setNsfw} />} />
      </List>
      <Muted style={{ fontSize: 12, marginTop: 4 }}>
        Les plumes qui le portent sont masquées quand le NSFW est désactivé, ici et sur le site.
      </Muted>

      {error ? <Text style={{ color: palette.coral, marginTop: 10 }}>{error}</Text> : null}

      {editing ? (
        <List style={{ marginTop: 18 }}>
          <Row first label="Supprimer le tag" tone="coral" onPress={remove} />
        </List>
      ) : null}
    </Sheet>
  )
}
