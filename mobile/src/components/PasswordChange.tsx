import { useState } from "react"
import { View } from "react-native"
import { Text } from "@/components/Text"
import { Button, Field, Label, Muted } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api, useSession } from "@/lib/session"

/** Same rule as the server (lib/accounts.ts validatePassword), checked here first. */
const MIN = 10

/**
 * The password form, as on the website: the current one, the new one twice.
 * The server signs out every session and token, this one included, and
 * answers with a new token, which the app keeps: the phone stays signed in.
 */
export function PasswordForm({
  currentLabel = "Mot de passe actuel",
  submitLabel = "Changer le mot de passe",
  onDone,
}: {
  currentLabel?: string
  submitLabel?: string
  onDone: () => void
}) {
  const { palette } = usePrefs()
  const session = useSession()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mismatch = confirm.length > 0 && next !== confirm

  const submit = async () => {
    if (next !== confirm) return setError("Les deux nouveaux mots de passe ne correspondent pas.")
    if (next.length < MIN) return setError(`Mot de passe : ${MIN} caractères minimum.`)
    setBusy(true)
    setError(null)
    try {
      const answer = await api<{ changed: boolean; token?: string }>("/api/account/password", {
        method: "POST",
        json: { currentPassword: current, newPassword: next },
      })
      if (answer.token) await session.adoptToken(answer.token)
      else await session.signOut()
      setCurrent("")
      setNext("")
      setConfirm("")
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Changement impossible.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ gap: 6 }}>
      <Label>{currentLabel}</Label>
      <Field value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" autoCapitalize="none" accessibilityLabel={currentLabel} />
      <Label style={{ marginTop: 6 }}>Nouveau mot de passe</Label>
      <Field value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" autoCapitalize="none" maxLength={200} accessibilityLabel="Nouveau mot de passe" />
      <Label style={{ marginTop: 6 }}>Confirme le nouveau mot de passe</Label>
      <Field value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" autoCapitalize="none" accessibilityLabel="Confirme le nouveau mot de passe" />
      {mismatch ? (
        <Text style={{ color: palette.coral, fontSize: 12, marginLeft: 8 }}>Les deux nouveaux mots de passe ne correspondent pas.</Text>
      ) : (
        <Muted style={{ fontSize: 12, marginLeft: 8 }}>{`${MIN} caractères minimum. Une phrase de plusieurs mots fait très bien l'affaire.`}</Muted>
      )}
      {error ? <Text style={{ color: palette.coral, fontSize: 13, marginTop: 4 }}>{error}</Text> : null}
      <Button label={busy ? "…" : submitLabel} onPress={() => void submit()} disabled={busy || !current || !next || !confirm} style={{ marginTop: 8 }} />
    </View>
  )
}

/**
 * Compte → Mot de passe. Changing it signs out the website, the extension
 * and any other phone; this one stays signed in.
 */
export function PasswordChange() {
  const { palette } = usePrefs()
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(false)
  return (
    <View style={{ marginTop: 18 }}>
      <Label>Mot de passe</Label>
      <Muted style={{ fontSize: 12, marginLeft: 8, marginBottom: 8 }}>
        Le changer déconnecte le site, l&apos;extension et tes autres appareils. Ce téléphone reste connecté.
      </Muted>
      {open ? (
        <>
          <PasswordForm
            onDone={() => {
              setOpen(false)
              setDone(true)
            }}
          />
          <Button label="Annuler" kind="link" onPress={() => setOpen(false)} style={{ height: 38 }} />
        </>
      ) : (
        <Button label="Changer mon mot de passe" kind="link" onPress={() => { setOpen(true); setDone(false) }} style={{ alignSelf: "flex-start", height: 38 }} />
      )}
      {done ? <Text style={{ color: palette.teal, fontSize: 13, marginTop: 4, marginLeft: 8 }}>Mot de passe changé. Tes autres sessions sont déconnectées.</Text> : null}
    </View>
  )
}
