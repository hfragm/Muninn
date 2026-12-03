import { AlertTriangle, Check } from "lucide-react-native"
import { useEffect, useState } from "react"
import { ActivityIndicator, Pressable, View } from "react-native"
import { Avatar } from "@/components/Avatar"
import { notice, toast } from "@/components/Dialog"
import { Sheet } from "@/components/Sheet"
import { Text } from "@/components/Text"
import { Field, Muted, Toggle } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { alpha, fonts, inset, raised } from "@/lib/theme"
import type { PublicUser } from "@/lib/types"

const MESSAGE_MAX = 280

/**
 * « Partager à des amis », as on the website: one or more friends, a short
 * word if you like. They get a live view of the plume in their « Reçues »,
 * never its notes, tags or collections. A sensitive plume asks for « Partager
 * quand même » first (the server insists on it too).
 */
export function ShareSheet({ bookmarkId, visible, onClose }: { bookmarkId: string; visible: boolean; onClose: () => void }) {
  const { palette } = usePrefs()
  const [friends, setFriends] = useState<PublicUser[] | null>(null)
  const [info, setInfo] = useState<{ sensitive: boolean; sharedWith: string[] } | null>(null)
  const [chosen, setChosen] = useState<string[]>([])
  const [message, setMessage] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    Promise.all([api<{ friends: PublicUser[] }>("/api/friends"), api<{ sensitive: boolean; sharedWith: PublicUser[] }>(`/api/bookmarks/${bookmarkId}/share`)])
      .then(([f, s]) => {
        if (cancelled) return
        setFriends(f.friends ?? [])
        setInfo({ sensitive: s.sensitive, sharedWith: s.sharedWith.map((u) => u.id) })
      })
      .catch(() => !cancelled && setFriends([]))
    return () => {
      cancelled = true
    }
  }, [visible, bookmarkId])

  const close = () => {
    setChosen([])
    setMessage("")
    setConfirmed(false)
    onClose()
  }
  const blocked = !chosen.length || sending || (!!info?.sensitive && !confirmed)

  const send = async () => {
    if (blocked) return
    setSending(true)
    try {
      await api(`/api/bookmarks/${bookmarkId}/share`, {
        method: "POST",
        json: { recipientIds: chosen, message: message.trim() || undefined, confirmSensitive: confirmed || undefined },
      })
      toast(chosen.length > 1 ? `Plume partagée avec ${chosen.length} amis` : "Plume partagée")
      close()
    } catch (e) {
      void notice("Partage impossible", e instanceof Error ? e.message : undefined)
    } finally {
      setSending(false)
    }
  }

  return (
    <Sheet visible={visible} title="Partager" action={sending ? "Envoi…" : "Envoyer"} actionDisabled={blocked} onAction={() => void send()} onClose={close}>
      <View style={{ paddingHorizontal: 18, gap: 12 }}>
        <Muted style={{ fontSize: 12.5, lineHeight: 17 }}>Tes amis la verront dans « Reçues », à jour si tu la modifies. Tes notes, tags et collections restent à toi.</Muted>
        {info?.sensitive ? (
          <View style={{ borderRadius: 18, padding: 12, gap: 6, backgroundColor: alpha(palette.coral, 0.1), borderWidth: 1, borderColor: alpha(palette.coral, 0.3) }}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <AlertTriangle size={16} color={palette.coral} />
              <Text style={{ flex: 1, fontSize: 13.5, fontWeight: "700", color: palette.coral }}>Cette plume est marquée sensible (NSFW).</Text>
            </View>
            <Text style={{ fontSize: 12.5, color: alpha(palette.ink, 0.75) }}>Chez tes amis, elle sera masquée, voilée ou visible selon leurs propres réglages.</Text>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 }}>
              <Text style={{ fontSize: 13.5, fontWeight: "700", color: palette.ink }}>Partager quand même</Text>
              <Toggle value={confirmed} onChange={setConfirmed} color={palette.coral} />
            </View>
          </View>
        ) : null}
        {friends === null ? (
          <ActivityIndicator color={palette.teal} />
        ) : friends.length === 0 ? (
          <Muted>Pas encore d&apos;amis. Ajoute quelqu&apos;un dans Amis pour lui partager tes plumes.</Muted>
        ) : (
          <View style={[{ borderRadius: 20, padding: 4 }, raised(palette, 0.6)]}>
            {friends.map((f, i) => {
              const on = chosen.includes(f.id)
              return (
                <Pressable
                  key={f.id}
                  onPress={() => setChosen((c) => (c.includes(f.id) ? c.filter((x) => x !== f.id) : [...c, f.id]))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={f.displayName || f.username}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderTopWidth: i ? 1 : 0, borderTopColor: alpha(palette.sub, 0.12) }}
                >
                  <Avatar src={f.avatar} name={f.displayName || f.username} size={34} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: "700", color: palette.ink }}>{f.displayName || f.username}</Text>
                    <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: palette.sub }}>
                      @{f.username}
                      {info?.sharedWith.includes(f.id) ? " · déjà partagée" : ""}
                    </Text>
                  </View>
                  <View style={[{ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" }, on ? { backgroundColor: palette.teal } : inset(palette)]}>
                    {on ? <Check size={15} color="#fff" strokeWidth={3} /> : null}
                  </View>
                </Pressable>
              )
            })}
          </View>
        )}
        {friends?.length ? (
          <Field value={message} onChangeText={(v) => setMessage(v.slice(0, MESSAGE_MAX))} placeholder="Un petit mot (facultatif)" multiline accessibilityLabel="Un petit mot" style={{ minHeight: 56, textAlignVertical: "top" }} />
        ) : null}
      </View>
    </Sheet>
  )
}
