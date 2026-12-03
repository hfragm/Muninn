import { Check } from "lucide-react-native"
import { useState } from "react"
import { Pressable, TextInput, View } from "react-native"
import { notice, toast } from "@/components/Dialog"
import { Sheet } from "@/components/Sheet"
import { Text } from "@/components/Text"
import { Muted, Toggle } from "@/components/ui"
import { DETAILS_MAX, REPORT_REASONS, type ReportReason } from "@/lib/moderation"
import { usePrefs } from "@/lib/prefs"
import { api, ApiError } from "@/lib/session"
import { alpha, inset } from "@/lib/theme"

/**
 * « Signaler », as on the website: a reason from the short list, a few
 * words if wanted, sent to the moderators. Offers to block the account as
 * well when there is one. The server checks the reporter sees what they
 * report; only the website's moderation page decides.
 */
export function ReportSheet({
  target,
  onClose,
  onBlocked,
}: {
  /** What to report; null keeps the sheet closed. */
  target: { type: "share" | "profile" | "list"; id: string; what: string; block?: { userId: string; name: string } } | null
  onClose: () => void
  onBlocked?: () => void
}) {
  const { palette } = usePrefs()
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState("")
  const [alsoBlock, setAlsoBlock] = useState(false)
  const [busy, setBusy] = useState(false)

  const close = () => {
    setReason(null)
    setDetails("")
    setAlsoBlock(false)
    onClose()
  }

  const send = async () => {
    if (!target || !reason || busy) return
    setBusy(true)
    try {
      const answer = await api<{ updated?: boolean }>("/api/reports", {
        method: "POST",
        json: { targetType: target.type, targetId: target.id, reason, details: details.trim() || undefined },
      })
      if (alsoBlock && target.block) {
        await api("/api/blocks", { method: "POST", json: { userId: target.block.userId } })
        onBlocked?.()
      }
      toast(answer?.updated ? "Signalement mis à jour. Merci." : "Signalement envoyé. Merci.")
      close()
    } catch (e) {
      void notice("Signalement non envoyé", e instanceof ApiError ? e.message : "Vérifie la connexion et réessaie.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet visible={!!target} title={target ? `Signaler ${target.what}` : "Signaler"} action={busy ? "…" : "Envoyer"} actionDisabled={!reason || busy} onAction={() => void send()} onClose={close}>
      <Muted style={{ fontSize: 12.5, marginBottom: 8 }}>
        Ton signalement est lu par la modération ; la personne concernée ne sait pas qui l&apos;a fait. Tu seras prévenu de la suite.
      </Muted>
      {REPORT_REASONS.map((r) => (
        <Pressable
          key={r.key}
          onPress={() => setReason(r.key)}
          accessibilityRole="radio"
          accessibilityState={{ checked: reason === r.key }}
          style={[{ minHeight: 46, borderRadius: 16, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10 }, reason === r.key ? inset(palette) : null]}
        >
          <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: reason === r.key ? palette.coral : alpha(palette.ink, 0.3), alignItems: "center", justifyContent: "center" }}>
            {reason === r.key ? <Check size={12} color={palette.coral} strokeWidth={3} /> : null}
          </View>
          <Text style={{ flex: 1, fontSize: 14.5, color: palette.ink }}>{r.label}</Text>
        </Pressable>
      ))}
      <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.sub, marginTop: 12, marginLeft: 4 }}>Précision (facultatif)</Text>
      <TextInput
        value={details}
        onChangeText={(v) => setDetails(v.slice(0, DETAILS_MAX))}
        multiline
        maxLength={DETAILS_MAX}
        placeholderTextColor={palette.sub}
        accessibilityLabel="Précision"
        style={[{ minHeight: 90, borderRadius: 16, padding: 12, fontSize: 14, color: palette.ink, textAlignVertical: "top", marginTop: 6 }, inset(palette)]}
      />
      <Text style={{ alignSelf: "flex-end", fontSize: 11, color: palette.sub, marginTop: 4 }}>
        {details.length} / {DETAILS_MAX}
      </Text>
      {target?.block ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8, marginBottom: 8 }}>
          <Text style={{ flex: 1, fontSize: 14, color: palette.ink }}>Bloquer aussi {target.block.name}</Text>
          <Toggle value={alsoBlock} onChange={setAlsoBlock} color={palette.coral} />
        </View>
      ) : null}
    </Sheet>
  )
}
