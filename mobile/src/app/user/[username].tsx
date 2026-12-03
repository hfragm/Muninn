import { router, useLocalSearchParams } from "expo-router"
import { Ban, Flag, Lock, Pencil, UserPlus } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Pressable, View } from "react-native"
import { Avatar } from "@/components/Avatar"
import { notice, toast } from "@/components/Dialog"
import { ModerationNotice } from "@/components/ModerationNotice"
import { ReportSheet } from "@/components/ReportSheet"
import { confirmDestructive } from "@/lib/confirm"
import type { Moderation } from "@/lib/moderation"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Button, Label, List, Muted, Row } from "@/components/ui"
import { ListIcon } from "@/lib/listLook"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { fonts, raised } from "@/lib/theme"

interface Profile {
  username: string
  displayName: string | null
  bio: string | null
  avatar: string | null
  createdAt: string
  profileVisibility?: "private" | "friends" | "public"
  self: boolean
  relation: "self" | "friends" | "outgoing" | "incoming" | "none"
  friendshipId: string | null
  /** To the owner: the decision that hid the profile from others. */
  moderation?: Moderation | null
}

interface ProfileList {
  color?: string | null
  id: string
  name: string
  icon: string | null
  visibility: "friends" | "public"
  /** On my own profile: hidden from others by a moderator. */
  hidden?: boolean
  todo: number
}

const SEEN_BY = { private: "Visible par toi seul", friends: "Visible par tes amis", public: "Visible par les personnes connectées" }

/** Someone's profile, as on the website: photo, name, handle and bio. */
export default function ProfileScreen() {
  const { palette } = usePrefs()
  const { username } = useLocalSearchParams<{ username: string }>()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [missing, setMissing] = useState(false)
  const [lists, setLists] = useState<ProfileList[]>([])
  const [reporting, setReporting] = useState(false)

  const load = useCallback(() => {
    api<Profile>(`/api/users/${encodeURIComponent(username)}`)
      .then(setProfile)
      .catch(() => setMissing(true))
    api<ProfileList[]>(`/api/users/${encodeURIComponent(username)}/lists`)
      .then((d) => setLists(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [username])
  useEffect(load, [load])

  const befriend = async () => {
    if (!profile) return
    if (profile.relation === "incoming" && profile.friendshipId) await api(`/api/friends/${profile.friendshipId}`, { method: "PATCH", json: { action: "accept" } }).catch(() => {})
    else await api("/api/friends", { method: "POST", json: { username: profile.username } }).catch(() => {})
    load()
  }

  const block = async () => {
    if (!profile) return
    const name = profile.displayName || `@${profile.username}`
    const ok = await confirmDestructive(
      `Bloquer ${name} ?`,
      "Vous ne verrez plus le profil ni les listes l'un de l'autre, et vous ne pourrez plus vous demander en ami ni vous partager de plume. Une amitié prend fin. Ce compte n'en est pas informé.",
      "Bloquer"
    )
    if (!ok) return
    try {
      await api("/api/blocks", { method: "POST", json: { username: profile.username } })
      toast(`${name} est bloqué·e`)
      router.back()
    } catch {
      void notice("Blocage impossible", "Vérifie la connexion et réessaie.")
    }
  }

  return (
    <SubScreen title="Profil">
      {missing ? (
        <View style={[{ borderRadius: 26, padding: 26, alignItems: "center", gap: 10, marginTop: 8 }, raised(palette, 0.7)]}>
          <Lock size={22} color={palette.sub} />
          <Muted style={{ textAlign: "center" }}>Ce profil n&apos;existe pas ou n&apos;est pas visible.</Muted>
        </View>
      ) : !profile ? (
        <ActivityIndicator color={palette.teal} style={{ marginTop: 30 }} />
      ) : (
        <View style={[{ borderRadius: 26, padding: 26, alignItems: "center", marginTop: 8 }, raised(palette, 0.7)]}>
          <Avatar src={profile.avatar} name={profile.displayName || profile.username} size={112} />
          <Text style={{ fontSize: 22, fontWeight: "800", color: palette.ink, marginTop: 14, textAlign: "center" }}>{profile.displayName || profile.username}</Text>
          <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: palette.sub, marginTop: 2 }}>@{profile.username}</Text>
          {profile.bio ? <Text style={{ fontSize: 14, lineHeight: 20, color: palette.ink, opacity: 0.8, marginTop: 14, textAlign: "center" }}>{profile.bio}</Text> : null}
          <Text style={{ fontFamily: fonts.monoMedium, fontSize: 10.5, letterSpacing: 1.5, color: palette.sub, marginTop: 16 }}>
            MEMBRE DEPUIS {new Date(profile.createdAt).toLocaleDateString("fr-FR", { month: "long", year: "numeric" }).toUpperCase()}
          </Text>
          {!profile.self ? (
            profile.relation === "friends" ? (
              <Text style={{ marginTop: 16, fontWeight: "700", color: palette.teal }}>✓ Ami</Text>
            ) : profile.relation === "outgoing" ? (
              <Muted style={{ marginTop: 16 }}>Demande envoyée</Muted>
            ) : (
              <Button
                label={profile.relation === "incoming" ? "Accepter la demande" : "Ajouter en ami"}
                icon={<UserPlus size={17} color="#fff" />}
                onPress={() => void befriend()}
                style={{ marginTop: 16, alignSelf: "stretch" }}
              />
            )
          ) : null}
          {!profile.self ? (
            <View style={{ flexDirection: "row", gap: 18, marginTop: 14 }}>
              <Pressable onPress={() => setReporting(true)} accessibilityRole="button" hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Flag size={14} color={palette.sub} />
                <Text style={{ fontSize: 13, fontWeight: "700", color: palette.sub }}>Signaler</Text>
              </Pressable>
              <Pressable onPress={() => void block()} accessibilityRole="button" hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Ban size={14} color={palette.sub} />
                <Text style={{ fontSize: 13, fontWeight: "700", color: palette.sub }}>Bloquer</Text>
              </Pressable>
            </View>
          ) : null}
          {profile.self && profile.moderation ? (
            <View style={{ alignSelf: "stretch", marginTop: 16 }}>
              <ModerationNotice title="Ta photo, ton nom affiché et ta bio sont masqués par la modération : les autres ne voient que ton nom d'utilisateur." moderation={profile.moderation} />
            </View>
          ) : null}
          {profile.self ? (
            <>
              {profile.profileVisibility ? <Muted style={{ fontSize: 12, marginTop: 14 }}>{SEEN_BY[profile.profileVisibility]}</Muted> : null}
              <Button label="Modifier mon profil" kind="ghost" icon={<Pencil size={16} color={palette.ink} />} onPress={() => router.push("/account")} style={{ marginTop: 10, alignSelf: "stretch" }} />
            </>
          ) : null}
        </View>
      )}

      {profile && lists.length ? (
        <>
          <Label style={{ marginTop: 22 }}>{profile.self ? "Listes visibles sur ton profil" : "Listes"}</Label>
          <List>
            {lists.map((l, i) => (
              <Row
                key={l.id}
                first={i === 0}
                icon={<ListIcon icon={l.icon} name={l.name} tone={l.color} size={18} />}
                label={l.name}
                value={`${l.todo} à faire · ${l.hidden ? "masquée" : l.visibility === "public" ? "public" : "amis"}`}
                onPress={() => router.push(`/list/${l.id}`)}
              />
            ))}
          </List>
          {profile.self ? (
            <Muted style={{ fontSize: 12, marginTop: 6, marginLeft: 8 }}>Comptés comme les voient tes amis : sans le contenu sensible.</Muted>
          ) : null}
        </>
      ) : null}
      <ReportSheet target={reporting && profile ? { type: "profile", id: profile.username, what: "ce profil" } : null} onClose={() => setReporting(false)} />
    </SubScreen>
  )
}
