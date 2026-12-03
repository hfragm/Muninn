import { Image } from "expo-image"
import { Cloud } from "lucide-react-native"
import { router } from "expo-router"
import { useState } from "react"
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Button, Field, Label, Title } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { RestrictedNotice, restrictionOf, type Standing } from "@/components/RestrictedNotice"
import { DEFAULT_SERVER, explainSignInError, normalizeServer, useSession } from "@/lib/session"
import { fonts } from "@/lib/theme"

/**
 * Same account as the website. The hosted server (muninn.asgard-ht.eu) is the
 * default; « Changer de serveur » reveals the field for a self-hosted one.
 */
export default function Login() {
  const session = useSession()
  const { palette, isDark } = usePrefs()
  const insets = useSafeAreaInsets()
  const [server, setServer] = useState(session.server)
  const [editServer, setEditServer] = useState(normalizeServer(session.server) !== DEFAULT_SERVER)
  const [email, setEmail] = useState(session.email)
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Suspended or banned: the decision instead of the form.
  const [standing, setStanding] = useState<Standing | null>(null)
  // « Mot de passe oublié ? »: null closed, else the server's support address (hosted) or none.
  const [forgot, setForgot] = useState<{ support: string | null } | null>(null)

  const toggleForgot = async () => {
    if (forgot) return setForgot(null)
    let support: string | null = null
    try {
      const res = await fetch(`${normalizeServer(server)}/api/settings/public`)
      const data = (await res.json()) as { support?: unknown }
      if (typeof data.support === "string") support = data.support
    } catch {
      // Unreachable or older server: the administrator is still the way.
    }
    setForgot({ support })
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await session.signIn(server, email.trim(), password)
    } catch (e) {
      const restricted = restrictionOf(e)
      if (restricted) setStanding(restricted)
      else setError(explainSignInError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: palette.paper }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 28, paddingTop: insets.top, paddingBottom: insets.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 24 }}>
          {/* The redesign's paper-cut raven, pre-rendered: its SVG filters
              (morphology, lips, inner shadows) are beyond react-native-svg. */}
          <Image
            // Two prints: the dark one recoloured to the dark titles' strata.
            source={isDark ? require("../../assets/images/raven-paper-dark.png") : require("../../assets/images/raven-paper.png")}
            style={{ width: 190, height: 152 }}
            contentFit="contain"
            accessibilityLabel="Muninn : corbeau découpé dans le papier"
          />
          <Title style={{ fontSize: 84, marginTop: 18 }}>MUNINN</Title>
          <Text style={{ fontFamily: fonts.monoMedium, fontSize: 12, letterSpacing: 4.5, color: palette.sub, marginTop: 10, textAlign: "center" }}>
            TA MÉMOIRE VISUELLE
          </Text>
        </View>

        {standing ? (
          <RestrictedNotice standing={standing} email={email.trim()} password={password} onBack={() => setStanding(null)} />
        ) : (
        <View style={{ gap: 6 }}>
          {editServer ? (
            <>
              <Label>Serveur</Label>
              <Field
                value={server}
                onChangeText={setServer}
                placeholder="muninn.mondomaine.fr"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                left={<Cloud size={16} color={palette.sub} />}
              />
              <Pressable onPress={() => { setServer(DEFAULT_SERVER); setEditServer(false) }} hitSlop={8} style={{ alignSelf: "flex-start", marginLeft: 12, marginTop: 2 }}>
                <Text style={{ color: palette.teal, fontSize: 13, fontWeight: "700" }}>Revenir au serveur Muninn</Text>
              </Pressable>
            </>
          ) : (
            <Pressable onPress={() => setEditServer(true)} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "center", marginBottom: 6 }}>
              <Cloud size={14} color={palette.sub} />
              <Text style={{ fontFamily: fonts.monoMedium, fontSize: 12, color: palette.sub }}>{DEFAULT_SERVER.replace("https://", "")}</Text>
              <Text style={{ color: palette.teal, fontSize: 13, fontWeight: "700" }}> · Changer</Text>
            </Pressable>
          )}
          <Label style={{ marginTop: 8 }}>Email</Label>
          <Field value={email} onChangeText={setEmail} placeholder="toi@exemple.fr" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
          <Label style={{ marginTop: 8 }}>Mot de passe</Label>
          <Field value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" onSubmitEditing={submit} returnKeyType="go" />
          {error ? <Text style={{ color: palette.coral, fontSize: 13, marginTop: 6 }}>{error}</Text> : null}
          <Pressable onPress={() => void toggleForgot()} hitSlop={8} accessibilityRole="button" style={{ alignSelf: "flex-start", marginLeft: 12, marginTop: 6 }}>
            <Text style={{ color: palette.teal, fontSize: 13, fontWeight: "700" }}>Mot de passe oublié ?</Text>
          </Pressable>
          {forgot ? (
            // Muninn sends no e-mail: the way back is a person.
            <Text style={{ color: palette.sub, fontSize: 13, lineHeight: 19, marginTop: 6, marginHorizontal: 12 }}>
              {forgot.support ? (
                <>
                  Muninn n&apos;envoie pas d&apos;e-mail. Écris au support depuis l&apos;adresse de ton compte :{" "}
                  <Text style={{ color: palette.teal, fontWeight: "700" }} onPress={() => void Linking.openURL(`mailto:${forgot.support}?subject=${encodeURIComponent("Mot de passe oublié")}`)}>
                    {forgot.support}
                  </Text>
                  . On te donnera un mot de passe temporaire, que tu remplaceras à la connexion.
                </>
              ) : (
                "Muninn n'envoie pas d'e-mail. Demande à l'administrateur de ton serveur : il peut te définir un mot de passe temporaire depuis le site (page Modération), que tu remplaceras à la connexion."
              )}
            </Text>
          ) : null}
          <Button label={busy ? "Connexion…" : "Se connecter"} onPress={submit} disabled={busy || !server || !email || !password} style={{ marginTop: 14 }} />
          <Pressable onPress={() => router.push({ pathname: "/register", params: { server } })} hitSlop={8} style={{ alignSelf: "center", marginTop: 14 }}>
            <Text style={{ color: palette.sub, fontSize: 14 }}>
              Pas encore de compte ? <Text style={{ color: palette.teal, fontWeight: "800" }}>Créer un compte</Text>
            </Text>
          </Pressable>
        </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
