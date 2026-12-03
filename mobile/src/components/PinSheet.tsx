import { useEffect, useState } from "react"
import { Modal, Pressable, View } from "react-native"
import { Text } from "@/components/Text"
import { Button, Field } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { raised } from "@/lib/theme"

interface Request {
  title: string
  /** Resolves to null when the code was accepted, or to the server's message. */
  submit: (pin: string) => Promise<string | null>
  resolve: (ok: boolean) => void
}

let show: ((r: Request) => void) | null = null

/**
 * Asks for the account's code (the server's lib/nsfw-lock.ts) in the app's
 * own look. Resolves true once `submit` accepted it, false when dismissed.
 * Needs <PinHost/> mounted once, inside PrefsProvider.
 */
export function askPinCode(title: string, submit: (pin: string) => Promise<string | null>): Promise<boolean> {
  return new Promise((resolve) => {
    if (!show) return resolve(false)
    show({ title, submit, resolve })
  })
}

export function PinHost() {
  const { palette } = usePrefs()
  const [current, setCurrent] = useState<Request | null>(null)
  const [pin, setPin] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    show = (r) => {
      setPin("")
      setError("")
      setCurrent(r)
    }
    return () => {
      show = null
    }
  }, [])

  if (!current) return null
  const close = (ok: boolean) => {
    current.resolve(ok)
    setCurrent(null)
    setPin("")
    setError("")
  }
  const send = async () => {
    if (!/^\d{4,6}$/.test(pin)) {
      setError("Le code fait 4 à 6 chiffres.")
      return
    }
    setBusy(true)
    const refused = await current.submit(pin)
    setBusy(false)
    if (refused) {
      setError(refused)
      setPin("")
      return
    }
    close(true)
  }

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => close(false)}>
      <Pressable accessibilityLabel="Fermer" onPress={() => close(false)} style={{ flex: 1, backgroundColor: "rgba(20,21,15,0.42)", alignItems: "center", justifyContent: "center", padding: 28 }}>
        <Pressable accessible={false} onPress={() => {}} style={[{ width: "100%", maxWidth: 380, borderRadius: 28, padding: 22, backgroundColor: palette.paper }, raised(palette, 1)]}>
          <Text accessibilityRole="header" style={{ fontSize: 18, fontWeight: "800", color: palette.ink, textAlign: "center" }}>
            {current.title}
          </Text>
          <Field
            autoFocus
            value={pin}
            onChangeText={(t) => setPin(t.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            accessibilityLabel="Code"
            onSubmitEditing={() => void send()}
            containerStyle={{ marginTop: 16 }}
            style={{ textAlign: "center", fontSize: 24, letterSpacing: 10 }}
          />
          {error ? (
            <Text accessibilityRole="alert" style={{ color: palette.coral, fontSize: 13.5, marginTop: 10, textAlign: "center" }}>
              {error}
            </Text>
          ) : null}
          <Text style={{ color: palette.sub, fontSize: 12, marginTop: 10, textAlign: "center" }}>
            Code oublié ? Redéfinis-le avec ton mot de passe (Plus → Protection NSFW).
          </Text>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 18 }}>
            <Button label="Annuler" kind="ghost" onPress={() => close(false)} style={{ flex: 1 }} />
            <Button label="Déverrouiller" onPress={() => void send()} disabled={busy || pin.length < 4} style={{ flex: 1 }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  )
}
