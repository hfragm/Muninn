import { useEffect, useState } from "react"
import { Pressable, View } from "react-native"
import { Text } from "@/components/Text"
import { confirmDestructive } from "@/lib/confirm"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { ListIcon, listLook, TONES } from "@/lib/listLook"
import { IconPicker } from "./IconPicker"
import { alpha, inset } from "@/lib/theme"
import type { List, PublicUser } from "@/lib/types"
import { Sheet } from "./Sheet"
import { Field, Label, List as Rows, Muted, Row, Segmented } from "./ui"
import { Avatar } from "./Avatar"


/**
 * Create or edit a list: name, icon, and what "done" is called in it.
 * `editing` undefined = closed, null = new, a list = editing it.
 */
export function ListEditor({
  editing,
  onClose,
  onSaved,
  onDeleted,
}: {
  editing: List | null | undefined
  onClose: () => void
  onSaved: (l: List) => void
  onDeleted?: (id: string) => void
}) {
  return editing === undefined ? null : <Form key={editing?.id ?? "new"} editing={editing} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} />
}

function Form({
  editing,
  onClose,
  onSaved,
  onDeleted,
}: {
  editing: List | null
  onClose: () => void
  onSaved: (l: List) => void
  onDeleted?: (id: string) => void
}) {
  const { palette } = usePrefs()
  const [name, setName] = useState(editing?.name ?? "")
  const [icon, setIcon] = useState(editing?.icon ?? "✨")
  const [picking, setPicking] = useState(false)
  const [color, setColor] = useState<string | null>(editing?.color ?? null)
  const [doneLabel, setDoneLabel] = useState(editing?.doneLabel ?? "")
  const [visibility, setVisibility] = useState<NonNullable<List["visibility"]>>(editing?.visibility ?? "private")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const body = { name: name.trim(), icon, color, doneLabel: doneLabel.trim() || "Fait", visibility }
      let saved = editing
        ? await api<List>(`/api/lists/${editing.id}`, { method: "PUT", json: body })
        : await api<List>("/api/lists", { method: "POST", json: body })
      // Creation takes no visibility: set it right after.
      if (!editing && visibility !== "private") saved = await api<List>(`/api/lists/${saved.id}`, { method: "PUT", json: { visibility } })
      onSaved({ ...editing, ...saved, todo: editing?.todo ?? 0, doneCount: editing?.doneCount ?? 0 })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de l'enregistrement")
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!editing) return
    const n = editing.todo + editing.doneCount
    const ok = await confirmDestructive(
      `Supprimer la liste « ${editing.name} » ?`,
      n ? `${n > 1 ? `Ses ${n} éléments sortent` : "Son élément sort"} de la liste ; les plumes sont gardées.` : "Elle est vide."
    )
    if (!ok) return
    try {
      await api(`/api/lists/${editing.id}`, { method: "DELETE" })
      onDeleted?.(editing.id)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de la suppression")
    }
  }

  return (
    <Sheet visible title={editing ? "Liste" : "Nouvelle liste"} action={busy ? "…" : editing ? "Enregistrer" : "Créer"} actionDisabled={busy || !name.trim()} onAction={save} onClose={onClose}>
      <Label>Nom</Label>
      <Field value={name} onChangeText={setName} placeholder="À lire, À offrir…" autoFocus={!editing} />

      <Label style={{ marginTop: 14 }}>Icône</Label>
      {/* The same icon sets as collections and plumes: emojis, OpenMoji, Lucide, Iconoir. */}
      <Pressable
        onPress={() => setPicking(true)}
        accessibilityRole="button"
        accessibilityLabel="Choisir l'icône"
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 20, padding: 10, transform: [{ scale: pressed ? 0.98 : 1 }] }, inset(palette)]}
      >
        <View style={[{ width: 46, height: 46, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: listLook(icon, name, color).tone.chip }]}>
          <ListIcon icon={icon} name={name} tone={color} size={22} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontWeight: "700", color: palette.ink }}>Changer l&apos;icône</Text>
          <Muted numberOfLines={1} style={{ fontSize: 12, marginTop: 2 }}>Emojis, OpenMoji, Lucide, Iconoir</Muted>
        </View>
      </Pressable>
      <Label style={{ marginTop: 14 }}>Couleur de fond</Label>
      <ToneSwatches value={color} auto={listLook(icon, name).tone.chip} onChange={setColor} />
      <IconPicker visible={picking} value={icon} onChange={(i) => setIcon(i ?? "✨")} onClose={() => setPicking(false)} />

      <Label style={{ marginTop: 14 }}>Quand c&apos;est fait</Label>
      <Field value={doneLabel} onChangeText={setDoneLabel} placeholder="Fait (ex. Acheté, Lu, Vu)" />
      <Muted style={{ fontSize: 12, marginTop: 4 }}>Le mot affiché sur un élément coché : « {(doneLabel.trim() || "Fait").toLowerCase()} le 3 nov ».</Muted>

      {error ? <Text style={{ color: palette.coral, marginTop: 10 }}>{error}</Text> : null}
      <Label style={{ marginTop: 14 }}>Qui la voit sur ton profil</Label>
      <Segmented
        height={44}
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
          ? "Toi seul la vois. Tu peux quand même la partager à un ami ci-dessous."
          : visibility === "friends"
            ? "Tes amis la voient sur ton profil, en lecture seule. Pour qu'un ami la modifie, partage-la-lui ci-dessous."
            : "Toute personne connectée la voit sur ton profil, en lecture seule. Pour qu'un ami la modifie, partage-la-lui ci-dessous."}
      </Muted>

      {editing ? <Shares listId={editing.id} /> : null}

      {editing ? (
        <Rows style={{ marginTop: 18 }}>
          <Row first label="Supprimer la liste" tone="coral" onPress={remove} />
        </Rows>
      ) : null}
    </Sheet>
  )
}

/**
 * Toggle chips for "which lists is this in". Used by the add sheet (choose
 * before saving), a bookmark's page and the selection bar.
 */
export function ListChips({ lists, chosen, onToggle }: { lists: List[]; chosen: string[]; onToggle: (id: string) => void }) {
  const { palette } = usePrefs()
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {lists.map((l) => {
        const on = chosen.includes(l.id)
        return (
          <Pressable
            key={l.id}
            onPress={() => onToggle(l.id)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={l.name}
            style={{ flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 7, borderWidth: 1, borderColor: on ? palette.teal : palette.muted, backgroundColor: on ? alpha(palette.teal, 0.15) : palette.surface }}
          >
            <ListIcon icon={l.icon} name={l.name} tone={l.color} size={14} color={on ? palette.teal : undefined} />
            <Text style={{ fontSize: 13, fontWeight: on ? "600" : "500", color: on ? palette.teal : palette.ink }}>{l.name}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

type Access = "none" | "read" | "edit"

/**
 * Who the list is open to: each friend, with nothing, read or edit. A change
 * is sent at once; a friend with « edit » can add their own plumes, check and
 * remove entries, never rename or delete the list.
 */
function Shares({ listId }: { listId: string }) {
  const { palette } = usePrefs()
  const [friends, setFriends] = useState<PublicUser[] | null>(null)
  const [access, setAccess] = useState<Record<string, Access>>({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void Promise.all([
      api<{ friends: PublicUser[] }>("/api/friends"),
      api<(PublicUser & { permission: "read" | "edit" })[]>(`/api/lists/${listId}/shares`),
    ])
      .then(([f, s]) => {
        setFriends(f.friends)
        setAccess(Object.fromEntries(s.map((x) => [x.username, x.permission])))
      })
      .catch(() => setFriends([]))
  }, [listId])

  const change = async (u: PublicUser, next: Access) => {
    const before = access[u.username] ?? "none"
    setAccess((a) => ({ ...a, [u.username]: next }))
    setError(null)
    try {
      if (next === "none") await api(`/api/lists/${listId}/shares?user=${encodeURIComponent(u.username)}`, { method: "DELETE" })
      else await api(`/api/lists/${listId}/shares`, { method: "PUT", json: { username: u.username, permission: next } })
    } catch (e) {
      setAccess((a) => ({ ...a, [u.username]: before }))
      setError(e instanceof Error ? e.message : "Partage impossible.")
    }
  }

  return (
    <>
      <Label style={{ marginTop: 18 }}>Partager avec tes amis</Label>
      {friends === null ? null : friends.length === 0 ? (
        <Muted style={{ fontSize: 12.5 }}>Ajoute des amis dans Plus, Amis, pour leur partager cette liste.</Muted>
      ) : (
        <View style={{ gap: 10 }}>
          {friends.map((u) => (
            <View key={u.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Avatar src={u.avatar} name={u.displayName || u.username} size={26} />
                <Text style={{ fontSize: 14, fontWeight: "700", color: palette.ink }}>{u.displayName || `@${u.username}`}</Text>
              </View>
              <Segmented
                height={40}
                value={access[u.username] ?? "none"}
                onChange={(v) => void change(u, v)}
                options={[
                  { key: "none", label: "Non" },
                  { key: "read", label: "Lecture" },
                  { key: "edit", label: "Modification" },
                ]}
              />
            </View>
          ))}
        </View>
      )}
      {error ? <Text style={{ color: palette.coral, fontSize: 12.5, marginTop: 6 }}>{error}</Text> : null}
    </>
  )
}

/**
 * The background tone of the list icon: « Auto » follows the icon (or the
 * name), the others pin one of the six tones. The chosen one is raised and
 * ringed.
 */
function ToneSwatches({ value, auto, onChange }: { value: string | null; auto: string; onChange: (v: string | null) => void }) {
  const { palette } = usePrefs()
  const items: { key: string | null; fill: string; label: string }[] = [
    { key: null, fill: auto, label: "Auto" },
    ...Object.entries(TONES).map(([key, t]) => ({ key, fill: t.chip, label: key })),
  ]
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {items.map((it) => {
        const on = it.key === value
        return (
          <Pressable
            key={it.key ?? "auto"}
            onPress={() => onChange(it.key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={it.key ? `Couleur ${it.label}` : "Couleur automatique"}
            style={({ pressed }) => ({
              width: 40,
              height: 40,
              borderRadius: 14,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: it.fill,
              borderWidth: on ? 3 : 0,
              borderColor: palette.ink,
              opacity: it.key === null && !on ? 0.55 : 1,
              transform: [{ scale: pressed ? 0.9 : on ? 1.08 : 1 }],
            })}
          >
            {it.key === null ? <Text style={{ color: "#fff", fontSize: 10, fontWeight: "800" }}>AUTO</Text> : null}
          </Pressable>
        )
      })}
    </View>
  )
}
