import { router } from "expo-router"
import { ChevronLeft } from "lucide-react-native"
import { Pressable, ScrollView, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { usePrefs } from "@/lib/prefs"
import { fonts, raised } from "@/lib/theme"
import { Text } from "./Text"
import { Title } from "./ui"

/**
 * A pushed page: a raised back button, the engraved title, an optional mono
 * line under it (« 14 COLLECTIONS · 342 BOOKMARKS »), one action on the
 * right (never more: the title must keep its room) and, under the line,
 * secondary tools as labelled pills (ToolPill).
 */
export function SubScreen({
  title,
  meta,
  right,
  tools,
  children,
  back = true,
}: {
  /** False for a tab, which has nothing to go back to. */
  back?: boolean
  title: string
  meta?: string
  right?: React.ReactNode
  /** Secondary actions, under the title: a row of ToolPill. */
  tools?: React.ReactNode
  children: React.ReactNode
}) {
  const { palette } = usePrefs()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 18, paddingBottom: 10 }}>
        {/* The title centred on the screen: back and actions sit at the edges, the same room kept free on both sides. */}
        <View style={{ justifyContent: "center", minHeight: 44 }}>
          {back ? (
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/more"))}
              accessibilityLabel="Retour"
              hitSlop={8}
              style={({ pressed }) => [
                { position: "absolute", left: 0, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.95 : 1 }] },
                raised(palette, 0.6),
              ]}
            >
              <ChevronLeft size={22} color={palette.ink} strokeWidth={2.2} />
            </Pressable>
          ) : null}
          <View pointerEvents="box-none" style={{ paddingHorizontal: back || right ? 56 : 0 }}>
            <Title style={{ fontSize: 28, lineHeight: 36 }}>{title}</Title>
          </View>
          {right ? <View style={{ position: "absolute", right: 0 }}>{right}</View> : null}
        </View>
        {meta ? <Text style={{ fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.4, color: palette.sub, marginTop: 8, textAlign: "center" }}>{meta}</Text> : null}
        {tools ? <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10, marginTop: 14 }}>{tools}</View> : null}
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: back ? insets.bottom + 30 : 120, gap: 6 }}>{children}</ScrollView>
    </View>
  )
}

/** A secondary action under a page title: icon and words, raised. */
export function ToolPill({ icon, label, onPress }: { icon: React.ReactNode; label: string; onPress: () => void }) {
  const { palette } = usePrefs()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        { height: 36, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 18, paddingHorizontal: 14, transform: [{ scale: pressed ? 0.94 : 1 }] },
        raised(palette, 0.5),
      ]}
    >
      {icon}
      <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.ink }}>{label}</Text>
    </Pressable>
  )
}
