import { KeyRound } from "lucide-react-native"
import { useEffect, useState } from "react"
import { Modal, ScrollView, View } from "react-native"
import { PasswordForm } from "@/components/PasswordChange"
import { Text } from "@/components/Text"
import { Button } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api, useSession } from "@/lib/session"
import { alpha, raised } from "@/lib/theme"

/**
 * As on the website: an administrator gave this account a temporary
 * password, so it chooses its own before anything else. Signing out stays
 * possible.
 */
export function PasswordGate() {
  const { palette } = usePrefs()
  const session = useSession()
  const [required, setRequired] = useState(false)

  useEffect(() => {
    if (!session.signedIn) return
    let live = true
    api<{ mustChangePassword?: boolean }>("/api/account")
      .then((a) => {
        if (live) setRequired(!!a.mustChangePassword)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [session.signedIn, session.email])

  if (!required || !session.signedIn) return null
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={{ flex: 1, backgroundColor: "rgba(20,22,48,0.45)", justifyContent: "center", padding: 18 }}>
        <View style={[{ borderRadius: 28, backgroundColor: palette.paper, maxHeight: "92%" }, raised(palette, 0.8)]}>
          <ScrollView contentContainerStyle={{ padding: 22 }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <KeyRound size={20} color={palette.teal} />
              <Text style={{ fontSize: 16, fontWeight: "800", color: palette.ink }}>Choisis ton mot de passe</Text>
            </View>
            <Text style={{ fontSize: 14, lineHeight: 20, color: alpha(palette.ink, 0.8), marginBottom: 14 }}>
              Un administrateur t&apos;a donné un mot de passe temporaire. Avant de continuer, remplace-le par un mot de passe que toi seul connais.
            </Text>
            <PasswordForm currentLabel="Mot de passe temporaire" submitLabel="Enregistrer et continuer" onDone={() => setRequired(false)} />
            <Button label="Se déconnecter" kind="link" onPress={() => void session.signOut()} style={{ height: 40, marginTop: 4 }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}
