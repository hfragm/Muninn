import { ChevronDown, ChevronUp } from "lucide-react-native"
import { useEffect, useState } from "react"
import { Pressable, View } from "react-native"
import Animated, { LinearTransition } from "react-native-reanimated"
import { Text } from "@/components/Text"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { alpha, raised } from "@/lib/theme"
import { Sheet } from "./Sheet"

export interface ReorderItem {
  id: string
  name: string
  icon: React.ReactNode
}

/**
 * Put my lists or my collection folders in the order I want: each row moves
 * up or down one place, rows slide to their new spot, and « Enregistrer »
 * sends the whole order at once (PUT {endpoint} { ids }).
 */
export function ReorderSheet({
  visible,
  title,
  items,
  endpoint,
  onClose,
  onSaved,
}: {
  visible: boolean
  title: string
  items: ReorderItem[]
  endpoint: string
  onClose: () => void
  onSaved: () => void
}) {
  const { palette } = usePrefs()
  const [order, setOrder] = useState(items)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (visible) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset only when the sheet opens, by design
      setOrder(items)
      setError(null)
    }
    // Only when the sheet opens: later list refreshes must not undo moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= order.length) return
    const next = [...order]
    ;[next[i], next[j]] = [next[j], next[i]]
    setOrder(next)
  }
  const changed = order.some((o, i) => o.id !== items[i]?.id)

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await api(endpoint, { method: "PUT", json: { ids: order.map((o) => o.id) } })
      onSaved()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de l'enregistrement")
    } finally {
      setBusy(false)
    }
  }

  const arrow = (on: boolean, onPress: () => void, label: string, Icon: typeof ChevronUp) => (
    <Pressable
      onPress={on ? onPress : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !on }}
      hitSlop={4}
      style={({ pressed }) => [
        { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", opacity: on ? 1 : 0.3, transform: [{ scale: pressed ? 0.9 : 1 }] },
        on ? raised(palette, 0.45) : null,
      ]}
    >
      <Icon size={18} color={palette.ink} strokeWidth={2.4} />
    </Pressable>
  )

  return (
    <Sheet visible={visible} title={title} action={busy ? "…" : "Enregistrer"} actionDisabled={busy || !changed} onAction={save} onClose={onClose}>
      {order.map((o, i) => (
        <Animated.View
          key={o.id}
          layout={LinearTransition.springify().damping(18)}
          style={[{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 20, paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8 }, raised(palette, 0.35)]}
        >
          <Text style={{ width: 20, fontSize: 12, fontWeight: "800", color: alpha(palette.ink, 0.35), textAlign: "center" }}>{i + 1}</Text>
          <View style={{ width: 30, alignItems: "center" }}>{o.icon}</View>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: "700", color: palette.ink }}>
            {o.name}
          </Text>
          {arrow(i > 0, () => move(i, -1), `Monter ${o.name}`, ChevronUp)}
          {arrow(i < order.length - 1, () => move(i, 1), `Descendre ${o.name}`, ChevronDown)}
        </Animated.View>
      ))}
      {error ? <Text style={{ color: palette.coral, marginTop: 10 }}>{error}</Text> : null}
    </Sheet>
  )
}
