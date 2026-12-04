import { File, Paths } from "expo-file-system"
import { whileAway } from "@/lib/away"
import * as ImagePicker from "expo-image-picker"
import { router } from "expo-router"
import * as Sharing from "expo-sharing"
import { Camera, Download, ExternalLink, Trash2, UserRound } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Pressable, View } from "react-native"
import { Avatar } from "@/components/Avatar"
import { PasswordChange } from "@/components/PasswordChange"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Button, Field, Label, List, Muted, Row, Segmented } from "@/components/ui"
import { uploadImage } from "@/lib/upload"
import { confirmDestructive } from "@/lib/confirm"
import { usePrefs } from "@/lib/prefs"
import { api, rawEndpoint, useSession } from "@/lib/session"
import { alpha, fonts } from "@/lib/theme"
import { formatBytes } from "@/lib/bytes"
import { openManagePage, type Plan } from "@/lib/plan"

interface Account {
  email: string
  username: string
  role: "admin" | "user"
  createdAt: string
  mode: "single" | "multi"
  displayName: string | null
  bio: string | null
  avatar: string | null
  profileVisibility: Visibility
}

type Visibility = "private" | "friends" | "public"
const SEEN_BY: Record<Visibility, string> = {
  private: "Toi seul vois ton profil.",
  friends: "Tes amis voient ton profil (dès que les amis arrivent).",
  public: "Toute personne connectée à Muninn voit ton profil.",
}

/**
 * The account, as on the website's settings: the profile (photo, name, bio
 * and who sees it), all your data in one file, and deletion with the password
 * asked again.
 */
export default function AccountScreen() {
  const { palette } = usePrefs()
  const session = useSession()
  const [account, setAccount] = useState<Account | null>(null)
  const [exporting, setExporting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [displayName, setDisplayName] = useState("")
  const [bio, setBio] = useState("")
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)

  const load = useCallback(() => {
    setLoadError(null)
    api<Account>("/api/account")
      .then((a) => {
        setAccount(a)
        setDisplayName(a.displayName ?? "")
        setBio(a.bio ?? "")
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Compte injoignable."))
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load on open: the same load the retry button runs
  useEffect(load, [load])

  const patch = async (body: Partial<Account>) => {
    const data = await api<Partial<Account>>("/api/account", { method: "PATCH", json: body })
    setAccount((a) => (a ? { ...a, ...data } : a))
  }

  const saveText = async () => {
    setSaving(true)
    setNote(null)
    try {
      await patch({ displayName, bio })
      setNote({ ok: true, text: "Profil enregistré." })
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Enregistrement impossible." })
    } finally {
      setSaving(false)
    }
  }

  const pickPhoto = async () => {
    const r = await whileAway(() => ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9, allowsEditing: true, aspect: [1, 1] }))
    if (r.canceled || !r.assets[0]) return
    setUploading(true)
    setNote(null)
    try {
      const { image } = await uploadImage(r.assets[0].uri)
      await patch({ avatar: image })
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Envoi impossible." })
    } finally {
      setUploading(false)
    }
  }

  const exportData = async () => {
    setExporting(true)
    setNote(null)
    try {
      const { url, headers } = rawEndpoint("/api/account/export")
      const res = await fetch(url, { headers })
      if (!res.ok) throw new Error(`Erreur ${res.status}`)
      const day = new Date().toISOString().slice(0, 10)
      const file = new File(Paths.cache, `muninn-${account?.username ?? "export"}-${day}.json`)
      if (file.exists) file.delete()
      file.create()
      file.write(await res.text())
      await whileAway(() => Sharing.shareAsync(file.uri, { mimeType: "application/json", dialogTitle: "Mes données Muninn" }))
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Export impossible." })
    } finally {
      setExporting(false)
    }
  }

  const remove = async () => {
    const sure = await confirmDestructive(
      "Supprimer ton compte ?",
      "Toutes tes plumes, collections, tags, listes et lentilles seront effacés, ainsi que tes images. C'est définitif.",
      "Supprimer"
    )
    if (!sure) return
    setBusy(true)
    setNote(null)
    try {
      await api("/api/account", { method: "DELETE", json: { password } })
      await session.forget()
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Suppression impossible." })
      setBusy(false)
    }
  }

  if (!account) {
    return (
      <SubScreen title="Compte">
        {loadError ? (
          <View style={{ marginTop: 30, alignItems: "center", gap: 10 }}>
            <Muted style={{ textAlign: "center" }}>{loadError}</Muted>
            <Button label="Réessayer" kind="link" onPress={load} />
          </View>
        ) : (
          <ActivityIndicator color={palette.teal} style={{ marginTop: 30 }} />
        )}
      </SubScreen>
    )
  }

  const since = new Date(account.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })

  const changed = displayName !== (account.displayName ?? "") || bio !== (account.bio ?? "")

  return (
    <SubScreen title="Compte" meta={session.server.replace(/^https?:\/\//, "").toUpperCase()}>
      <View style={{ alignItems: "center", marginBottom: 14 }}>
        <Pressable onPress={() => void pickPhoto()} accessibilityRole="button" accessibilityLabel="Changer la photo de profil">
          <Avatar src={account.avatar} name={account.displayName || account.username} size={96} />
          <View style={{ position: "absolute", right: -2, bottom: -2, width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: palette.teal }}>
            {uploading ? <ActivityIndicator size="small" color="#fff" /> : <Camera size={16} color="#fff" />}
          </View>
        </Pressable>
        {account.avatar ? (
          <Button label="Retirer la photo" kind="link" onPress={() => void patch({ avatar: null }).catch(() => {})} style={{ height: 34, marginTop: 4 }} />
        ) : null}
      </View>

      <Label>Nom affiché</Label>
      <Field value={displayName} onChangeText={setDisplayName} maxLength={60} placeholder={account.username} />
      <Label style={{ marginTop: 10 }}>Bio</Label>
      <Field value={bio} onChangeText={setBio} maxLength={500} multiline placeholder="Quelques mots sur toi" style={{ minHeight: 70, textAlignVertical: "top" }} />
      <Button label={saving ? "…" : "Enregistrer le profil"} onPress={() => void saveText()} disabled={!changed || saving} style={{ marginTop: 12 }} />

      <Label style={{ marginTop: 18 }}>Qui voit ton profil</Label>
      <Segmented
        height={46}
        accessibilityLabel="Visibilité du profil"
        value={account.profileVisibility}
        onChange={(v) => void patch({ profileVisibility: v }).catch(() => {})}
        options={[
          { key: "private", label: "Privé" },
          { key: "friends", label: "Amis" },
          { key: "public", label: "Public" },
        ]}
      />
      <Muted style={{ fontSize: 12, marginTop: 6, marginLeft: 8 }}>{SEEN_BY[account.profileVisibility]}</Muted>

      <List style={{ marginTop: 18 }}>
        <Row first icon={<UserRound size={17} color={palette.teal} />} label="Voir mon profil" onPress={() => router.push(`/user/${account.username}`)} />
      </List>

      <List style={{ marginTop: 18 }}>
        <Row first label="Nom d'utilisateur" right={<Text style={{ fontFamily: fonts.monoMedium, color: palette.ink }}>@{account.username}</Text>} />
        <Row label="E-mail" right={<Text style={{ color: palette.ink }} numberOfLines={1}>{account.email}</Text>} />
        <Row label="Membre depuis" right={<Text style={{ color: palette.ink }}>{since}</Text>} />
        {account.role === "admin" ? <Row label="Rôle" right={<Text style={{ color: palette.teal, fontWeight: "700" }}>Administrateur</Text>} /> : null}
      </List>

      <PasswordChange />

      <PlanUsage />

      <StorageUsage />

      <List style={{ marginTop: 18 }}>
        <Row
          first
          icon={exporting ? <ActivityIndicator size="small" color={palette.teal} /> : <Download size={17} color={palette.teal} />}
          label="Télécharger mes données"
          sub="Un fichier JSON avec tout ton contenu"
          onPress={exporting ? undefined : () => void exportData()}
        />
        {account.role !== "admin" ? (
          <Row icon={<Trash2 size={17} color={palette.coral} />} tone="coral" label="Supprimer mon compte" onPress={() => setDeleting((v) => !v)} />
        ) : null}
      </List>
      {account.role === "admin" ? (
        <Muted style={{ fontSize: 12, marginTop: 8, marginLeft: 8 }}>Le compte administrateur du serveur ne se supprime pas depuis l&apos;application.</Muted>
      ) : null}

      {deleting ? (
        <View style={{ marginTop: 18, gap: 6 }}>
          <Label>Mot de passe pour confirmer</Label>
          <Field value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
          <Button label={busy ? "Suppression…" : "Supprimer définitivement"} onPress={() => void remove()} disabled={busy || !password} style={{ marginTop: 8, backgroundColor: palette.coral, boxShadow: `0px 12px 22px ${alpha(palette.coral, 0.35)}` }} />
        </View>
      ) : null}

      {note ? <Text style={{ color: note.ok ? palette.teal : palette.coral, fontSize: 13, marginTop: 12 }}>{note.text}</Text> : null}
    </SubScreen>
  )
}

interface Usage {
  bytes: number
  images: { count: number; bytes: number }
  videos: { count: number; bytes: number }
  captures: { count: number; bytes: number }
  external: number
  computedAt: string
}

/**
 * The room my account takes on the server, as on the website: total, then
 * pictures, videos and page captures. Cached a few hours on the server;
 * « Recalculer » asks again.
 */
/**
 * The plan on the hosted service: plumes used out of the free ones, or why
 * there is no limit. No price here and no payment: the subscription is
 * managed on the website. Nothing at all on a server that sells nothing.
 */
function PlanUsage() {
  const { palette } = usePrefs()
  const [plan, setPlan] = useState<Plan | null>(null)
  useEffect(() => {
    api<Plan>("/api/billing").then(setPlan).catch(() => {})
  }, [])
  if (!plan?.enabled || plan.admin) return null
  const until = plan.graceUntil ? new Date(plan.graceUntil).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : ""
  const sub =
    plan.exempt === "beta"
      ? "Bêta : gratuit et sans limite"
      : plan.exempt === "subscribed"
        ? "Muninn Cloud : plumes illimitées"
        : plan.exempt === "grace"
          ? `Sans limite jusqu'au ${until}, puis ${plan.limit} plumes en formule gratuite`
          : plan.remaining !== null && plan.remaining <= 0
            ? "Limite atteinte : tout reste consultable, plus d'ajout"
            : "Formule gratuite"
  return (
    <>
      <Label style={{ marginTop: 18 }}>Formule</Label>
      <List>
        <Row
          first
          label={plan.remaining === null ? `${plan.count} plumes` : `${plan.count} / ${plan.limit} plumes`}
          sub={sub}
          right={plan.remaining !== null && plan.remaining <= 0 ? <Text style={{ color: palette.coral, fontWeight: "700" }}>Limite</Text> : undefined}
        />
        <Row icon={<ExternalLink size={17} color={palette.teal} />} label="Gère ton abonnement sur le site" onPress={openManagePage} />
      </List>
    </>
  )
}

function StorageUsage() {
  const { palette } = usePrefs()
  const [usage, setUsage] = useState<Usage | null>(null)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)
  const load = useCallback((refresh: boolean) => {
    setBusy(true)
    return api<Usage>(`/api/account/storage${refresh ? "?refresh=1" : ""}`)
      .then((d) => {
        setUsage(d)
        setFailed(false)
      })
      .catch(() => setFailed(true))
      .finally(() => setBusy(false))
  }, [])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on open: the same load the retry button runs
    void load(false)
  }, [load])
  const parts = usage
    ? [
        { label: "Images", ...usage.images },
        { label: "Vidéos", ...usage.videos },
        { label: "Captures de page", ...usage.captures },
      ]
    : []
  return (
    <>
      <Label style={{ marginTop: 18 }}>Stockage utilisé</Label>
      <List>
        {failed && !usage ? (
          <Row first label="Calcul impossible pour l'instant" />
        ) : !usage ? (
          <View style={{ padding: 18 }}>
            <ActivityIndicator color={palette.teal} />
          </View>
        ) : (
          <>
            <Row
              first
              label={formatBytes(usage.bytes)}
              sub={`Calculé le ${new Date(usage.computedAt).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}
              right={
                busy ? (
                  <ActivityIndicator color={palette.teal} />
                ) : (
                  <Text onPress={() => void load(true)} style={{ color: palette.teal, fontWeight: "700", fontSize: 13 }}>
                    Recalculer
                  </Text>
                )
              }
            />
            {parts.map((p) => (
              <Row key={p.label} label={`${p.label} · ${p.count}`} right={<Text style={{ fontFamily: fonts.mono, fontSize: 12.5, color: palette.ink }}>{formatBytes(p.bytes)}</Text>} />
            ))}
          </>
        )}
      </List>
      {usage && usage.external > 0 ? (
        <Muted style={{ fontSize: 12, marginTop: 6, marginLeft: 8 }}>
          {usage.external} image{usage.external > 1 ? "s restent" : " reste"} sur {usage.external > 1 ? "leur" : "son"} site d&apos;origine et ne {usage.external > 1 ? "comptent" : "compte"} pas ici.
        </Muted>
      ) : null}
    </>
  )
}
