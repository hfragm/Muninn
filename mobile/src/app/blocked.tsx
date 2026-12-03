import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, View } from "react-native"
import { Avatar } from "@/components/Avatar"
import { notice, toast } from "@/components/Dialog"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { List, Muted, Row } from "@/components/ui"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { raised } from "@/lib/theme"
import type { PublicUser } from "@/lib/types"

/**
 * Comptes bloqués, as in the website's settings: the accounts I blocked,
 * and Débloquer. A friendship that blocking ended does not come back.
 */
export default function BlockedScreen() {
  const { palette } = usePrefs()
  const [people, setPeople] = useState<PublicUser[] | null>(null)

  const load = useCallback(() => {
    api<PublicUser[]>("/api/blocks")
      .then((d) => setPeople(Array.isArray(d) ? d : []))
      .catch(() => setPeople([]))
  }, [])
  useEffect(load, [load])

  const unblock = async (p: PublicUser) => {
    try {
      await api(`/api/blocks/${p.id}`, { method: "DELETE" })
      setPeople((all) => all?.filter((x) => x.id !== p.id) ?? null)
      toast(`@${p.username} est débloqué·e`)
    } catch {
      void notice("Impossible de débloquer", "Vérifie la connexion et réessaie.")
    }
  }

  return (
    <SubScreen title="Bloqués">
      <Muted style={{ fontSize: 13, marginBottom: 12, marginHorizontal: 4 }}>
        Un compte bloqué ne peut plus te demander en ami, te partager de plume ni t&apos;envoyer de notification, et vous ne voyez plus le profil ni les listes
        l&apos;un de l&apos;autre. Il n&apos;en est pas informé. Débloquer ne rétablit pas une amitié.
      </Muted>
      {people === null ? (
        <ActivityIndicator color={palette.teal} style={{ marginTop: 20 }} />
      ) : people.length === 0 ? (
        <View style={[{ borderRadius: 22, padding: 20, alignItems: "center" }, raised(palette, 0.6)]}>
          <Muted>Aucun compte bloqué.</Muted>
        </View>
      ) : (
        <List>
          {people.map((p, i) => (
            <Row
              key={p.id}
              first={i === 0}
              icon={<Avatar src={p.avatar} name={p.displayName || p.username} size={30} />}
              label={p.displayName || `@${p.username}`}
              sub={p.displayName ? `@${p.username}` : undefined}
              // The whole row unblocks: a button inside a row is not reliably pressable.
              onPress={() => void unblock(p)}
              right={
                <View style={[{ height: 34, borderRadius: 17, paddingHorizontal: 14, justifyContent: "center" }, raised(palette, 0.5)]}>
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: palette.ink }}>Débloquer</Text>
                </View>
              }
            />
          ))}
        </List>
      )}
    </SubScreen>
  )
}
