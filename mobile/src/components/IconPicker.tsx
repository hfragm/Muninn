import { FlashList } from "@shopify/flash-list"
import { Search, X } from "lucide-react-native"
import { useMemo, useState } from "react"
import { Modal, Pressable, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import emojiData from "@/icons/emoji.json"
import iconoir from "@/icons/iconoir.json"
import lucide from "@/icons/lucide.json"
import { usePrefs } from "@/lib/prefs"
import { alpha } from "@/lib/theme"
import { ItemIcon } from "./ItemIcon"
import { Text } from "./Text"
import { Field, Segmented } from "./ui"
import { iconWordsFor } from "@/lib/iconWords"

type Tab = "emoji" | "openmoji" | "lucide" | "iconoir"
const TABS: { key: Tab; label: string }[] = [
  { key: "emoji", label: "Emojis" },
  { key: "openmoji", label: "OpenMoji" },
  { key: "lucide", label: "Lucide" },
  { key: "iconoir", label: "Iconoir" },
]
const EMOJI = emojiData as { u: string; h: string | null; l: string; t: string; g: number }[]
const LUCIDE_NAMES = Object.keys(lucide)
const ICONOIR_NAMES = Object.keys(iconoir)
const COLS = 6

/** Lower case, no accents: « cafe » finds « café ». */
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

/**
 * Choose the icon of a collection or a plume: the phone's emojis, OpenMoji
 * (the same emojis drawn as open-source cartoons), or a Lucide or Iconoir
 * line icon. Emojis are searched by their French names and keywords, line
 * icons by their (English) names. « Aucune » clears it.
 */
export function IconPicker({ visible, value, onChange, onClose }: { visible: boolean; value?: string | null; onChange: (icon: string | null) => void; onClose: () => void }) {
  const { palette } = usePrefs()
  const insets = useSafeAreaInsets()
  const [tab, setTab] = useState<Tab>(() => (value?.startsWith("lucide:") ? "lucide" : value?.startsWith("iconoir:") ? "iconoir" : value?.startsWith("openmoji:") ? "openmoji" : "emoji"))
  const [q, setQ] = useState("")

  const items = useMemo(() => {
    const words = fold(q.trim()).split(/\s+/).filter(Boolean)
    const match = (text: string) => words.every((w) => text.includes(w))
    if (tab === "emoji" || tab === "openmoji") {
      const list = tab === "openmoji" ? EMOJI.filter((e) => e.h) : EMOJI
      return list.filter((e) => !words.length || match(fold(`${e.l} ${e.t}`))).map((e) => (tab === "openmoji" ? `openmoji:${e.h}` : e.u))
    }
    const names = tab === "lucide" ? LUCIDE_NAMES : ICONOIR_NAMES
    // English names: each French word also matches its translations (« maison » finds house).
    const matchLine = (text: string) => words.every((w) => iconWordsFor(w).some((x) => text.includes(x)))
    return names.filter((n) => !words.length || matchLine(n.replace(/-/g, " "))).map((n) => `${tab}:${n}`)
  }, [tab, q])

  const pick = (icon: string | null) => {
    onChange(icon)
    onClose()
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} accessibilityLabel="Fermer" style={{ flex: 1, backgroundColor: "rgba(20,21,15,0.45)" }} />
      <View style={{ height: "78%", backgroundColor: palette.paper, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 8, paddingBottom: insets.bottom + 8 }}>
        <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: palette.muted, alignSelf: "center", marginBottom: 12 }} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, marginBottom: 12 }}>
          <Text onPress={() => pick(null)} style={{ fontSize: 15, color: alpha(palette.ink, 0.55) }}>
            Aucune
          </Text>
          <Text style={{ fontWeight: "700", fontSize: 16, color: palette.ink }}>Icône</Text>
          <Pressable onPress={onClose} accessibilityLabel="Fermer" hitSlop={8}>
            <X size={20} color={palette.sub} />
          </Pressable>
        </View>

        {/* Sets, as a sunk segmented control with the chosen one raised. */}
        <Segmented
          height={44}
          style={{ marginHorizontal: 18 }}
          accessibilityLabel="Jeu d'icônes"
          value={tab}
          onChange={setTab}
          options={TABS.map((t) => ({ key: t.key, label: t.label }))}
        />

        <Field
          value={q}
          onChangeText={setQ}
          placeholder={tab === "emoji" || tab === "openmoji" ? "Chercher : chat, cuisine, cœur…" : "Chercher (en anglais) : book, home…"}
          autoCorrect={false}
          left={<Search size={15} color={alpha(palette.ink, 0.4)} />}
          containerStyle={{ marginHorizontal: 18, marginTop: 12, marginBottom: 8 }}
        />

        <FlashList
          data={items}
          key={tab}
          numColumns={COLS}
          keyExtractor={(i) => i}
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 12 }}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text style={{ textAlign: "center", color: palette.sub, marginTop: 30 }}>Aucune icône trouvée.</Text>}
          renderItem={({ item }) => {
            const on = item === value
            return (
              <Pressable
                onPress={() => pick(item)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={{ flex: 1, aspectRatio: 1, margin: 4, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: on ? alpha(palette.teal, 0.18) : "transparent" }}
              >
                <ItemIcon icon={item} size={26} color={palette.ink} />
              </Pressable>
            )
          }}
        />
      </View>
    </Modal>
  )
}
