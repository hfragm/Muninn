import { Pressable, View } from "react-native"
import Svg, { Circle, G, Path } from "react-native-svg"
import { ListIcon, listLook, type Tone } from "@/lib/listLook"
import { usePrefs } from "@/lib/prefs"
import type { List } from "@/lib/types"
import { Text } from "./Text"

/** The three paper layers of each motif, drawn in a 346 × 132 box. */
const MOTIFS: Record<Tone["motif"], (fill: string, i: number) => React.ReactNode> = {
  circles: (fill, i) => <Circle cx={346} cy={132} r={[215, 159, 103][i]} fill={fill} />,
  waves: (fill, i) => {
    const x = [156, 215, 273][i]
    return <Path d={`M${x} 0 C${x + 34} 33 ${x - 14} 66 ${x + 27} 90 C${x + 62} 108 ${x + 41} 132 ${x + 48} 132 H346 V0Z`} fill={fill} />
  },
  hills: (fill, i) => {
    const y = [0, 26, 53][i]
    return <Path d={`M104 132 C145 ${55 + y} 208 ${40 + y} 249 ${62 + y} C284 ${79 + y} 311 ${42 + y} 346 ${49 + y} V132Z`} fill={fill} />
  },
}

const plural = (n: number, word: string) => `${n} ${word.toLowerCase()}${n > 1 && !/[sx]$/i.test(word) ? "s" : ""}`

/**
 * The open list's cover: its colour, three sheets of paper cut in its motif
 * casting a short shadow each, a glass medallion with the icon, the counts
 * and a progress gauge sunk into the card.
 */
export function ListCover({ list, action }: { list: List; action?: { icon: React.ReactNode; label: string; onPress: () => void } }) {
  const { palette } = usePrefs()
  const { tone } = listLook(list.icon, list.name, list.color)
  const total = list.todo + list.doneCount
  const progress = total ? list.doneCount / total : 0
  const motif = MOTIFS[tone.motif]
  return (
    <View
      style={{
        height: 132,
        borderRadius: 26,
        overflow: "hidden",
        backgroundColor: tone.base,
        // The page's own light and shade, so dark mode gets no white halo.
        boxShadow: `7px 8px 18px ${palette.lo}, -6px -6px 14px ${palette.hi}`,
      }}
    >
      <Svg width="100%" height={132} viewBox="0 0 346 132" preserveAspectRatio="xMaxYMax slice" style={{ position: "absolute", left: 0, top: 0 }}>
        {tone.layers.map((fill, i) => (
          <G key={i}>
            {/* No blur filter in react-native-svg: two offset copies make a soft edge. */}
            <G transform="translate(-4 -2)" opacity={0.12}>
              {motif(tone.shadow, i)}
            </G>
            <G transform="translate(-2 -1)" opacity={0.2}>
              {motif(tone.shadow, i)}
            </G>
            {motif(fill, i)}
          </G>
        ))}
      </Svg>
      {action ? (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          hitSlop={8}
          style={({ pressed }) => ({
            position: "absolute",
            right: 14,
            bottom: 14,
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(255,255,255,0.22)",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.65)",
            boxShadow: "inset 1.5px 1.5px 0px rgba(255,255,255,0.85), 0px 4px 10px rgba(0,0,0,0.15)",
            transform: [{ scale: pressed ? 0.92 : 1 }],
          })}
        >
          {action.icon}
        </Pressable>
      ) : null}
      <View style={{ paddingVertical: 20, paddingHorizontal: 22 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(255,255,255,0.2)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.6)",
              boxShadow: "inset 1.5px 1.5px 0px rgba(255,255,255,0.85), 0px 4px 10px rgba(0,0,0,0.15)",
            }}
          >
            <ListIcon icon={list.icon} name={list.name} tone={list.color} size={20} color="#fff" />
          </View>
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 25, fontWeight: "800", letterSpacing: -0.5, color: "#fff" }}>
            {list.name}
          </Text>
        </View>
        <Text style={{ fontSize: 13, fontWeight: "600", color: "rgba(255,255,255,0.95)", marginTop: 4 }}>
          {list.todo} à faire · {plural(list.doneCount, list.doneLabel)}
        </Text>
        <View style={{ marginTop: 16, width: 150, height: 8, borderRadius: 4, backgroundColor: "rgba(0,0,0,0.22)", boxShadow: "inset 1px 1px 3px rgba(0,0,0,0.3)" }}>
          <View style={{ width: Math.max(progress ? 8 : 0, 150 * progress), height: 8, borderRadius: 4, backgroundColor: "#fff" }} />
        </View>
      </View>
    </View>
  )
}
