import { View } from "react-native"
import { Text } from "@/components/Text"
import { Thumb } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { raised } from "@/lib/theme"

/** A round profile photo, or the initial of the name on a raised disc. */
export function Avatar({ src, name, size = 64 }: { src?: string | null; name: string; size?: number }) {
  const { palette } = usePrefs()
  const round = { width: size, height: size, borderRadius: size / 2 }
  if (src) {
    return (
      <View style={[round, raised(palette, 0.6)]}>
        <Thumb src={src} style={{ ...round, overflow: "hidden" }} />
      </View>
    )
  }
  return (
    <View style={[round, { alignItems: "center", justifyContent: "center" }, raised(palette, 0.6)]}>
      <Text style={{ fontSize: size * 0.42, fontWeight: "800", color: palette.teal }}>{(name.trim()[0] ?? "?").toLocaleUpperCase("fr-FR")}</Text>
    </View>
  )
}
