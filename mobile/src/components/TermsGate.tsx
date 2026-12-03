import { router, useSegments } from "expo-router"
import { FileText } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { Linking, Modal, Pressable, ScrollView, View } from "react-native"
import { Text } from "@/components/Text"
import { Button } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api, ApiError, resolveUrl, useSession } from "@/lib/session"
import { alpha, raised } from "@/lib/theme"

interface Terms {
  required: boolean
  version: string
  accepted: string | null
  changes: string[]
  pages: { slug: string; title: string }[]
}

/**
 * The terms to accept again, as on the website (hosted service only): over
 * everything once the CGU, the CGV or the privacy policy changed, until the
 * new version is accepted. What the account is always owed stays open:
 * signing out, and the Compte screen (download the data, delete the
 * account), where the gate steps aside.
 */
export function TermsGate() {
  const { palette } = usePrefs()
  const session = useSession()
  const segments = useSegments()
  const [terms, setTerms] = useState<Terms | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const check = useCallback(() => {
    if (!session.signedIn) return
    api<{ terms?: Terms }>("/api/account")
      .then((a) => setTerms(a.terms?.required ? a.terms : null))
      .catch(() => {})
  }, [session.signedIn])
  // Again when leaving the Compte screen: the account may be gone, or still owe the terms.
  const onAccount = segments[0] === "account"
  useEffect(() => {
    if (!onAccount) check()
  }, [check, onAccount, session.email])

  if (!terms || onAccount) return null

  const accept = async () => {
    setBusy(true)
    setError(null)
    try {
      await api("/api/account/terms", { method: "POST", json: { version: terms.version } })
      setTerms(null)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) check()
      setError(e instanceof ApiError && e.status === 409 ? "Les conditions viennent de changer : relis la nouvelle version." : "Enregistrement impossible, réessaie.")
    } finally {
      setBusy(false)
    }
  }

  const first = !terms.accepted
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={{ flex: 1, backgroundColor: "rgba(20,22,48,0.45)", justifyContent: "center", padding: 18 }}>
        <View style={[{ borderRadius: 28, backgroundColor: palette.paper, maxHeight: "92%" }, raised(palette, 0.8)]}>
          <ScrollView contentContainerStyle={{ padding: 22 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <FileText size={20} color={palette.teal} />
              <Text style={{ fontSize: 16, fontWeight: "800", color: palette.ink }}>{first ? "Conditions à accepter" : "Les conditions ont changé"}</Text>
            </View>
            <Text style={{ fontSize: 14, lineHeight: 20, color: alpha(palette.ink, 0.8) }}>
              {first
                ? "Pour continuer à utiliser Muninn, lis et accepte les conditions d'utilisation, les conditions de vente et la politique de confidentialité."
                : "Une nouvelle version des conditions est en vigueur. Pour continuer à utiliser Muninn, relis-les et accepte-les."}
            </Text>
            {terms.changes.map((c) => (
              <Text key={c} style={{ fontSize: 13.5, lineHeight: 19, color: alpha(palette.ink, 0.8), marginTop: 8 }}>
                • {c}
              </Text>
            ))}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
              {terms.pages.map((p) => (
                <Pressable
                  key={p.slug}
                  onPress={() => {
                    const url = resolveUrl(`/legal/${p.slug}`)
                    if (url) void Linking.openURL(url)
                  }}
                  accessibilityRole="link"
                  style={[{ borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 }, raised(palette, 0.45)]}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: palette.teal }}>{p.title}</Text>
                </Pressable>
              ))}
            </View>
            {error ? <Text style={{ color: palette.coral, fontSize: 13, marginTop: 10 }}>{error}</Text> : null}
            <Button label={busy ? "…" : "J'accepte les CGU, les CGV et la politique de confidentialité"} onPress={() => void accept()} disabled={busy} style={{ marginTop: 18 }} />
            <Button label="Mes données et suppression du compte" kind="link" onPress={() => router.push("/account")} style={{ marginTop: 4, height: 40 }} />
            <Button label="Se déconnecter" kind="link" onPress={() => void session.signOut()} style={{ height: 40 }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}
