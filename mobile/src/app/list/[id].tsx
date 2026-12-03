import { router, useLocalSearchParams } from "expo-router"
import { Check, Flag, Lock } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Pressable, View } from "react-native"
import { Avatar } from "@/components/Avatar"
import { ModerationNotice } from "@/components/ModerationNotice"
import { ReportSheet } from "@/components/ReportSheet"
import type { Moderation } from "@/lib/moderation"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Muted, Thumb } from "@/components/ui"
import { ListIcon, listLook } from "@/lib/listLook"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { fonts, inset, raised } from "@/lib/theme"
import type { ListEntry, PublicUser } from "@/lib/types"
import { shortDate } from "@/lib/dates"

interface ListInfo {
  color?: string | null
  id: string
  name: string
  icon: string | null
  doneLabel: string
  role: "owner" | "edit" | "read"
  owner: PublicUser | null
  /** To its owner: the decision that hid it from others. */
  moderation?: Moderation | null
}

/**
 * One list opened from a profile: someone's public or friends-only list,
 * read only (or with ticks, when it is also shared with you to edit).
 */
export default function ListScreen() {
  const { palette, nsfwParams, isVeiled } = usePrefs()
  const { id } = useLocalSearchParams<{ id: string }>()
  const [info, setInfo] = useState<ListInfo | null>(null)
  const [items, setItems] = useState<ListEntry[] | null>(null)
  const [missing, setMissing] = useState(false)
  const [reporting, setReporting] = useState(false)

  const load = useCallback(() => {
    api<ListInfo>(`/api/lists/${id}`).then(setInfo).catch(() => setMissing(true))
    api<ListEntry[]>(`/api/lists/${id}/items?${nsfwParams()}`)
      .then((d) => setItems(Array.isArray(d) ? d : []))
      .catch(() => setItems([]))
  }, [id, nsfwParams])
  useEffect(load, [load])

  const canEdit = info?.role === "owner" || info?.role === "edit"
  const toggle = async (e: ListEntry) => {
    if (!canEdit) return
    setItems((all) => all?.map((x) => (x.id === e.id ? { ...x, done: !e.done } : x)) ?? all)
    await api(`/api/lists/${id}/items/${e.id}`, { method: "PATCH", json: { done: !e.done } }).catch(() => load())
  }
  const accent = info ? listLook(info.icon, info.name, info.color).tone.base : palette.teal

  return (
    <SubScreen title={info?.name ?? "Liste"}>
      {missing ? (
        <View style={[{ borderRadius: 26, padding: 26, alignItems: "center", gap: 10 }, raised(palette, 0.7)]}>
          <Lock size={22} color={palette.sub} />
          <Muted style={{ textAlign: "center" }}>Cette liste n&apos;existe pas ou ne t&apos;est pas ouverte.</Muted>
        </View>
      ) : !info || !items ? (
        <ActivityIndicator color={palette.teal} style={{ marginTop: 30 }} />
      ) : (
        <View style={{ gap: 12 }}>
          {info.owner ? (
            <Pressable onPress={() => router.push(`/user/${info.owner!.username}`)} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 4 }}>
              <Avatar src={info.owner.avatar} name={info.owner.displayName || info.owner.username} size={24} />
              <Text style={{ fontSize: 13, color: palette.sub }}>
                Liste de {info.owner.displayName || `@${info.owner.username}`} · {canEdit ? "tu peux la modifier" : "lecture seule"}
              </Text>
            </Pressable>
          ) : null}
          {info.moderation ? <ModerationNotice title="Cette liste est masquée par la modération : visible de toi seul." moderation={info.moderation} /> : null}
          {items.length === 0 ? <Muted style={{ textAlign: "center", marginTop: 20 }}>Liste vide.</Muted> : null}
          {items.map((e) => (
            <Pressable
              key={e.id}
              onPress={() => router.push(`/bookmark/${e.id}`)}
              style={[{ minHeight: 70, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 12, padding: 10 }, e.done ? inset(palette) : raised(palette, 0.7)]}
            >
              {e.image ? (
                <Thumb src={e.image} blur={isVeiled(e)} style={{ width: 50, height: 50, borderRadius: 14, opacity: e.done ? 0.55 : 1 }} />
              ) : (
                <View style={[{ width: 50, height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center" }, inset(palette)]}>
                  <ListIcon icon={info.icon} name={info.name} tone={info.color} size={20} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text numberOfLines={2} style={{ fontSize: 14, fontWeight: "700", color: e.done ? palette.sub : palette.ink, textDecorationLine: e.done ? "line-through" : "none" }}>
                  {isVeiled(e) ? "Contenu voilé" : e.title}
                </Text>
                {e.done && e.doneAt ? (
                  <Text style={{ fontFamily: fonts.mono, fontSize: 10.5, color: palette.sub, marginTop: 3 }}>
                    {info.doneLabel.toLowerCase()} le {shortDate(e.doneAt)}
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={() => void toggle(e)}
                disabled={!canEdit}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: e.done, disabled: !canEdit }}
                style={[{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", opacity: canEdit || e.done ? 1 : 0.4 }, e.done ? { backgroundColor: accent } : raised(palette, 0.55)]}
              >
                {e.done ? <Check size={17} color="#fff" strokeWidth={3} /> : null}
              </Pressable>
            </Pressable>
          ))}
          {info.role !== "owner" ? (
            <Pressable onPress={() => setReporting(true)} accessibilityRole="button" hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "center", marginTop: 10 }}>
              <Flag size={14} color={palette.sub} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: palette.sub }}>Signaler cette liste</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      <ReportSheet target={reporting ? { type: "list", id, what: "cette liste" } : null} onClose={() => setReporting(false)} />
    </SubScreen>
  )
}
