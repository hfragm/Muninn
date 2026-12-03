import Constants from "expo-constants"
import { router } from "expo-router"
import { ArrowDownUp, Ban, BarChart2, Bell, Sprout, ChevronRight, CloudCheck, Glasses, Inbox, Shuffle, CalendarClock, LogOut, Monitor, Settings, Tag, UserRound, Users } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { Linking, Pressable, ScrollView, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Label, List, Muted, Row, Segmented, Title, Toggle } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { useRefreshOnReturn } from "@/lib/refresh"
import { askLocation } from "@/lib/place"
import { api, useSession } from "@/lib/session"
import { alpha, fonts, inset, raised } from "@/lib/theme"
import type { Lens } from "@/lib/types"
import { ask } from "@/components/Dialog"
import { confirmDestructive } from "@/lib/confirm"
import { deviceHasLock } from "@/lib/biometric"
import { refreshUnread, useUnread } from "@/lib/unread"

const SOURCE_URL = "https://github.com/hfragm/muninn"
const TRIGGER_LABEL = { lists: "Listes", discover: "Collections", title: "Titre", shake: "Secouer" } as const

/** Everything the web sidebar held besides the tabs. */
export default function More() {
  const prefs = useSession()
  const { fabStyle, setFabStyle, photoPlace, setPhotoPlace, palette, isDark, setTheme, nsfwParams, nsfwMode, setNsfwMode, veilOnLeave, setVeilOnLeave, nsfwLockedBy, panic, panicLocked, appLock, setAppLock, refreshSettings, reminder, setReminder, namesParams } = usePrefs()
  // Turning the lock on with no phone lock would protect nothing: say so first.
  const turnLock = async (on: boolean) => {
    if (on && !(await deviceHasLock())) {
      const go = await ask(
        "Ton téléphone n'a pas de verrou",
        "Sans code, schéma ni empreinte sur le téléphone, ce verrou laisse entrer tout le monde. Ajoute d'abord un verrouillage d'écran dans les réglages d'Android.",
        [
          { key: "cancel", label: "Plus tard", kind: "cancel" },
          { key: "on", label: "Activer quand même", kind: "primary" },
        ]
      )
      if (go !== "on") return
    }
    await setAppLock(on)
  }
  const [reminderNote, setReminderNote] = useState<string | null>(null)
  const insets = useSafeAreaInsets()
  const [counts, setCounts] = useState<{ total?: number; totalTags?: number; totalCollections?: number }>({})
  const [lens, setLens] = useState<string>("")
  const [stale, setStale] = useState<number | null>(null)
  const [requests, setRequests] = useState(0)
  const unread = useUnread()
  // The legal pages are the hosted service's: linked only when the server says
  // it is that service (`legal.consent`). A server too old to say still links them.
  const [hostedLegal, setHostedLegal] = useState(false)
  useEffect(() => {
    fetch(`${prefs.server}/api/settings/public`, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { legal?: { consent?: boolean } } | null) => setHostedLegal(!!d && (d.legal ? !!d.legal.consent : true)))
      .catch(() => setHostedLegal(false))
  }, [prefs.server])

  const loadCounts = useCallback(() => {
    void refreshSettings()
    api<typeof counts>(`/api/stats?${namesParams()}`).then(setCounts).catch(() => {})
    // Élagage moved here from the tab bar: show how many wait to be pruned.
    // Hidden NSFW in "Voilé", like the Élagage screen itself.
    const p = nsfwParams()
    if (nsfwMode === "veiled") p.set("nsfw", "0")
    api<{ totalStale?: number }>(`/api/bookmarks/review?limit=1&${p}`)
      .then((d) => setStale(d.totalStale ?? 0))
      .catch(() => {})
    // Friend requests waiting for an answer, on the Amis row.
    api<{ incoming: unknown[] }>("/api/friends")
      .then((d) => setRequests(d.incoming.length))
      .catch(() => {})
    void refreshUnread()
    api<{ lenses: Lens[]; activeLensId: string | null }>("/api/lenses")
      .then((d) => setLens(d.lenses.find((l) => l.id === d.activeLensId)?.name ?? ""))
      .catch(() => {})
  }, [refreshSettings, nsfwParams, namesParams, nsfwMode])
  useEffect(() => {
    loadCounts()
  }, [loadCounts])
  // After pruning in Élagage, or changes on the website: counts follow.
  useRefreshOnReturn(loadCounts)

  const ic = (Icon: typeof Tag, tone?: string) => <Icon size={tone ? 19 : 15} color={tone ?? palette.teal} strokeWidth={2} />
  const chevron = <ChevronRight size={15} color={alpha(palette.ink, 0.35)} />
  const section = (label: string) => <Label style={{ marginTop: 10, marginBottom: -2, marginLeft: 8 }}>{label}</Label>
  const orange = "#FF7A1A"

  return (
    <ScrollView style={{ flex: 1, backgroundColor: palette.paper }} contentContainerStyle={{ paddingTop: insets.top + 6, paddingHorizontal: 18, paddingBottom: 120, gap: 12 }}>
      <Title>Plus</Title>

      {/* What friends did: first, it is the news. */}
      <List style={{ padding: 6 }}>
        <Row
          first
          icon={ic(Bell, palette.coral)}
          tint={palette.coral}
          badge
          label="Notifications"
          value={unread ? `${unread > 99 ? "99+" : unread} non lue${unread > 1 ? "s" : ""}` : undefined}
          onPress={() => router.push("/notifications")}
          right={chevron}
        />
        <Row icon={ic(Inbox, palette.prune)} tint={palette.prune} label="Plumes reçues" sub="Partagées par tes amis" onPress={() => router.push("/received")} right={chevron} />
      </List>

      <List style={{ padding: 6 }}>
        <Row
          first
          icon={ic(Sprout, palette.teal)}
          tint={palette.teal}
          badge
          label="Élagage"
          value={stale === null ? undefined : stale ? `${stale} à trier` : "rien à trier"}
          onPress={() => router.push("/review")}
          right={chevron}
        />
        <Row icon={ic(Shuffle, palette.prune)} tint={palette.prune} label="Découvrir" onPress={() => router.push("/discover")} right={chevron} />
        <Row icon={ic(Tag, palette.orange)} tint={palette.orange} label="Tags" value={counts.totalTags?.toString()} onPress={() => router.push("/tags")} right={chevron} />
        <Row icon={ic(Glasses, palette.ciel)} tint={palette.ciel} label="Lentilles" value={lens ? `${lens} · active` : "aucune active"} onPress={() => router.push("/lenses")} right={chevron} />
        <Row icon={ic(BarChart2, palette.prune)} tint={palette.prune} label="Statistiques" value={counts.total?.toString()} onPress={() => router.push("/stats")} right={chevron} />
      </List>

      <List style={{ padding: 6 }}>
        <Row first icon={ic(Monitor, palette.ciel)} tint={palette.ciel} label="Mur" sub="Diaporama plein écran" right={chevron} onPress={() => router.push("/wall")} />
        <Row icon={ic(CalendarClock, palette.ciel)} tint={palette.ciel} label="Programmes du mur" right={chevron} onPress={() => router.push("/wall-programs")} />
        <Row icon={ic(Users, palette.teal)} tint={palette.teal} label="Amis" value={requests ? `${requests} demande${requests > 1 ? "s" : ""}` : undefined} right={chevron} onPress={() => router.push("/friends")} />
        <Row icon={ic(Ban, palette.sub)} tint={palette.sub} label="Comptes bloqués" right={chevron} onPress={() => router.push("/blocked")} />
        <Row icon={ic(UserRound, palette.sub)} tint={palette.sub} label="Compte" right={chevron} onPress={() => router.push("/account")} />
        <Row icon={ic(Settings, palette.sub)} tint={palette.sub} label="Réglages" right={chevron} onPress={() => router.push("/settings")} />
        <Row icon={ic(ArrowDownUp, palette.sub)} tint={palette.sub} label="Importer / exporter" sub="Favoris des navigateurs (.html)" right={chevron} onPress={() => router.push("/import-export")} />
      </List>

      {section("Apparence")}
      <List style={{ paddingHorizontal: 6 }}>
        <Row first label="Thème sombre" sub="Palette Nuit" right={<Toggle value={isDark} color={palette.prune} onChange={(v) => setTheme(v ? "dark" : "light")} />} />
      </List>
      <Text style={{ fontSize: 13, fontWeight: "700", color: palette.sub, marginTop: 4, marginLeft: 8 }}>Bouton +</Text>
      <Segmented
        accessibilityLabel="Style du bouton +"
        value={fabStyle}
        onChange={setFabStyle}
        options={[
          { key: "neu", label: "Relief" },
          { key: "paper", label: "Papier" },
          { key: "discs", label: "Disques" },
        ]}
      />

      {section("Contenu NSFW")}
      <Segmented
        accessibilityLabel="Contenu NSFW"
        disabled={!!nsfwLockedBy}
        value={nsfwMode}
        onChange={(m) => void setNsfwMode(m)}
        options={[
          { key: "hidden", label: "Masqué" },
          { key: "veiled", label: "Voilé" },
          { key: "visible", label: "Visible" },
        ]}
      />
      {nsfwLockedBy ? <Muted style={{ fontSize: 12, marginTop: -4, marginLeft: 8 }}>Forcé par la lentille {nsfwLockedBy.lens}.</Muted> : null}
      {/* Next to the switch it explains, not at the bottom of the page. */}
      {panicLocked ? (
        <Muted style={{ fontSize: 12, marginTop: -4, marginLeft: 8 }}>Contenu masqué par le mode panique. Réactiver demande ton empreinte.</Muted>
      ) : null}
      {nsfwMode === "veiled" ? (
        <Muted style={{ fontSize: 12, lineHeight: 17, marginTop: -4, marginHorizontal: 8 }}>
          Images floutées, titres cachés : appuie longuement sur « Maintenir pour voir ». Élagage, le widget et le site restent masqués.
        </Muted>
      ) : null}

      {section("Confidentialité")}
      <List style={{ paddingHorizontal: 6 }}>
        <Row first label="Verrouillage biométrique" sub="Empreinte au retour dans l'app" right={<Toggle value={appLock} color={orange} onChange={(v) => void turnLock(v)} />} />
        <Row
          label="Lieu des photos"
          sub="Garde l'endroit où une photo a été prise"
          right={
            <Toggle
              value={photoPlace}
              color={palette.teal}
              onChange={async (v) => {
                // The photo's own position needs no permission; the phone's, as a fallback, does.
                if (v) await askLocation().catch(() => false)
                setPhotoPlace(v)
              }}
            />
          }
        />
        <Row label="Voiler en quittant" sub="Repasse en Voilé à la sortie" right={<Toggle value={veilOnLeave} color={palette.fuchsia} onChange={setVeilOnLeave} />} />
        <Row
          label="Protection NSFW"
          sub="Code, re-masquage, sites sensibles"
          right={chevron}
          onPress={() => router.push("/nsfw")}
        />
        <Row
          label="Mode panique"
          sub={!panic.enabled ? "Désactivé" : panic.trigger === "shake" ? "Secouer le téléphone" : `${panic.taps} taps sur ${TRIGGER_LABEL[panic.trigger]}`}
          right={chevron}
          onPress={() => router.push("/panic")}
        />
        <Row
          label="Rappel Élagage"
          sub={`Dès ${reminder.threshold} plumes à trier`}
          right={
            <Toggle
              value={reminder.enabled}
              color={palette.teal}
              onChange={async (v) => {
                setReminderNote(null)
                if (!(await setReminder({ enabled: v }))) setReminderNote("Autorise les notifications de Muninn dans les réglages Android.")
              }}
            />
          }
        />
        {reminder.enabled ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingBottom: 14 }}>
            <Text style={{ fontSize: 12, color: palette.sub, flex: 1 }}>Seuil</Text>
            {([10, 25, 50] as const).map((n) => {
              const on = reminder.threshold === n
              return (
                <Pressable
                  key={n}
                  onPress={() => void setReminder({ threshold: n })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[{ width: 46, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" }, on ? raised(palette, 0.45) : inset(palette)]}
                >
                  <Text style={{ fontFamily: fonts.monoMedium, fontSize: 12, color: on ? palette.teal : palette.sub }}>{n}</Text>
                </Pressable>
              )
            })}
          </View>
        ) : null}
      </List>
      {reminderNote ? <Muted style={{ fontSize: 12, marginTop: -4, marginLeft: 8 }}>{reminderNote}</Muted> : null}

      <List>
        <Row first icon={ic(LogOut, palette.coral)} tone="coral" label="Se déconnecter"
          onPress={async () => {
            if (await confirmDestructive("Se déconnecter ?", "Il faudra saisir de nouveau ton e-mail et ton mot de passe.", "Se déconnecter")) void prefs.signOut()
          }}
        />
      </List>

      <View style={{ alignItems: "center", gap: 4, marginTop: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <CloudCheck size={12} color={alpha(palette.ink, 0.35)} />
          <Text style={{ fontSize: 11, color: alpha(palette.ink, 0.35) }} numberOfLines={1}>
            {prefs.email} · {prefs.server.replace(/^https?:\/\//, "")}
          </Text>
        </View>
        {hostedLegal && (
          <Text onPress={() => void Linking.openURL(`${prefs.server}/legal/mentions`)} style={{ fontSize: 11, color: alpha(palette.ink, 0.35) }}>
            Mentions légales · Conditions · Confidentialité
          </Text>
        )}
        {/* The source stays one tap away. */}
        <Text onPress={() => void Linking.openURL(SOURCE_URL)} style={{ fontSize: 11, color: alpha(palette.ink, 0.35) }}>
          Code source · v{Constants.expoConfig?.version}
        </Text>
        {/* OpenMoji is CC BY-SA 4.0: its credit must be shown where its emojis are used. */}
        <Text onPress={() => void Linking.openURL("https://openmoji.org")} style={{ fontSize: 11, color: alpha(palette.ink, 0.35), textAlign: "center" }}>
          Icônes : OpenMoji (CC BY-SA 4.0), Lucide, Iconoir
        </Text>
      </View>
    </ScrollView>
  )
}
