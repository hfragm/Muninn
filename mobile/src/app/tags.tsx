import { router, useFocusEffect } from "expo-router"
import { Hash, Pencil, Plus } from "lucide-react-native"
import { useCallback, useState } from "react"
import { Pressable } from "react-native"
import { TagEditor } from "@/components/Editors"
import { SubScreen } from "@/components/SubScreen"
import { List, Muted, Row } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { alpha, tagColor } from "@/lib/theme"
import type { Tag } from "@/lib/types"

/** Tapping a tag filters the home grid; the pencil edits it. */
export default function Tags() {
  const { palette, nsfwEnabled, setFilters, filters } = usePrefs()
  const [tags, setTags] = useState<Tag[] | null>(null)
  const [editing, setEditing] = useState<Tag | null | undefined>(undefined)

  const load = useCallback(
    () =>
      api<Tag[]>("/api/tags")
        .then((d) => setTags(Array.isArray(d) ? d : []))
        .catch(() => setTags([])),
    []
  )
  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load])
  )

  // The tags route doesn't apply the NSFW gate itself; hide NSFW tag names here.
  const visible = (tags ?? []).filter((t) => nsfwEnabled || !t.nsfw)

  return (
    <SubScreen title="Tags">
      <List>
        <Row first icon={<Plus size={16} color={palette.teal} />} label="Nouveau tag" onPress={() => setEditing(null)} />
      </List>

      {tags && visible.length === 0 ? <Muted style={{ marginTop: 8 }}>Aucun tag pour l&apos;instant.</Muted> : null}
      {visible.length ? (
        <List style={{ marginTop: 10 }}>
          {visible.map((t, i) => (
            <Row
              key={t.id}
              first={i === 0}
              icon={<Hash size={15} color={tagColor(palette, t.color)} />}
              label={t.name}
              value={`${t.nsfw ? "NSFW · " : ""}${t.bookmarkCount ?? 0}`}
              right={
                <Pressable
                  onPress={() => setEditing(t)}
                  accessibilityRole="button"
                  accessibilityLabel={`Modifier ${t.name}`}
                  hitSlop={12}
                  style={{ padding: 6, marginRight: -6 }}
                >
                  <Pencil size={15} color={alpha(palette.ink, 0.45)} />
                </Pressable>
              }
              onPress={() => {
                setFilters({ tag: t.name, collection: "", type: "", q: "", hue: null, sort: "createdAt" })
                router.navigate("/")
              }}
            />
          ))}
        </List>
      ) : null}

      <TagEditor
        editing={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(saved) => {
          // A renamed tag that is filtering the home grid keeps filtering it.
          if (editing && filters.tag === editing.name && saved.name !== editing.name) setFilters({ tag: saved.name })
          void load()
        }}
        onDeleted={(id) => {
          if (editing?.id === id && filters.tag === editing.name) setFilters({ tag: "" })
          void load()
        }}
      />
    </SubScreen>
  )
}
