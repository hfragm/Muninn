import { router } from "expo-router"
import { AtSign, Check, Share2, UserPlus, X } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Pressable, Share, View } from "react-native"
import { Avatar } from "@/components/Avatar"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Button, Field, Label, List, Muted } from "@/components/ui"
import { confirmDestructive } from "@/lib/confirm"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { fonts, inset, raised } from "@/lib/theme"
import type { PublicUser } from "@/lib/types"

type Person = PublicUser & { friendshipId: string }
interface Friends {
  friends: Person[]
  incoming: Person[]
  outgoing: Person[]
}

/**
 * Friends, as on the website: add someone by their exact handle, answer
 * requests, see your friends. Friends see friends-only profiles and lists,
 * and a list can be shared with them from its editor.
 */
export default function FriendsScreen() {
  const { palette } = usePrefs()
  const [data, setData] = useState<Friends | null>(null)
  const [handle, setHandle] = useState("")
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(() => {
    api<Friends>("/api/friends").then(setData).catch(() => setData({ friends: [], incoming: [], outgoing: [] }))
  }, [])
  useEffect(load, [load])

  // One's own handle, shown so it can be given to a friend (or found again).
  const [me, setMe] = useState<string | null>(null)
  useEffect(() => {
    api<{ username: string }>("/api/account").then((a) => setMe(a.username)).catch(() => {})
  }, [])

  const ask = async () => {
    if (!handle.trim()) return
    setBusy(true)
    setNote(null)
    try {
      const r = await api<{ status: string }>("/api/friends", { method: "POST", json: { username: handle.trim() } })
      setNote({ ok: true, text: r.status === "friends" ? "Vous êtes maintenant amis." : "Demande envoyée." })
      // A confirmation, not a state: it goes away on its own.
      setTimeout(() => setNote((n) => (n?.ok ? null : n)), 4000)
      setHandle("")
      load()
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Demande impossible." })
    } finally {
      setBusy(false)
    }
  }

  const act = async (p: Person, init: { method: string; json?: unknown }) => {
    await api(`/api/friends/${p.friendshipId}`, init).catch(() => {})
    load()
  }

  const person = (p: Person, actions: React.ReactNode) => (
    <View key={p.friendshipId} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 14 }}>
      <Pressable onPress={() => router.push(`/user/${p.username}`)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar src={p.avatar} name={p.displayName || p.username} size={40} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: "700", color: palette.ink }}>{p.displayName || p.username}</Text>
          <Text style={{ fontFamily: fonts.mono, fontSize: 11.5, color: palette.sub }}>@{p.username}</Text>
        </View>
      </Pressable>
      {actions}
    </View>
  )
  const round = (onPress: () => void, icon: React.ReactNode, label: string, filled?: boolean) => (
    <Pressable onPress={onPress} accessibilityLabel={label} hitSlop={6} style={[{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" }, filled ? { backgroundColor: palette.teal } : raised(palette, 0.5)]}>
      {icon}
    </Pressable>
  )

  return (
    <SubScreen title="Amis">
      {me ? (
        <View style={[{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 14 }, inset(palette)]}>
          <AtSign size={16} color={palette.sub} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 12, color: palette.sub }}>Ton nom d’utilisateur, à donner à tes amis</Text>
            <Text selectable numberOfLines={1} style={{ fontFamily: fonts.mono, fontSize: 15, fontWeight: "700", color: palette.ink }}>@{me}</Text>
          </View>
          <Pressable
            onPress={() => void Share.share({ message: `Ajoute-moi sur Muninn : @${me}` })}
            accessibilityLabel="Partager mon nom d'utilisateur"
            hitSlop={6}
            style={[{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" }, raised(palette, 0.5)]}
          >
            <Share2 size={16} color={palette.ink} />
          </Pressable>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <Field
          value={handle}
          onChangeText={(v) => {
            setHandle(v.toLowerCase().replace(/\s/g, ""))
            setNote(null)
          }}
          placeholder="nom d'utilisateur exact"
          autoCapitalize="none"
          autoCorrect={false}
          // Sending a friend request takes the button, never a stray Enter.
          returnKeyType="done"
          containerStyle={{ flex: 1 }}
          left={<Text style={{ fontFamily: fonts.mono, color: palette.sub }}>@</Text>}
        />
        <Button label="" icon={busy ? <ActivityIndicator color="#fff" /> : <UserPlus size={18} color="#fff" />} onPress={() => void ask()} disabled={busy || !handle} style={{ width: 52, paddingHorizontal: 0 }} />
      </View>
      {note ? <Text style={{ color: note.ok ? palette.teal : palette.coral, fontSize: 13, marginTop: 8, marginLeft: 6 }}>{note.text}</Text> : null}

      {!data ? (
        <ActivityIndicator color={palette.teal} style={{ marginTop: 30 }} />
      ) : (
        <>
          {data.incoming.length ? (
            <>
              <Label style={{ marginTop: 20 }}>Demandes reçues</Label>
              <List>
                {data.incoming.map((p) =>
                  person(
                    p,
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {round(() => void act(p, { method: "PATCH", json: { action: "accept" } }), <Check size={18} color="#fff" strokeWidth={2.6} />, "Accepter", true)}
                      {round(() => void act(p, { method: "PATCH", json: { action: "decline" } }), <X size={17} color={palette.sub} />, "Refuser")}
                    </View>
                  )
                )}
              </List>
            </>
          ) : null}

          <Label style={{ marginTop: 20 }}>Amis · {data.friends.length}</Label>
          {data.friends.length === 0 ? (
            <Muted style={{ fontSize: 13 }}>Pas encore d&apos;amis. Ajoute quelqu&apos;un par son nom d&apos;utilisateur.</Muted>
          ) : (
            <List>
              {data.friends.map((p) =>
                person(
                  p,
                  <Text
                    onPress={async () => {
                      if (await confirmDestructive(`Retirer ${p.displayName || p.username} ?`, "Les listes partagées entre vous se ferment.", "Retirer")) void act(p, { method: "DELETE" })
                    }}
                    style={{ fontSize: 13, fontWeight: "600", color: palette.sub }}
                  >
                    Retirer
                  </Text>
                )
              )}
            </List>
          )}

          {data.outgoing.length ? (
            <>
              <Label style={{ marginTop: 20 }}>Demandes envoyées</Label>
              <List>
                {data.outgoing.map((p) =>
                  person(
                    p,
                    <Text onPress={() => void act(p, { method: "DELETE" })} style={{ fontSize: 13, fontWeight: "600", color: palette.sub }}>
                      Annuler
                    </Text>
                  )
                )}
              </List>
            </>
          ) : null}
        </>
      )}
    </SubScreen>
  )
}
