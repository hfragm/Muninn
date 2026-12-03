import { ShieldAlert } from "lucide-react-native"
import { useState } from "react"
import { TextInput, View } from "react-native"
import { Text } from "@/components/Text"
import { Button } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api, ApiError } from "@/lib/session"
import { alpha, inset, raised } from "@/lib/theme"

/** What the server answers a suspended or banned account at sign-in (403, code « restricted »). */
export interface Standing {
  kind: "suspended" | "banned"
  until: string | null
  reason: string | null
  appealable: boolean
  appealedAt: string | null
  message: string
}

/** The decision behind a refused sign-in, or null for any other failure. */
export function restrictionOf(e: unknown): Standing | null {
  if (!(e instanceof ApiError) || e.status !== 403) return null
  const body = e.body as (Standing & { code?: string; error?: string }) | null
  if (body?.code !== "restricted") return null
  return { kind: body.kind, until: body.until, reason: body.reason, appealable: !!body.appealable, appealedAt: body.appealedAt, message: body.error ?? body.message }
}

/**
 * The sign-in screen of a suspended or banned account, as on the website:
 * the decision, its written reasons, the end of a suspension, and
 * « Contester » (once), sent with the credentials just typed since the
 * account has no session (/api/account/standing).
 */
export function RestrictedNotice({ standing, email, password, onBack }: { standing: Standing; email: string; password: string; onBack: () => void }) {
  const { palette } = usePrefs()
  const [writing, setWriting] = useState(false)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(!!standing.appealedAt)

  const contest = async () => {
    setBusy(true)
    setError(null)
    try {
      await api("/api/account/standing", { method: "POST", json: { email, password, appeal: message } })
      setSent(true)
      setWriting(false)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Envoi impossible, réessaie.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={[{ borderRadius: 26, padding: 20, gap: 12 }, raised(palette, 0.7)]} accessibilityRole="alert">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <ShieldAlert size={19} color={palette.coral} />
        <Text style={{ fontSize: 16, fontWeight: "800", color: palette.ink }}>{standing.kind === "banned" ? "Compte banni" : "Compte suspendu"}</Text>
      </View>
      <Text style={{ fontSize: 14, color: palette.ink }}>{standing.message}</Text>
      {standing.reason ? (
        <>
          <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.sub }}>Motif de la décision</Text>
          <View style={[{ borderRadius: 16, padding: 12 }, inset(palette)]}>
            <Text style={{ fontSize: 14, lineHeight: 20, color: alpha(palette.ink, 0.85) }}>{standing.reason}</Text>
          </View>
        </>
      ) : null}
      {standing.kind === "suspended" ? <Text style={{ fontSize: 12.5, color: palette.sub }}>Tu pourras te reconnecter à cette date.</Text> : null}
      {sent ? (
        <Text style={{ fontSize: 14, fontWeight: "800", color: palette.teal }}>Ta contestation a été envoyée : elle sera examinée par la modération.</Text>
      ) : standing.appealable && writing ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.sub }}>Pourquoi contestes-tu cette décision ?</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={1000}
            accessibilityLabel="Ta contestation"
            style={[{ minHeight: 100, borderRadius: 16, padding: 12, fontSize: 14, color: palette.ink, textAlignVertical: "top" }, inset(palette)]}
          />
          {error ? <Text style={{ color: palette.coral, fontSize: 13 }}>{error}</Text> : null}
          <Button label={busy ? "Envoi…" : "Envoyer ma contestation"} onPress={() => void contest()} disabled={busy || message.trim().length < 5} />
        </View>
      ) : standing.appealable ? (
        <Button label="Contester" kind="ghost" onPress={() => setWriting(true)} />
      ) : null}
      <Button label="Retour" kind="link" onPress={onBack} style={{ height: 40 }} />
    </View>
  )
}
