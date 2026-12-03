import { router, useLocalSearchParams } from "expo-router"
import { Lock, ShieldAlert } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Pressable, TextInput, View } from "react-native"
import { notice } from "@/components/Dialog"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Button, Muted } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api, ApiError } from "@/lib/session"
import { alpha, fonts, inset, raised } from "@/lib/theme"

interface Decision {
  id: string
  label: string
  headline: string
  targetType: "share" | "list" | "profile" | "account"
  targetId: string | null
  reason: string
  until: string | null
  at: string
  appealable: boolean
  appealedAt: string | null
  appealMessage: string | null
  appealPending: boolean
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })

/**
 * A moderation decision about my content or my account, as on the website:
 * the measure, its written reasons, and « Contester » (once).
 */
export default function DecisionScreen() {
  const { palette } = usePrefs()
  const { id } = useLocalSearchParams<{ id: string }>()
  const [decision, setDecision] = useState<Decision | null>(null)
  const [missing, setMissing] = useState(false)
  const [writing, setWriting] = useState(false)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    api<Decision>(`/api/decisions/${id}`)
      .then(setDecision)
      .catch(() => setMissing(true))
  }, [id])
  useEffect(load, [load])

  const contest = async () => {
    setBusy(true)
    try {
      await api(`/api/decisions/${id}/appeal`, { method: "POST", json: { message } })
      setWriting(false)
      load()
    } catch (e) {
      void notice("Contestation non envoyée", e instanceof ApiError ? e.message : "Vérifie la connexion et réessaie.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <SubScreen title="Décision">
      {missing ? (
        <View style={[{ borderRadius: 26, padding: 26, alignItems: "center", gap: 10 }, raised(palette, 0.7)]}>
          <Lock size={22} color={palette.sub} />
          <Muted style={{ textAlign: "center" }}>Cette décision n&apos;existe pas ou ne te concerne pas.</Muted>
        </View>
      ) : !decision ? (
        <ActivityIndicator color={palette.teal} style={{ marginTop: 30 }} />
      ) : (
        <View style={[{ borderRadius: 26, padding: 20, gap: 12 }, raised(palette, 0.7)]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ShieldAlert size={17} color={palette.coral} />
            <Text style={{ fontFamily: fonts.monoMedium, fontSize: 10.5, letterSpacing: 1.2, color: palette.sub }}>
              DÉCISION DE MODÉRATION · {longDate(decision.at).toUpperCase()}
            </Text>
          </View>
          <Text style={{ fontSize: 19, fontWeight: "800", color: palette.ink }}>{decision.headline}</Text>
          <Text style={{ fontSize: 13.5, color: palette.sub }}>
            Mesure : <Text style={{ fontWeight: "800", color: palette.ink }}>{decision.label}</Text>
            {decision.until ? ` jusqu'au ${longDate(decision.until)}` : ""}
          </Text>
          <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.sub }}>Motifs</Text>
          <View style={[{ borderRadius: 16, padding: 12 }, inset(palette)]}>
            <Text style={{ fontSize: 14, lineHeight: 20, color: alpha(palette.ink, 0.85) }}>{decision.reason}</Text>
          </View>
          {decision.targetType === "list" && decision.targetId ? (
            <Pressable onPress={() => router.push(`/list/${decision.targetId}`)} accessibilityRole="link">
              <Text style={{ fontSize: 14, fontWeight: "800", color: palette.teal }}>Ouvrir la liste</Text>
            </Pressable>
          ) : null}

          {decision.appealedAt ? (
            <View style={[{ borderRadius: 16, padding: 12, gap: 4 }, inset(palette)]}>
              <Text style={{ fontSize: 13.5, fontWeight: "800", color: palette.ink }}>
                {decision.appealPending ? "Contestation en cours d'examen" : "Contestation examinée"} (envoyée le {longDate(decision.appealedAt)})
              </Text>
              {decision.appealMessage ? <Text style={{ fontSize: 13, color: alpha(palette.ink, 0.75) }}>« {decision.appealMessage} »</Text> : null}
            </View>
          ) : decision.appealable && writing ? (
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.sub }}>Pourquoi contestes-tu cette décision ?</Text>
              <TextInput
                value={message}
                onChangeText={setMessage}
                multiline
                maxLength={1000}
                accessibilityLabel="Ta contestation"
                style={[{ minHeight: 110, borderRadius: 16, padding: 12, fontSize: 14, color: palette.ink, textAlignVertical: "top" }, inset(palette)]}
              />
              <Button label={busy ? "Envoi…" : "Envoyer ma contestation"} onPress={() => void contest()} disabled={busy || message.trim().length < 5} />
              <Button label="Annuler" kind="link" onPress={() => setWriting(false)} style={{ height: 40 }} />
            </View>
          ) : decision.appealable ? (
            <View style={{ gap: 6 }}>
              <Button label="Contester" kind="ghost" onPress={() => setWriting(true)} />
              <Muted style={{ fontSize: 12 }}>Une personne réexaminera la décision. Tu peux contester une fois.</Muted>
            </View>
          ) : null}
        </View>
      )}
    </SubScreen>
  )
}
