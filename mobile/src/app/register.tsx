import { router, useLocalSearchParams } from "expo-router"
import { ChevronLeft } from "lucide-react-native"
import { useEffect, useState } from "react"
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Text } from "@/components/Text"
import { Button, Field, Label, Title, Toggle } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { DEFAULT_SERVER, explainSignInError, normalizeServer, useSession } from "@/lib/session"
import { fonts } from "@/lib/theme"

/**
 * Create an account on the server chosen on the sign-in screen (the hosted
 * Muninn by default). On the hosted service the terms (CGU, CGV, privacy
 * policy) are accepted here, in the version the server announced. The server answers with a token: once it accepts, the
 * app is signed in and the root layout leaves this screen.
 */
export default function Register() {
  const session = useSession()
  const { palette } = usePrefs()
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ server?: string }>()
  const server = normalizeServer(params.server || DEFAULT_SERVER)
  const [email, setEmail] = useState("")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [confirmAge, setConfirmAge] = useState(false)
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // On the hosted service: the terms to accept, in this version. A
  // self-hosted server asks for none (and an older one says nothing).
  const [legal, setLegal] = useState<{ consent: boolean; version: string } | null>(null)

  useEffect(() => {
    fetch(`${server}/api/settings/public`, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setLegal(d?.legal ?? null))
      .catch(() => setLegal(null))
  }, [server])

  const submit = async () => {
    setError(null)
    if (password !== confirm) return setError("Les deux mots de passe ne correspondent pas.")
    setBusy(true)
    try {
      await session.signUp(server, { email: email.trim(), username: username.trim(), password, acceptTerms, termsVersion: legal?.version, confirmAge })
    } catch (e) {
      // Refusals (taken name, weak password, closed sign-up) carry the server's own words.
      setError(explainSignInError(e))
    } finally {
      setBusy(false)
    }
  }

  // A server too old to say (no `legal`) asked for the terms as before.
  const askTerms = !legal || legal.consent
  const ready = email && username.length >= 3 && password.length >= 10 && confirm && confirmAge && (acceptTerms || !askTerms)

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: palette.paper }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 28, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable onPress={() => router.back()} hitSlop={10} style={{ flexDirection: "row", alignItems: "center", gap: 2, marginLeft: -6 }}>
          <ChevronLeft size={22} color={palette.teal} />
          <Text style={{ color: palette.teal, fontSize: 15, fontWeight: "700" }}>Connexion</Text>
        </Pressable>

        <View style={{ marginTop: 18, marginBottom: 22 }}>
          <Title style={{ fontSize: 52 }}>COMPTE</Title>
          <Text style={{ fontFamily: fonts.monoMedium, fontSize: 12, color: palette.sub, marginTop: 8, textAlign: "center" }}>{server.replace(/^https?:\/\//, "")}</Text>
        </View>

        <View style={{ gap: 6 }}>
          <Label>Email</Label>
          <Field value={email} onChangeText={setEmail} placeholder="toi@exemple.fr" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
          <Label style={{ marginTop: 8 }}>Nom d&apos;utilisateur</Label>
          <Field
            value={username}
            onChangeText={(v) => setUsername(v.toLowerCase().replace(/[^a-z0-9_.]/g, ""))}
            placeholder="corbeau.42"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={24}
            autoComplete="username"
          />
          <Text style={{ color: palette.sub, fontSize: 12, marginLeft: 12 }}>C&apos;est par ce nom que tes amis te trouveront.</Text>
          <Label style={{ marginTop: 8 }}>Mot de passe</Label>
          <Field value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" placeholder="10 caractères minimum" />
          <Label style={{ marginTop: 8 }}>Confirmer le mot de passe</Label>
          <Field value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" />

          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14 }}>
            <Text style={{ flex: 1, color: palette.ink, fontSize: 13 }}>J&apos;ai 18 ans ou plus. Muninn peut contenir des contenus réservés aux adultes.</Text>
            <Toggle value={confirmAge} onChange={setConfirmAge} />
          </View>
          {askTerms ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 }}>
              <Text style={{ flex: 1, color: palette.ink, fontSize: 13 }}>
                J&apos;accepte les{" "}
                <Text onPress={() => void Linking.openURL(`${server}/legal/cgu`)} style={{ color: palette.teal, fontWeight: "700" }}>
                  CGU
                </Text>
                , les{" "}
                <Text onPress={() => void Linking.openURL(`${server}/legal/cgv`)} style={{ color: palette.teal, fontWeight: "700" }}>
                  CGV
                </Text>{" "}
                et la{" "}
                <Text onPress={() => void Linking.openURL(`${server}/legal/confidentialite`)} style={{ color: palette.teal, fontWeight: "700" }}>
                  politique de confidentialité
                </Text>
                .
              </Text>
              <Toggle value={acceptTerms} onChange={setAcceptTerms} />
            </View>
          ) : null}

          {error ? <Text style={{ color: palette.coral, fontSize: 13, marginTop: 8 }}>{error}</Text> : null}
          <Button label={busy ? "Création…" : "Créer mon compte"} onPress={submit} disabled={busy || !ready} style={{ marginTop: 16 }} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
