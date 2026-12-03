import { Check, ImageOff } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native"
import { CollectionChoice } from "@/components/RuleFields"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Button, Field, Label, List, Muted, Row, Thumb, Toggle } from "@/components/ui"
import { confirmDestructive } from "@/lib/confirm"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { alpha, raised } from "@/lib/theme"
import type { Bookmark, Collection } from "@/lib/types"

interface Settings {
  loginBackground: string | null
  wallCollectionId: string | null
}
interface Storage {
  configured: boolean
  source: "env" | "database" | null
  lockedByEnv: boolean
  hasSecret: boolean
  effectivePublicBaseUrl: string
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  publicBaseUrl: string
  prefix: string
  forcePathStyle: boolean
}
/** What the server keeps when the secret field is sent untouched (app/api/settings/storage). */
const SECRET_PLACEHOLDER = "__unchanged__"

const FIELDS: { key: keyof Storage; label: string; placeholder: string; hint?: string }[] = [
  { key: "endpoint", label: "Endpoint", placeholder: "http://minio.exemple.net:9000", hint: "URL de l'API, avec le port pour MinIO." },
  { key: "bucket", label: "Bucket", placeholder: "muninn" },
  { key: "region", label: "Région", placeholder: "us-east-1", hint: "Ignorée par MinIO, mais demandée par le SDK." },
  { key: "accessKeyId", label: "Clé d'accès", placeholder: "" },
  { key: "publicBaseUrl", label: "URL publique", placeholder: "https://cdn.exemple.net/muninn", hint: "D'où les images sont chargées. Par défaut : endpoint + bucket." },
  { key: "prefix", label: "Préfixe", placeholder: "muninn", hint: "Sous-dossier dans le bucket, facultatif." },
]

/**
 * The website's Settings page, on the phone: the sign-in page's wallpaper,
 * the wall's default collection, and where images are stored (S3 or MinIO).
 * NSFW per tag or collection is set in their editors, as on the website.
 */
export default function SettingsScreen() {
  const { palette } = usePrefs()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [images, setImages] = useState<Bookmark[]>([])
  const [collections, setCollections] = useState<Collection[]>([])
  const [storage, setStorage] = useState<Storage | null>(null)
  // The login wallpaper and the bucket serve the whole server: administrator only.
  const [admin, setAdmin] = useState(false)
  const [secret, setSecret] = useState("")
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState<"test" | "save" | null>(null)
  const [refetch, setRefetch] = useState<string | null>(null)

  // The website's « Fetch All »: every plume with an address, page re-read.
  const refetchAll = async () => {
    if (refetch === "running") return
    if (!(await confirmDestructive("Tout recharger ?", "Les pages sont relues pour compléter ce qui manque : images, titres et descriptions vides, icônes. Les images choisies et les textes modifiés à la main sont gardés.", "Recharger"))) return
    setRefetch("running")
    try {
      const r = await api<{ updated: number; failed: number }>("/api/bookmarks/refetch-all", { method: "POST" })
      setRefetch(`${r.updated} plume${r.updated > 1 ? "s" : ""} mise${r.updated > 1 ? "s" : ""} à jour${r.failed ? `, ${r.failed} en échec` : ""}.`)
    } catch (e) {
      setRefetch(e instanceof Error ? e.message : "Rechargement impossible")
    }
  }

  useEffect(() => {
    api<Settings>("/api/settings").then(setSettings).catch(() => {})
    // Wallpaper candidates: never NSFW, the sign-in page is public.
    api<Bookmark[]>("/api/bookmarks?hasImage=true&limit=30&nsfw=0&lens=none").then((d) => setImages(Array.isArray(d) ? d : [])).catch(() => {})
    api<Collection[]>("/api/collections?manage=1").then((d) => setCollections(Array.isArray(d) ? d : [])).catch(() => {})
    api<{ role: string }>("/api/account")
      .then((a) => {
        setAdmin(a.role === "admin")
        if (a.role === "admin") api<Storage>("/api/settings/storage").then(setStorage).catch(() => {})
      })
      .catch(() => {})
  }, [])

  const patch = useCallback((p: Partial<Settings>) => {
    setSettings((s) => s && { ...s, ...p })
    void api("/api/settings", { method: "PATCH", json: p }).catch(() => {})
  }, [])

  const storageBody = () => storage && { ...storage, secretAccessKey: secret || SECRET_PLACEHOLDER }
  const test = async () => {
    setBusy("test")
    setNote(null)
    try {
      const r = await api<{ ok: boolean; message: string }>("/api/settings/storage", { method: "POST", json: storageBody() })
      setNote({ ok: r.ok, text: r.message })
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Test impossible" })
    } finally {
      setBusy(null)
    }
  }
  const save = async () => {
    setBusy("save")
    setNote(null)
    try {
      const r = await api<Storage>("/api/settings/storage", { method: "PUT", json: storageBody() })
      setStorage(r)
      setSecret("")
      setNote({ ok: true, text: "Stockage enregistré. Les nouvelles images iront là." })
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Enregistrement impossible" })
    } finally {
      setBusy(null)
    }
  }

  if (!settings) return <SubScreen title="Réglages"><ActivityIndicator color={palette.teal} style={{ marginTop: 30 }} /></SubScreen>

  const tile = { width: 92, height: 92, borderRadius: 14, overflow: "hidden" as const }
  return (
    <SubScreen title="Réglages" meta="LES MÊMES QUE SUR LE SITE">
      {admin ? (
      <>
      <Label style={{ marginTop: 6 }}>Fond de l&apos;écran de connexion</Label>
      {/* One strip, scrolled sideways, so the page stays short. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }} style={{ marginHorizontal: -18 }}>
        <View style={{ width: 10 }} />
        <Pressable onPress={() => patch({ loginBackground: null })} accessibilityLabel="Aucun fond" style={[tile, { alignItems: "center", justifyContent: "center" }, raised(palette, 0.45)]}>
          <ImageOff size={20} color={palette.sub} />
          {settings.loginBackground ? null : <Check size={14} color={palette.teal} style={{ position: "absolute", top: 8, right: 8 }} />}
        </Pressable>
        {images.map((b) => {
          const on = settings.loginBackground === b.image
          return (
            <Pressable key={b.id} onPress={() => patch({ loginBackground: b.image ?? null })} accessibilityState={{ selected: on }} style={[tile, on ? { borderWidth: 3, borderColor: palette.teal } : null]}>
              <Thumb src={b.image} style={{ width: "100%", height: "100%" }} />
            </Pressable>
          )
        })}
        <View style={{ width: 10 }} />
      </ScrollView>
      <Muted style={{ fontSize: 12, marginTop: 6 }}>Affiché derrière le formulaire de connexion du site. Jamais une image NSFW.</Muted>
      </>
      ) : null}

      <Label style={{ marginTop: 22 }}>Collection du mur par défaut</Label>
      <Muted style={{ fontSize: 12, marginBottom: 8 }}>Ce que montre le mur quand aucun programme n&apos;est en cours.</Muted>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Pressable onPress={() => patch({ wallCollectionId: null })} style={[{ paddingHorizontal: 14, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" }, settings.wallCollectionId ? raised(palette, 0.45) : { backgroundColor: palette.ink }]}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: settings.wallCollectionId ? palette.sub : palette.paper }}>Toute la bibliothèque</Text>
        </Pressable>
      </View>
      <View style={{ marginTop: 6 }}>
        <CollectionChoice collections={collections} chosen={settings.wallCollectionId ? [settings.wallCollectionId] : []} onToggle={(id) => patch({ wallCollectionId: settings.wallCollectionId === id ? null : id })} />
      </View>

      <Label style={{ marginTop: 22 }}>Infos des plumes</Label>
      <Muted style={{ fontSize: 12, marginBottom: 8, lineHeight: 17 }}>
        Relit la page de chaque plume avec une adresse pour mettre à jour titre, description, image et icône du site. Peut prendre plusieurs minutes.
      </Muted>
      <Button label={refetch === "running" ? "Rechargement…" : "Tout recharger"} kind="ghost" onPress={() => void refetchAll()} />
      {refetch && refetch !== "running" ? <Text style={{ marginTop: 8, fontSize: 13, color: palette.sub }}>{refetch}</Text> : null}

      {admin ? (
      <>
      <Label style={{ marginTop: 22 }}>Stockage des images</Label>
      {!storage ? (
        <ActivityIndicator color={palette.teal} />
      ) : storage.lockedByEnv ? (
        <Muted style={{ fontSize: 12.5, lineHeight: 18 }}>
          Défini par les variables d&apos;environnement du serveur (bucket {storage.bucket}). Il se change là-bas, pas depuis l&apos;app.
        </Muted>
      ) : (
        <>
          <Muted style={{ fontSize: 12.5, lineHeight: 18, marginBottom: 8 }}>
            {storage.configured ? `Images envoyées vers ${storage.effectivePublicBaseUrl || storage.bucket}.` : "Aucun stockage externe : les images restent sur le serveur, dans public/uploads."}
          </Muted>
          {FIELDS.map((f) => (
            <View key={f.key} style={{ marginBottom: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: palette.sub, marginBottom: 4, marginLeft: 4 }}>{f.label}</Text>
              <Field
                value={String(storage[f.key] ?? "")}
                onChangeText={(v) => setStorage((s) => s && { ...s, [f.key]: v })}
                placeholder={f.placeholder}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {f.hint ? <Text style={{ fontSize: 11, color: alpha(palette.sub, 0.85), marginTop: 3, marginLeft: 4 }}>{f.hint}</Text> : null}
            </View>
          ))}
          <Text style={{ fontSize: 12, fontWeight: "700", color: palette.sub, marginBottom: 4, marginLeft: 4 }}>Clé secrète</Text>
          <Field value={secret} onChangeText={setSecret} placeholder={storage.hasSecret ? "Enregistrée, laisser vide pour la garder" : ""} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          <List style={{ marginTop: 10 }}>
            <Row first label="Style d'adresse « path »" sub="Indispensable pour MinIO" right={<Toggle value={storage.forcePathStyle} onChange={(v) => setStorage((s) => s && { ...s, forcePathStyle: v })} />} />
          </List>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
            <Button label={busy === "test" ? "Test…" : "Tester"} kind="ghost" onPress={() => void test()} style={{ flex: 1 }} />
            <Button label={busy === "save" ? "…" : "Enregistrer"} onPress={() => void save()} style={{ flex: 1 }} />
          </View>
          {note ? <Text style={{ marginTop: 10, color: note.ok ? palette.green : palette.coral, fontSize: 13 }}>{note.text}</Text> : null}
        </>
      )}
      </>
      ) : null}
    </SubScreen>
  )
}
