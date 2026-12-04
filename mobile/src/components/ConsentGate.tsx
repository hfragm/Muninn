import { ShieldAlert } from "lucide-react-native"
import { useEffect, useState } from "react"
import { Modal, View } from "react-native"
import { Text } from "@/components/Text"
import { Button, Toggle } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api, useSession } from "@/lib/session"
import { raised } from "@/lib/theme"

/**
 * The 18+ notice, as on the website: shown once per account, over
 * everything, until answered. Muninn may hold content for adults only; the
 * server shows none of it until the account confirms being an adult, and the
 * notice asks whether to show it now (the switch stays in Plus afterwards).
 * Saying no signs out.
 */
export function ConsentGate() {
  const { palette, refreshSettings } = usePrefs()
  const session = useSession()
  const [state, setState] = useState<{ ageConfirmed: boolean } | null>(null)
  const [adult, setAdult] = useState(false)
  const [showNsfw, setShowNsfw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- signed out: forget the last account's consent
    if (!session.signedIn) return setState(null)
    api<{ needsConsent?: boolean; ageConfirmed?: boolean }>("/api/account")
      .then((a) => {
        if (a.needsConsent) {
          setState({ ageConfirmed: !!a.ageConfirmed })
          setAdult(!!a.ageConfirmed)
        } else setState(null)
      })
      .catch(() => {})
  }, [session.signedIn, session.email])

  if (!state) return null

  const answer = async () => {
    setBusy(true)
    setError(null)
    try {
      await api("/api/account/consent", { method: "POST", json: { adult: true, showNsfw } })
      await refreshSettings()
      setState(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={{ flex: 1, backgroundColor: "rgba(20,22,48,0.45)", justifyContent: "center", padding: 22 }}>
        <View style={[{ borderRadius: 28, padding: 22, backgroundColor: palette.paper }, raised(palette, 0.8)]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <ShieldAlert size={20} color={palette.coral} />
            <Text style={{ fontSize: 16, fontWeight: "800", color: palette.ink }}>Réservé aux personnes majeures</Text>
          </View>
          <Text style={{ fontSize: 14, lineHeight: 20, color: palette.ink, opacity: 0.8 }}>
            Muninn peut contenir des contenus pour adultes (NSFW), enregistrés par toi. Ils restent masqués tant que tu n&apos;as pas confirmé ta majorité,
            et tu choisis ensuite de les afficher ou non. Ce réglage se change à tout moment dans Plus.
          </Text>

          {!state.ageConfirmed ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 18 }}>
              <Text style={{ flex: 1, fontSize: 14, color: palette.ink }}>J&apos;ai 18 ans ou plus</Text>
              <Toggle value={adult} onChange={(v) => {
                setAdult(v)
                if (!v) setShowNsfw(false)
              }} />
            </View>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, opacity: adult ? 1 : 0.4 }}>
            <Text style={{ flex: 1, fontSize: 14, color: palette.ink }}>Afficher le contenu sensible</Text>
            <Toggle value={showNsfw && adult} onChange={setShowNsfw} disabled={!adult} color={palette.coral} />
          </View>

          {error ? <Text style={{ color: palette.coral, fontSize: 13, marginTop: 10 }}>{error}</Text> : null}
          <Button label={busy ? "…" : "Continuer"} onPress={() => void answer()} disabled={!adult || busy} style={{ marginTop: 20 }} />
          {!state.ageConfirmed ? (
            <Button label="J'ai moins de 18 ans" kind="link" onPress={() => void session.signOut()} style={{ marginTop: 4, height: 40 }} />
          ) : null}
        </View>
      </View>
    </Modal>
  )
}
