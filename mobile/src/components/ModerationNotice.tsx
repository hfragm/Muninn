import { router } from "expo-router"
import { ShieldAlert } from "lucide-react-native"
import { Pressable, View } from "react-native"
import { Text } from "@/components/Text"
import type { Moderation } from "@/lib/moderation"
import { usePrefs } from "@/lib/prefs"
import { alpha, inset } from "@/lib/theme"

/** To the author only: hidden from others by a moderation decision, why, and the way to contest it. */
export function ModerationNotice({ title, moderation }: { title: string; moderation: Moderation }) {
  const { palette } = usePrefs()
  return (
    <View style={[{ flexDirection: "row", gap: 10, borderRadius: 18, padding: 14 }, inset(palette)]} accessibilityRole="summary">
      <ShieldAlert size={17} color={palette.coral} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ fontSize: 13.5, fontWeight: "800", color: palette.ink }}>{title}</Text>
        <Text numberOfLines={4} style={{ fontSize: 13, color: alpha(palette.ink, 0.75) }}>
          {moderation.reason}
        </Text>
        <Pressable onPress={() => router.push(`/decision/${moderation.decisionId}`)} accessibilityRole="link" hitSlop={6}>
          <Text style={{ fontSize: 12.5, fontWeight: "800", color: palette.teal }}>Voir la décision et la contester</Text>
        </Pressable>
      </View>
    </View>
  )
}
