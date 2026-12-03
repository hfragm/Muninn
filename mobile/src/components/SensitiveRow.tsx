import { useState } from "react"
import { Pressable, View } from "react-native"
import { ShieldAlert } from "lucide-react-native"
import { Text } from "@/components/Text"
import { List, Row, Toggle } from "@/components/ui"
import { matchingSite, suggestedSite } from "@/lib/nsfwSites"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { alpha } from "@/lib/theme"

/**
 * « Sensible »: one plume (or every plume of a capture) marked sensitive on
 * its own, as on the site (components/SensitiveSwitch.tsx). Under it, what the
 * link already says, decided here without asking anyone (lib/nsfwSites.ts):
 * on one of the account's sensitive sites, the plume is sensitive anyway; on
 * a known adult site, « Marquer comme sensible ? », this plume or the site.
 */
export function SensitiveRow({ value, onChange, url, style }: { value: boolean; onChange: (v: boolean) => void; url?: string | null; style?: object }) {
  const { palette, nsfwSites, nsfwSuggest, setNsfwSites } = usePrefs()
  const [dismissed, setDismissed] = useState<string | null>(null)
  const ownSite = matchingSite(url, nsfwSites)
  const suggestion = nsfwSuggest && !value && !ownSite ? suggestedSite(url, nsfwSites) : null

  const markSite = async (domain: string) => {
    const r = await api<{ sites: { domain: string }[] }>("/api/nsfw/sites", { method: "POST", json: { domain } }).catch(() => null)
    if (r?.sites) setNsfwSites(r.sites.map((s) => s.domain))
  }

  const pill = (label: string, onPress: () => void, quiet = false) => (
    <Pressable
      key={label}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ height: 34, borderRadius: 17, paddingHorizontal: 12, justifyContent: "center", backgroundColor: quiet ? "transparent" : alpha(palette.coral, 0.14), opacity: pressed ? 0.7 : 1 })}
    >
      <Text style={{ fontSize: 13, fontWeight: "800", color: quiet ? palette.sub : palette.coral }}>{label}</Text>
    </Pressable>
  )

  return (
    <View style={style}>
      <List style={{ paddingHorizontal: 6 }}>
        <Row
          first
          icon={<ShieldAlert size={18} color={palette.coral} />}
          label="Sensible"
          sub={ownSite ? `Sur ${ownSite}, un de tes sites sensibles` : "Masquée ou voilée, quels que soient ses tags"}
          right={<Toggle value={value} color={palette.coral} onChange={onChange} />}
        />
      </List>
      {suggestion && dismissed !== suggestion ? (
        <View accessibilityRole="alert" style={{ marginTop: 8, borderRadius: 18, padding: 12, backgroundColor: alpha(palette.coral, 0.08) }}>
          <Text style={{ fontSize: 13.5, color: palette.ink }}>
            <Text style={{ fontWeight: "800" }}>{suggestion}</Text> est un site pour adultes. Marquer comme sensible ?
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {pill("Cette plume", () => onChange(true))}
            {pill("Tout le site", () => void markSite(suggestion))}
            {pill("Non merci", () => setDismissed(suggestion), true)}
          </View>
        </View>
      ) : null}
    </View>
  )
}
