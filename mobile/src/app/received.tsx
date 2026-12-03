import { router, useLocalSearchParams } from "expo-router"
import { Check, ExternalLink, Eye, EyeOff, Flag, Heart, Inbox, ShieldAlert, X } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Linking, Pressable, View } from "react-native"
import { Avatar } from "@/components/Avatar"
import { notice, toast } from "@/components/Dialog"
import { ReportSheet } from "@/components/ReportSheet"
import { Sheet } from "@/components/Sheet"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Muted, Row, Segmented, Thumb } from "@/components/ui"
import { confirmDestructive } from "@/lib/confirm"
import { shortDate } from "@/lib/dates"
import { typeLabel } from "@/lib/labels"
import { usePrefs } from "@/lib/prefs"
import { useRefreshOnReturn } from "@/lib/refresh"
import { api, ApiError } from "@/lib/session"
import { alpha, inset, raised } from "@/lib/theme"
import type { Collection, PublicUser } from "@/lib/types"

type Box = "received" | "sent"
interface Share {
  id: string
  box: Box
  createdAt: string
  from: PublicUser
  to: PublicUser
  message: string | null
  reaction: "heart" | "thanks" | null
  keptBookmarkId: string | null
  available: boolean
  nsfw: boolean
  veiled: boolean
  /** Sent by me and hidden from the recipient by a moderation decision. */
  moderationId?: string | null
  plume: { id: string; title: string; url: string | null; description: string | null; image: string | null; video: string | null; type: string } | null
}

const who = (p: PublicUser) => p.displayName || `@${p.username}`
function domain(url: string | null) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : ""
  } catch {
    return ""
  }
}

/**
 * « Plumes reçues », as on the website: what friends shared with you, live
 * (« Plume indisponible » once deleted), and under « Envoyées » what you
 * sent. « Garder » makes your own copy; a heart or a thanks tells the
 * sender. Sensitive plumes follow the app's NSFW mode on the server: hidden
 * ones are not sent, veiled ones come as placeholders and are fetched in
 * clear only on « Afficher », into this screen's state, never the cache.
 */
export default function ReceivedScreen() {
  const params = useLocalSearchParams<{ box?: string }>()
  const [box, setBox] = useState<Box>(params.box === "sent" ? "sent" : "received")
  const { palette, nsfwParams, namesParams } = usePrefs()
  const [data, setData] = useState<{ box: Box; items: Share[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [collections, setCollections] = useState<Collection[]>([])
  const [keeping, setKeeping] = useState<Share | null>(null)
  const items = data?.box === box ? data.items : null

  const load = useCallback(() => {
    const p = nsfwParams()
    p.set("box", box)
    api<Share[]>(`/api/shares?${p}`)
      .then((d) => {
        setData({ box, items: d })
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [box, nsfwParams])
  useEffect(load, [load])
  useRefreshOnReturn(load)

  // Names only, without the veiled ones: a « Collection voilée » would file a plume where nobody can read.
  useEffect(() => {
    api<Collection[]>(`/api/collections?${namesParams()}`)
      .then((d) => setCollections(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [namesParams])

  const replace = (s: Share) => setData((d) => d && { ...d, items: d.items.map((x) => (x.id === s.id ? s : x)) })
  const remove = (id: string) => setData((d) => d && { ...d, items: d.items.filter((x) => x.id !== id) })

  const keep = async (share: Share, collectionId: string | null) => {
    setKeeping(null)
    try {
      const r = await api<{ bookmarkId: string }>(`/api/shares/${share.id}/keep?${nsfwParams()}`, { method: "POST", json: collectionId ? { collectionId } : {} })
      replace({ ...share, keptBookmarkId: r.bookmarkId })
      toast("Plume gardée dans ta collection")
    } catch (e) {
      const id = e instanceof ApiError && e.status === 409 ? (e.body as { bookmarkId?: string } | null)?.bookmarkId : null
      if (id) {
        replace({ ...share, keptBookmarkId: id })
        void notice("Déjà dans ta collection", "Tu as déjà une plume avec ce lien.")
      } else void notice("Impossible de garder cette plume", e instanceof Error ? e.message : undefined)
    }
  }

  return (
    <SubScreen title="Reçues" meta={items ? `${items.length} ${box === "sent" ? "envoyée" : "reçue"}${items.length > 1 ? "s" : ""}` : undefined}>
      <Segmented
        accessibilityLabel="Partages"
        value={box}
        onChange={(v) => setBox(v)}
        height={44}
        options={[
          { key: "received", label: "Reçues" },
          { key: "sent", label: "Envoyées" },
        ]}
      />
      <View style={{ height: 8 }} />
      {!items ? (
        failed ? (
          <Muted style={{ textAlign: "center", marginTop: 30 }}>Impossible de charger les plumes partagées. Vérifie la connexion.</Muted>
        ) : (
          <ActivityIndicator color={palette.teal} style={{ marginTop: 30 }} />
        )
      ) : items.length === 0 ? (
        <View style={{ alignItems: "center", marginTop: 40, gap: 8, paddingHorizontal: 24 }}>
          <Inbox size={28} color={alpha(palette.ink, 0.3)} />
          <Text style={{ fontSize: 16, fontWeight: "700", color: palette.ink }}>{box === "sent" ? "Rien d'envoyé" : "Rien de reçu pour l'instant"}</Text>
          <Muted style={{ textAlign: "center" }}>
            {box === "sent" ? "Ouvre une de tes plumes et choisis « Partager à des amis »." : "Les plumes que tes amis te partagent arrivent ici."}
          </Muted>
        </View>
      ) : (
        items.map((s) => <ShareCard key={s.id} share={s} onChange={replace} onRemove={remove} onKeep={() => setKeeping(s)} />)
      )}

      <Sheet visible={!!keeping} title="Garder dans…" action="" actionDisabled onAction={() => {}} onClose={() => setKeeping(null)}>
        <View style={{ paddingHorizontal: 18, gap: 4 }}>
          <Row first label="Aucune collection" onPress={() => keeping && void keep(keeping, null)} />
          {collections.map((c) => (
            <Row key={c.id} label={c.name} onPress={() => keeping && void keep(keeping, c.id)} />
          ))}
        </View>
      </Sheet>
    </SubScreen>
  )
}

function ShareCard({ share, onChange, onRemove, onKeep }: { share: Share; onChange: (s: Share) => void; onRemove: (id: string) => void; onKeep: () => void }) {
  const { palette, ensureUnlocked } = usePrefs()
  const [clear, setClear] = useState<Share | null>(null)
  const [reporting, setReporting] = useState(false)
  const s = clear ? { ...clear, reaction: share.reaction, keptBookmarkId: share.keptBookmarkId } : share
  const received = s.box === "received"
  const other = received ? s.from : s.to
  const p = s.plume

  const reveal = async () => {
    // With a code (the server's lib/nsfw-lock.ts), it is asked first: the reveal is refused without it.
    if (!(await ensureUnlocked())) return
    try {
      const d = await api<Share>(`/api/shares/${share.id}?nsfw=veil&reveal=1`)
      if (d.veiled) throw new Error()
      setClear(d)
    } catch {
      void notice("Impossible d'afficher ce contenu", "Vérifie la connexion et réessaie.")
    }
  }

  const react = async (r: "heart" | "thanks") => {
    const next = share.reaction === r ? null : r
    onChange({ ...share, reaction: next })
    try {
      await api(`/api/shares/${share.id}/react`, { method: "POST", json: { reaction: next } })
      if (next) toast(`${who(s.from)} en sera informé·e`)
    } catch {
      onChange(share)
      void notice("Réaction non envoyée", "Vérifie la connexion et réessaie.")
    }
  }

  const dismiss = async () => {
    const ok = received
      ? await confirmDestructive("Retirer ce partage ?", "Il disparaît de tes plumes reçues. Une copie gardée reste à toi.", "Retirer")
      : await confirmDestructive(`Annuler le partage avec ${who(s.to)} ?`, "La plume disparaît de ses plumes reçues.", "Annuler le partage")
    if (!ok) return
    try {
      await api(`/api/shares/${share.id}`, { method: "DELETE" })
      onRemove(share.id)
    } catch {
      void notice("Action impossible", "Vérifie la connexion et réessaie.")
    }
  }

  const pill = (on: boolean, color: string) => [
    { height: 38, borderRadius: 19, paddingHorizontal: 14, flexDirection: "row" as const, alignItems: "center" as const, gap: 6 },
    on ? { backgroundColor: color } : raised(palette, 0.45),
  ]

  return (
    <View style={[{ borderRadius: 24, padding: 14, marginTop: 10, gap: 10 }, raised(palette, 0.7)]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Avatar src={other.avatar} name={other.displayName || other.username} size={32} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13.5, color: palette.ink }}>
            {received ? (
              <>
                <Text style={{ fontWeight: "800" }}>{who(s.from)}</Text> t&apos;a partagé une plume
              </>
            ) : (
              <>
                Envoyée à <Text style={{ fontWeight: "800" }}>{who(s.to)}</Text>
              </>
            )}
          </Text>
          <Text style={{ fontSize: 11, color: palette.sub }}>{shortDate(s.createdAt)}</Text>
        </View>
        {!received && s.reaction ? (
          <Text style={{ fontSize: 12, fontWeight: "800", color: palette.coral }}>{s.reaction === "heart" ? "♥ Aimée" : "🙏 Merci"}</Text>
        ) : null}
        {received ? (
          <Pressable onPress={() => setReporting(true)} accessibilityLabel="Signaler cette plume" hitSlop={8} style={{ padding: 4 }}>
            <Flag size={16} color={palette.sub} />
          </Pressable>
        ) : null}
        <Pressable onPress={() => void dismiss()} accessibilityLabel={received ? "Retirer ce partage" : "Annuler le partage"} hitSlop={8} style={{ padding: 4 }}>
          <X size={17} color={palette.sub} />
        </Pressable>
      </View>

      {!received && s.moderationId ? (
        <Pressable onPress={() => router.push(`/decision/${s.moderationId}`)} accessibilityRole="link" style={[{ flexDirection: "row", gap: 8, borderRadius: 16, padding: 12 }, inset(palette)]}>
          <ShieldAlert size={16} color={palette.coral} />
          <Text style={{ flex: 1, fontSize: 13, color: palette.ink }}>
            Masquée par la modération : {who(s.to)} ne la voit plus. <Text style={{ fontWeight: "800", color: palette.teal }}>Voir la décision</Text>
          </Text>
        </Pressable>
      ) : null}

      {s.message ? (
        <View style={[{ alignSelf: "flex-start", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 }, inset(palette)]}>
          <Text style={{ fontSize: 13.5, fontStyle: "italic", color: alpha(palette.ink, 0.8) }}>« {s.message} »</Text>
        </View>
      ) : null}

      {!s.available || !p ? (
        <View style={[{ flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 18, padding: 16 }, inset(palette)]}>
          <EyeOff size={16} color={palette.sub} />
          <Text style={{ flex: 1, fontSize: 13.5, color: palette.sub }}>Plume indisponible : {received ? `${who(s.from)} l'a supprimée` : "tu l'as supprimée"}.</Text>
        </View>
      ) : (
        <View style={{ borderRadius: 18, overflow: "hidden", backgroundColor: alpha(palette.muted, 0.5) }}>
          {p.image ? <Thumb src={p.image} blur={s.veiled} style={{ width: "100%", height: 220 }} /> : null}
          <View style={{ padding: 14, gap: 6 }}>
            <Text style={{ fontSize: 11, letterSpacing: 0.4, color: palette.sub }}>{typeLabel(p.type).toUpperCase()}</Text>
            <Text style={{ fontSize: 18, fontWeight: "800", color: palette.ink }}>{p.title}</Text>
            {p.description ? <Muted numberOfLines={4} a={0.65}>{p.description}</Muted> : null}
            {p.url ? (
              <Pressable onPress={() => void Linking.openURL(p.url!)} accessibilityRole="link" style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" }}>
                <ExternalLink size={14} color={palette.teal} />
                <Text style={{ fontSize: 13.5, fontWeight: "700", color: palette.teal }}>{domain(p.url) || p.url}</Text>
              </Pressable>
            ) : null}
            {s.veiled ? (
              <Pressable onPress={() => void reveal()} accessibilityRole="button" style={[...pill(false, palette.teal), { alignSelf: "flex-start" }]}>
                <Eye size={14} color={palette.ink} />
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.ink }}>Afficher</Text>
              </Pressable>
            ) : clear ? (
              <Pressable onPress={() => setClear(null)} accessibilityRole="button" style={[...pill(false, palette.teal), { alignSelf: "flex-start" }]}>
                <EyeOff size={14} color={palette.ink} />
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: palette.ink }}>Revoiler</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      )}

      {received ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Pressable onPress={() => void react("heart")} accessibilityRole="button" accessibilityLabel="J'aime" accessibilityState={{ selected: s.reaction === "heart" }} style={pill(s.reaction === "heart", palette.coral)}>
            <Heart size={14} color={s.reaction === "heart" ? "#fff" : palette.ink} fill={s.reaction === "heart" ? "#fff" : "transparent"} />
            <Text style={{ fontSize: 12.5, fontWeight: "700", color: s.reaction === "heart" ? "#fff" : palette.ink }}>J&apos;aime</Text>
          </Pressable>
          <Pressable onPress={() => void react("thanks")} accessibilityRole="button" accessibilityLabel="Merci" accessibilityState={{ selected: s.reaction === "thanks" }} style={pill(s.reaction === "thanks", palette.teal)}>
            <Text style={{ fontSize: 12.5, fontWeight: "700", color: s.reaction === "thanks" ? "#fff" : palette.ink }}>🙏 Merci</Text>
          </Pressable>
          <View style={{ flex: 1 }} />
          {s.keptBookmarkId ? (
            <Pressable onPress={() => router.push(`/bookmark/${s.keptBookmarkId}`)} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Check size={14} color={palette.teal} />
              <Text style={{ fontSize: 12.5, fontWeight: "800", color: palette.teal }}>Gardée</Text>
            </Pressable>
          ) : s.available ? (
            <Pressable onPress={onKeep} accessibilityRole="button" style={{ height: 38, borderRadius: 19, paddingHorizontal: 16, justifyContent: "center", backgroundColor: palette.teal }}>
              <Text style={{ fontSize: 12.5, fontWeight: "800", color: "#fff" }}>Garder</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ReportSheet
        target={reporting ? { type: "share", id: share.id, what: "cette plume", block: { userId: s.from.id, name: who(s.from) } } : null}
        onClose={() => setReporting(false)}
        onBlocked={() => onRemove(share.id)}
      />
    </View>
  )
}
