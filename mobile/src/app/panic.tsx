import { Check } from "lucide-react-native"
import { SubScreen } from "@/components/SubScreen"
import { Label, List, Muted, Row, Segmented, Toggle } from "@/components/ui"
import { usePrefs, type PanicTrigger } from "@/lib/prefs"

const TRIGGERS: { value: PanicTrigger; label: string }[] = [
  { value: "lists", label: "Onglet Listes" },
  { value: "discover", label: "Onglet Collections" },
  { value: "title", label: "Titre de l'accueil" },
  { value: "shake", label: "Secouer le téléphone" },
]

/**
 * Panic mode settings.
 *
 * The gesture hides NSFW everywhere, silently. These choices are per phone;
 * the NSFW switch it flips is the server's, so the website follows.
 */
export default function PanicSettings() {
  const { palette, panic, setPanic } = usePrefs()
  return (
    <SubScreen title="Mode panique">
      <List>
        <Row first label="Activé" right={<Toggle value={panic.enabled} onChange={(enabled) => setPanic({ enabled })} />} />
      </List>

      <Label style={{ marginTop: 14 }}>Déclencheur</Label>
      <List>
        {TRIGGERS.map((t, i) => (
          <Row
            key={t.value}
            first={i === 0}
            label={t.label}
            onPress={() => setPanic({ trigger: t.value })}
            right={panic.trigger === t.value ? <Check size={16} color={palette.teal} /> : null}
          />
        ))}
      </List>

      {panic.trigger !== "shake" ? (
        <>
          <Label style={{ marginTop: 14 }}>Nombre de taps</Label>
          <Segmented
            height={44}
            accessibilityLabel="Nombre de taps"
            value={String(panic.taps)}
            onChange={(v) => setPanic({ taps: Number(v) as 2 | 3 | 4 })}
            options={[
              { key: "2", label: "2" },
              { key: "3", label: "3" },
              { key: "4", label: "4" },
            ]}
          />
        </>
      ) : null}

      <Label style={{ marginTop: 14 }}>Ensuite</Label>
      <List>
        <Row first label="Masquer le NSFW partout" right={<Toggle value disabled onChange={() => {}} />} />
        <Row label="Revenir à l'accueil" right={<Toggle value={panic.goHome} onChange={(goHome) => setPanic({ goHome })} />} />
        <Row label="Vider recherche et filtres" right={<Toggle value={panic.clearFilters} onChange={(clearFilters) => setPanic({ clearFilters })} />} />
        <Row label="Empreinte pour réafficher" right={<Toggle value={panic.requireBiometric} onChange={(requireBiometric) => setPanic({ requireBiometric })} />} />
      </List>

      <Label style={{ marginTop: 14 }}>En permanence</Label>
      <List>
        <Row first label="Masquer dans les apps récentes" right={<Toggle value={panic.hideInRecents} onChange={(hideInRecents) => setPanic({ hideInRecents })} />} />
      </List>
      <Muted style={{ fontSize: 12, lineHeight: 18, marginTop: 4 }}>
        L&apos;aperçu de Muninn devient blanc quand tu changes d&apos;app, même sans mode panique. Android ne sait le faire
        qu&apos;en bloquant aussi les captures d&apos;écran dans Muninn.
      </Muted>

      <Muted style={{ fontSize: 12, lineHeight: 18, marginTop: 8 }}>
        Aucun message à l&apos;écran, seulement une vibration. Le réglage NSFW est enregistré sur le serveur : le site le masque
        aussi. Sur le téléphone, le masquage passe par-dessus une lentille qui forcerait l&apos;affichage. Les accès ouverts par le
        code se ferment partout : réafficher redemande le code, y compris pour une plume marquée sensible ou d&apos;un site sensible.
        {panic.trigger !== "shake" && panic.trigger !== "title" ? " Un tap seul sur cet onglet l'ouvre toujours, avec un court délai." : ""}
      </Muted>
    </SubScreen>
  )
}
