import { ExternalLink } from "lucide-react-native"
import { View } from "react-native"
import { Text } from "@/components/Text"
import { Button, Muted } from "@/components/ui"
import { openManagePage } from "@/lib/plan"
import { usePrefs } from "@/lib/prefs"
import { inset } from "@/lib/theme"

/**
 * « Limite atteinte » with the way out: the subscription page of the website.
 * No price and no payment in the app.
 */
export function LimitNotice({ message }: { message: string }) {
  const { palette } = usePrefs()
  return (
    <View accessibilityRole="alert" style={[{ borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 10, gap: 8 }, inset(palette)]}>
      <Text style={{ fontWeight: "700", fontSize: 14, color: palette.coral }}>Limite de la formule gratuite</Text>
      <Muted style={{ fontSize: 12 }} a={0.7}>{message}</Muted>
      <Button label="Gère ton abonnement sur le site" kind="ghost" icon={<ExternalLink size={14} color={palette.ink} />} onPress={openManagePage} />
    </View>
  )
}
