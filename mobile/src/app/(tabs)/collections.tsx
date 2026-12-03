import { router, useFocusEffect } from "expo-router"
import { ArrowUpDown, HousePlus, Plus } from "lucide-react-native"
import { useCallback, useState } from "react"
import { ActivityIndicator, Platform, Pressable, useWindowDimensions, View } from "react-native"
import { CollectionEditor } from "@/components/Editors"
import { GlassFolder } from "@/components/GlassFolder"
import { ItemIcon } from "@/components/ItemIcon"
import { ReorderSheet } from "@/components/ReorderSheet"
import { SubScreen, ToolPill } from "@/components/SubScreen"
import { Button, Muted } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { raised } from "@/lib/theme"
import type { Collection } from "@/lib/types"
import { pinGallery } from "@/widget/gallery-widget-data"

/**
 * Collections as clear-glass folders, two by two. Tapping one filters the
 * home grid by it, like the web sidebar links; the pencil (or a long press)
 * edits it; the raised « + » creates one.
 */
export default function Collections() {
  const { palette, nsfwParams, nsfwMode, filters, setFilters, shownName } = usePrefs()
  const [items, setItems] = useState<Collection[] | null>(null)
  /** A failed load used to set [], drawn as « Aucune collection »: it looked like data loss. */
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<Collection | null | undefined>(undefined)
  const [ordering, setOrdering] = useState(false)
  const { width } = useWindowDimensions()

  const load = useCallback(
    () =>
      // In Voilé, NSFW collections are listed too, drawn veiled (see GlassFolder).
      api<Collection[]>(`/api/collections?${nsfwParams()}`)
        .then((d) => {
          setItems(Array.isArray(d) ? d : [])
          setFailed(false)
        })
        // Folders already on screen stay; only a first load that fails says so.
        .catch(() => setFailed(true)),
    [nsfwParams]
  )
  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load])
  )

  const dots = [palette.ciel, palette.corail, palette.prune, palette.teal, palette.fuchsia, palette.soleil]
  const folderWidth = (width - 36 - 16) / 2

  return (
    <SubScreen
      back={false}
      title="Collections"
      // The plumes are not summed: one in three folders would count three times.
      meta={items ? `${items.length} COLLECTION${items.length > 1 ? "S" : ""}` : undefined}
      right={
        <Pressable
          onPress={() => setEditing(null)}
          accessibilityRole="button"
          accessibilityLabel="Nouvelle collection"
          hitSlop={6}
          style={({ pressed }) => [{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.95 : 1 }] }, raised(palette, 0.6)]}
        >
          <Plus size={20} color={palette.ink} strokeWidth={2.2} />
        </Pressable>
      }
      tools={
        (items?.length ?? 0) > 1 || Platform.OS === "android" ? (
          <>
            {(items?.length ?? 0) > 1 ? <ToolPill icon={<ArrowUpDown size={15} color={palette.ink} strokeWidth={2.3} />} label="Réorganiser" onPress={() => setOrdering(true)} /> : null}
            {Platform.OS === "android" ? <ToolPill icon={<HousePlus size={15} color={palette.ink} strokeWidth={2.2} />} label="Sur l'écran d'accueil" onPress={() => void pinGallery("")} /> : null}
          </>
        ) : undefined
      }
    >
      {items === null && failed ? (
        <View style={{ alignItems: "center", gap: 14, marginTop: 40, paddingHorizontal: 24 }}>
          <Muted style={{ textAlign: "center" }}>Impossible de charger tes collections. Vérifie la connexion.</Muted>
          <Button
            label="Réessayer"
            kind="ghost"
            onPress={() => {
              setFailed(false)
              void load()
            }}
          />
        </View>
      ) : items === null ? (
        <ActivityIndicator color={palette.teal} style={{ marginTop: 40 }} />
      ) : null}
      {items?.length === 0 ? <Muted style={{ marginTop: 8 }}>Aucune collection pour l&apos;instant.</Muted> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 34, paddingTop: 18 }}>
        {items?.map((c, i) => (
          <GlassFolder
            key={c.id}
            collection={c}
            veiled={nsfwMode === "veiled" && !!c.nsfw}
            width={folderWidth}
            dot={dots[i % dots.length]}
            onEdit={() => setEditing(c)}
            onPress={() => {
              setFilters({ collection: c.id, folder: true, tag: "", type: "", q: "", hue: null, sort: "createdAt" })
              router.navigate("/")
            }}
          />
        ))}
      </View>

      <CollectionEditor
        editing={editing}
        onClose={() => setEditing(undefined)}
        onSaved={() => void load()}
        onDeleted={(id) => {
          // The home grid must not stay filtered on a collection that no longer exists.
          if (filters.collection === id) setFilters({ collection: "" })
          void load()
        }}
      />
      <ReorderSheet
        visible={ordering}
        title="Ordre des collections"
        endpoint="/api/collections/order"
        items={(items ?? []).map((c) => {
          // A sensitive folder keeps its place but not its name or icon, unless sensitive content is Visible.
          const name = shownName("collection", c)
          const masked = name !== c.name
          return { id: c.id, name, icon: <ItemIcon icon={masked ? "lucide:lock" : (c.icon ?? "📁")} size={20} color={palette.ink} /> }
        })}
        onClose={() => setOrdering(false)}
        onSaved={() => void load()}
      />
    </SubScreen>
  )
}
