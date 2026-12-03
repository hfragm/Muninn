import { Minus, Plus } from "lucide-react-native"
import { Pressable, View } from "react-native"
import { usePrefs } from "@/lib/prefs"
import { alpha, inset, raised, tagColor } from "@/lib/theme"
import type { Collection, Tag } from "@/lib/types"
import { ItemIcon } from "./ItemIcon"
import { Text } from "./Text"
import { Chip, Label, Muted, Toggle } from "./ui"

/**
 * Fields shared by the rules of a lens and of a wall programme: which tags
 * and collections to keep or leave out, and when the rule is in force.
 * Same semantics as the website (lib/schedule.ts): tags by name,
 * collections by id, hours 0-23 in the server's time, days 0 = Sunday.
 */

/** Chips of tags, coloured as everywhere else; a tag chosen on one side leaves the other. */
export function TagChoice({ tags, chosen, onToggle, tone }: { tags: Tag[]; chosen: string[]; onToggle: (name: string) => void; tone?: "exclude" }) {
  const { palette, shownName } = usePrefs()
  if (!tags.length) return <Muted style={{ fontSize: 12.5 }}>Aucun tag pour l&apos;instant.</Muted>
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {tags.map((t) => {
        const on = chosen.includes(t.name)
        const c = tone === "exclude" ? palette.coral : tagColor(palette, t.color)
        return (
          <Pressable
            key={t.id}
            onPress={() => onToggle(t.name)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            style={{ borderRadius: 999, borderWidth: 1, borderColor: alpha(c, on ? 0.9 : 0.25), backgroundColor: alpha(c, on ? 0.16 : 0.05), paddingHorizontal: 11, paddingVertical: 6 }}
          >
            <Text style={{ color: on ? c : palette.sub, fontSize: 13, fontWeight: on ? "700" : "500", textDecorationLine: tone === "exclude" && on ? "line-through" : "none" }}>#{shownName("tag", t)}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export function CollectionChoice({ collections, chosen, onToggle }: { collections: Collection[]; chosen: string[]; onToggle: (id: string) => void }) {
  const { palette, shownName } = usePrefs()
  if (!collections.length) return <Muted style={{ fontSize: 12.5 }}>Aucune collection pour l&apos;instant.</Muted>
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {collections.map((c) => {
        const on = chosen.includes(c.id)
        return <Chip key={c.id} left={<ItemIcon icon={c.icon} fallback="📁" size={15} color={on ? palette.paper : palette.sub} />} label={shownName("collection", c)} on={on} onPress={() => onToggle(c.id)} />
      })}
    </View>
  )
}

/** Add or remove `v` from a list. */
export const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

const DAYS = [
  { d: 1, l: "L" },
  { d: 2, l: "M" },
  { d: 3, l: "M" },
  { d: 4, l: "J" },
  { d: 5, l: "V" },
  { d: 6, l: "S" },
  { d: 0, l: "D" },
]

export interface Schedule {
  startHour: number | null
  endHour: number | null
  days: number[]
}

/** A round raised button with a sunk value between: −  9 h  + */
function HourStepper({ value, onChange, label }: { value: number; onChange: (h: number) => void; label: string }) {
  const { palette } = usePrefs()
  const btn = (Icon: typeof Plus, d: number, a11y: string) => (
    <Pressable onPress={() => onChange((value + d + 24) % 24)} accessibilityLabel={a11y} hitSlop={6} style={[{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" }, raised(palette, 0.45)]}>
      <Icon size={16} color={palette.ink} />
    </Pressable>
  )
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 6 }}>
      <Text style={{ fontSize: 11, fontWeight: "800", letterSpacing: 0.8, color: palette.sub }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {btn(Minus, -1, `${label} : une heure plus tôt`)}
        <View style={[{ minWidth: 58, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" }, inset(palette)]}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: palette.ink }}>{value} h</Text>
        </View>
        {btn(Plus, 1, `${label} : une heure plus tard`)}
      </View>
    </View>
  )
}

/**
 * When the rule applies: all day, or from one hour to another (overnight if
 * the start is later than the end), on some days or every day.
 */
export function ScheduleFields({ value, onChange }: { value: Schedule; onChange: (s: Schedule) => void }) {
  const { palette } = usePrefs()
  const timed = value.startHour !== null && value.endHour !== null
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 14.5, fontWeight: "600", color: palette.ink }}>Seulement certaines heures</Text>
        <Toggle value={timed} onChange={(on) => onChange({ ...value, startHour: on ? 9 : null, endHour: on ? 18 : null })} />
      </View>
      {timed ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <HourStepper label="DE" value={value.startHour!} onChange={(h) => onChange({ ...value, startHour: h })} />
          <HourStepper label="À" value={value.endHour!} onChange={(h) => onChange({ ...value, endHour: h })} />
        </View>
      ) : null}
      <Label style={{ marginBottom: 0 }}>Jours (aucun = tous les jours)</Label>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {DAYS.map(({ d, l }) => {
          const on = value.days.includes(d)
          return (
            <Pressable
              key={d}
              onPress={() => onChange({ ...value, days: on ? value.days.filter((x) => x !== d) : [...value.days, d] })}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"][d]}
              style={[{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" }, on ? { backgroundColor: palette.ink } : raised(palette, 0.45)]}
            >
              <Text style={{ fontSize: 13.5, fontWeight: "800", color: on ? palette.paper : palette.sub }}>{l}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

/** « 9 h – 18 h · lun, mar » style summary for lists of rules. */
export function scheduleLabel(s: Schedule) {
  const names = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"]
  const hours = s.startHour !== null && s.endHour !== null ? `${s.startHour} h à ${s.endHour} h` : "toute la journée"
  const days = s.days.length && s.days.length < 7 ? ` · ${[...s.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => names[d]).join(", ")}` : ""
  return hours + days
}
