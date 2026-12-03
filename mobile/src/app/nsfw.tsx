import { useEffect, useState } from "react"
import { Platform, Pressable, View } from "react-native"
import { Globe, Lock, X } from "lucide-react-native"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Button, Field, Label, List, Muted, Row, Segmented, Toggle } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api, ApiError } from "@/lib/session"

interface Site { domain: string; unicode: string }

const TIMEOUTS = [
  { key: "5", label: "5 min" },
  { key: "15", label: "15" },
  { key: "30", label: "30" },
  { key: "60", label: "1 h" },
  { key: "0", label: "Jamais" },
]

/**
 * Plus → Protection NSFW: the code and the timeout guarding « Visible » (the
 * server enforces both, its lib/nsfw-lock.ts), the fingerprint that may type
 * the code here, and the account's sensitive sites.
 */
export default function NsfwSettings() {
  const { palette, nsfwLock, nsfwTimeout, setNsfwTimeout, lockNow, ensureUnlocked, pinBiometric, setPinBiometric, setNsfwSites, nsfwSuggest, setNsfwSuggest, refreshSettings } = usePrefs()
  const [sites, setSites] = useState<Site[] | null>(null)
  const [domain, setDomain] = useState("")
  const [editing, setEditing] = useState<"set" | "remove" | null>(null)
  const [password, setPassword] = useState("")
  const [pin, setPin] = useState("")
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  // The countdown ticks on its own: the deadline itself is the server's.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!nsfwLock.expiresAt) return
    const t = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(t)
  }, [nsfwLock.expiresAt])

  useEffect(() => {
    api<{ sites: Site[] }>("/api/nsfw/sites")
      .then((r) => setSites(r.sites))
      .catch(() => setSites([]))
  }, [])

  const keepSites = (list: Site[]) => {
    setSites(list)
    setNsfwSites(list.map((s) => s.domain))
  }

  const addSite = async () => {
    setNote(null)
    try {
      const r = await api<{ sites: Site[] }>("/api/nsfw/sites", { method: "POST", json: { domain } })
      keepSites(r.sites)
      setDomain("")
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Ajout impossible." })
    }
  }

  const removeSite = async (d: string) => {
    setNote(null)
    const send = () => api<{ sites: Site[] }>(`/api/nsfw/sites?domain=${encodeURIComponent(d)}`, { method: "DELETE" })
    try {
      keepSites((await send()).sites)
    } catch (e) {
      // With a code, removing a site needs the window.
      if (e instanceof ApiError && e.status === 403 && (await ensureUnlocked("Retirer une protection"))) keepSites((await send()).sites)
      else setNote({ ok: false, text: e instanceof Error ? e.message : "Retrait impossible." })
    }
  }

  const savePin = async () => {
    setNote(null)
    try {
      if (editing === "set") await api("/api/nsfw/pin", { method: "PUT", json: { password, pin } })
      else await api("/api/nsfw/pin", { method: "DELETE", json: { password } })
      setNote({ ok: true, text: editing === "set" ? "Code enregistré. Le contenu sensible est re-masqué." : "Code supprimé." })
      setEditing(null)
      setPassword("")
      setPin("")
      await refreshSettings()
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Enregistrement impossible." })
    }
  }

  const left = nsfwLock.expiresAt ? Math.max(0, Math.ceil((new Date(nsfwLock.expiresAt).getTime() - now) / 60_000)) : null

  return (
    <SubScreen title="Protection NSFW">
      <Label>Re-masquer après (sans activité)</Label>
      <Segmented
        height={44}
        accessibilityLabel="Re-masquer après"
        value={String(nsfwTimeout)}
        onChange={async (v) => {
          if (!(await setNsfwTimeout(Number(v)))) setNote({ ok: false, text: "Délai inchangé : entre ton code pour l'allonger." })
        }}
        options={TIMEOUTS}
      />

      <Label style={{ marginTop: 14 }}>Code</Label>
      <List>
        <Row first label={nsfwLock.pin ? "Code demandé" : "Aucun code"} sub="Pour afficher le contenu sensible, ici et sur le site" right={null} />
        <Row label={nsfwLock.pin ? "Changer le code" : "Définir un code"} onPress={() => setEditing(editing === "set" ? null : "set")} />
        {nsfwLock.pin ? <Row label="Supprimer le code" tone="coral" onPress={() => setEditing(editing === "remove" ? null : "remove")} /> : null}
        {nsfwLock.pin && Platform.OS !== "web" ? (
          <Row
            label="Empreinte pour le code"
            sub="Le téléphone garde le code, ton empreinte le donne"
            right={<Toggle value={pinBiometric} onChange={(v) => void setPinBiometric(v)} />}
          />
        ) : null}
      </List>
      {editing ? (
        <View style={{ gap: 8, marginTop: 10 }}>
          <Field placeholder="Mot de passe du compte" secureTextEntry value={password} onChangeText={setPassword} autoCapitalize="none" />
          {editing === "set" ? (
            <Field placeholder="Nouveau code (4 à 6 chiffres)" secureTextEntry keyboardType="number-pad" maxLength={6} value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ""))} />
          ) : null}
          <Button label={editing === "set" ? "Enregistrer le code" : "Supprimer le code"} disabled={!password || (editing === "set" && !/^\d{4,6}$/.test(pin))} onPress={() => void savePin()} />
        </View>
      ) : null}

      {nsfwLock.unlocked && (nsfwLock.pin || nsfwLock.timeout) ? (
        <List style={{ marginTop: 14 }}>
          <Row
            first
            icon={<Lock size={18} color={palette.ink} />}
            label="Verrouiller maintenant"
            sub={left !== null ? `Déverrouillé : re-masqué dans ${left} min sans activité` : "Déverrouillé sur ce téléphone"}
            onPress={() => void lockNow()}
          />
        </List>
      ) : null}

      <Label style={{ marginTop: 18 }}>Sites sensibles</Label>
      <List>
        {sites === null ? (
          <Row first label="…" />
        ) : sites.length === 0 ? (
          <Row first label="Aucun site" />
        ) : (
          sites.map((s, i) => (
            <Row
              key={s.domain}
              first={i === 0}
              icon={<Globe size={18} color={palette.coral} />}
              label={s.unicode}
              right={
                <Pressable onPress={() => void removeSite(s.domain)} accessibilityLabel={`Retirer ${s.unicode}`} hitSlop={10}>
                  <X size={18} color={palette.sub} />
                </Pressable>
              }
            />
          ))
        )}
      </List>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        <Field placeholder="onlyfans.com" value={domain} onChangeText={setDomain} autoCapitalize="none" autoCorrect={false} containerStyle={{ flex: 1 }} onSubmitEditing={() => void addSite()} />
        <Button label="Ajouter" kind="ghost" disabled={!domain.trim()} onPress={() => void addSite()} />
      </View>
      <Muted style={{ fontSize: 12, lineHeight: 18, marginTop: 6 }}>
        Toute plume dont le lien est sur ce site, ou un de ses sous-domaines, est sensible. « notonlyfans.com » n&apos;est pas « onlyfans.com ».
      </Muted>

      <List style={{ marginTop: 14 }}>
        <Row first label="Suggérer pour les sites adultes" sub="« Marquer comme sensible ? » à l'ajout, décidé sur le téléphone" right={<Toggle value={nsfwSuggest} onChange={setNsfwSuggest} />} />
      </List>

      {note ? (
        <Text accessibilityRole={note.ok ? undefined : "alert"} style={{ marginTop: 10, fontSize: 13, color: note.ok ? palette.teal : palette.coral }}>
          {note.text}
        </Text>
      ) : null}
      <Muted style={{ fontSize: 12, lineHeight: 18, marginTop: 10 }}>
        Le serveur fait foi : passé le délai, ou sans le code, il ne renvoie plus rien de sensible en clair. Le mode panique ferme aussi la
        fenêtre ouverte par le code. Code oublié : redéfinis-le avec ton mot de passe.
      </Muted>
    </SubScreen>
  )
}
