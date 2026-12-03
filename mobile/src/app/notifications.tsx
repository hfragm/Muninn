import { router } from "expo-router"
import { Bell, CheckCheck } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Linking, Pressable, View } from "react-native"
import { Avatar } from "@/components/Avatar"
import { SubScreen, ToolPill } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { List, Muted } from "@/components/ui"
import { shortDate } from "@/lib/dates"
import { usePrefs } from "@/lib/prefs"
import { useRefreshOnReturn } from "@/lib/refresh"
import { api, resolveUrl } from "@/lib/session"
import { alpha, fonts, inset } from "@/lib/theme"
import type { PublicUser } from "@/lib/types"
import { refreshUnread } from "@/lib/unread"
import { openManagePage } from "@/lib/plan"

type Target =
  | { kind: "share"; shareId: string; box: "received" | "sent" }
  | { kind: "list"; listId: string }
  | { kind: "friends" }
  | { kind: "user"; username: string }
  /** The subscription page: on the website, never in the app. */
  | { kind: "billing"; path: string }
  /** The moderation queue (administrators): on the website only. */
  | { kind: "moderation"; path: string }
  /** A moderation decision about my content or account. */
  | { kind: "decision"; decisionId: string }
  | { kind: "none" }

interface Item {
  id: string
  type: string
  read: boolean
  at: string
  actor: PublicUser | null
  text: string
  message: string | null
  target: Target
}

/** « à l'instant », « il y a 5 min », « il y a 3 h », then the date. */
function when(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return "à l'instant"
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`
  return shortDate(iso)
}

/** Where a notification leads in the app. */
function open(t: Target) {
  if (t.kind === "share") router.push(t.box === "sent" ? "/received?box=sent" : "/received")
  else if (t.kind === "list") router.push(`/list/${t.listId}`)
  else if (t.kind === "user") router.push(`/user/${t.username}`)
  else if (t.kind === "billing") openManagePage()
  else if (t.kind === "decision") router.push(`/decision/${t.decisionId}`)
  else if (t.kind === "moderation") {
    const url = resolveUrl(t.path)
    if (url) void Linking.openURL(url)
  } else if (t.kind === "none") return
  else router.push("/friends")
}

/**
 * Notifications, as on the website: what friends did, newest first. A tap
 * opens what it is about and marks it read. The server writes each line for
 * the app's NSFW mode: a sensitive plume is never named unless it may be
 * shown, and hidden ones are not listed at all.
 */
export default function NotificationsScreen() {
  const { palette, nsfwParams } = usePrefs()
  const [data, setData] = useState<{ items: Item[]; unread: number } | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    api<{ items: Item[]; unread: number }>(`/api/notifications?${nsfwParams()}`)
      .then((d) => {
        setData(d)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [nsfwParams])
  useEffect(load, [load])
  useRefreshOnReturn(load)

  const mark = async (json: { ids: string[] } | { all: true }) => {
    await api(`/api/notifications?${nsfwParams()}`, { method: "PATCH", json }).catch(() => {})
    void refreshUnread()
  }

  const tap = (item: Item) => {
    if (!item.read) {
      setData((d) => d && { unread: Math.max(0, d.unread - 1), items: d.items.map((i) => (i.id === item.id ? { ...i, read: true } : i)) })
      void mark({ ids: [item.id] })
    }
    open(item.target)
  }

  const readAll = () => {
    setData((d) => d && { unread: 0, items: d.items.map((i) => ({ ...i, read: true })) })
    void mark({ all: true })
  }

  return (
    <SubScreen
      title="Notifications"
      meta={data ? (data.unread ? `${data.unread} non lue${data.unread > 1 ? "s" : ""}` : "Tout est lu") : undefined}
      tools={data?.unread ? <ToolPill icon={<CheckCheck size={15} color={palette.teal} />} label="Tout marquer comme lu" onPress={readAll} /> : undefined}
    >
      {!data ? (
        failed ? (
          <Muted style={{ textAlign: "center", marginTop: 30 }}>Impossible de charger tes notifications. Vérifie la connexion.</Muted>
        ) : (
          <ActivityIndicator color={palette.teal} style={{ marginTop: 30 }} />
        )
      ) : data.items.length === 0 ? (
        <View style={{ alignItems: "center", marginTop: 40, gap: 8, paddingHorizontal: 24 }}>
          <Bell size={28} color={alpha(palette.ink, 0.3)} />
          <Text style={{ fontSize: 16, fontWeight: "700", color: palette.ink }}>Rien de neuf</Text>
          <Muted style={{ textAlign: "center" }}>Quand un ami te partage une plume, répond à ta demande ou touche à une liste partagée, ça s&apos;affiche ici.</Muted>
        </View>
      ) : (
        <List style={{ padding: 6 }}>
          {data.items.map((item, i) => (
            <Pressable
              key={item.id}
              onPress={() => tap(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.read ? "" : "Non lue. "}${item.text}`}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 12,
                paddingHorizontal: 12,
                paddingVertical: 12,
                borderRadius: 18,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: alpha(palette.sub, 0.12),
                backgroundColor: pressed ? alpha(palette.ink, 0.04) : "transparent",
              })}
            >
              {item.actor ? (
                <Avatar src={item.actor.avatar} name={item.actor.displayName || item.actor.username} size={38} />
              ) : (
                // A notice from the service itself (the plan), not from a person: a bell, as on the site.
                <View style={[{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" }, inset(palette)]}>
                  <Bell size={17} color={palette.teal} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, lineHeight: 19, fontWeight: item.read ? "500" : "700", color: item.read ? alpha(palette.ink, 0.7) : palette.ink }}>{item.text}</Text>
                {item.message ? (
                  <View style={[{ alignSelf: "flex-start", marginTop: 6, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 6 }, inset(palette)]}>
                    <Text style={{ fontSize: 13, fontStyle: "italic", color: alpha(palette.ink, 0.8) }}>« {item.message} »</Text>
                  </View>
                ) : null}
                <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: palette.sub, marginTop: 4 }}>{when(item.at)}</Text>
              </View>
              {item.read ? null : <View accessibilityElementsHidden style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: palette.coral, marginTop: 6 }} />}
            </Pressable>
          ))}
        </List>
      )}
    </SubScreen>
  )
}
