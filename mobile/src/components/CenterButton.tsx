import { Plus } from "lucide-react-native"
import { Platform, View } from "react-native"
import { usePrefs } from "@/lib/prefs"
import { alpha, raised } from "@/lib/theme"
import { mix, PaperFab } from "./PaperFab"

/**
 * The centre + of the tab bar, in the look chosen in Plus, Apparence:
 *
 * - « Relief » (default): plain neumorphism, a disc raised out of the page
 *   with the + in the page's colour;
 * - « Papier »: the hand-cut sheets stepping down to the middle (PaperFab);
 * - « Disques »: the first button, paper discs from prune to fuchsia.
 */
export function CenterButton({ size = 62, tint, pressed }: { size?: number; tint?: string; pressed?: boolean }) {
  const { palette, fabStyle, isDark } = usePrefs()
  const color = tint ?? palette.teal

  // The paper cut needs Skia, which the web preview does not draw: relief there.
  if (fabStyle === "paper" && Platform.OS !== "web") return <PaperFab size={size} tint={tint} />

  if (fabStyle === "discs") {
    const k = size / 62
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: palette.prune,
          boxShadow: `0px 14px 26px ${alpha(palette.prune, 0.45)}, inset 0px 1px 0px rgba(255,255,255,0.4)`,
        }}
      >
        <View style={{ position: "absolute", width: 70 * k, height: 70 * k, borderRadius: 35 * k, left: 14 * k, top: 20 * k, backgroundColor: "#C04BF0", boxShadow: "0px -3px 8px rgba(30,27,58,0.3)" }} />
        <View style={{ position: "absolute", width: 70 * k, height: 70 * k, borderRadius: 35 * k, left: 26 * k, top: 34 * k, backgroundColor: palette.fuchsia, boxShadow: "0px -3px 8px rgba(30,27,58,0.3)" }} />
        <Plus size={24 * k} color="#fff" strokeWidth={2.6} />
      </View>
    )
  }

  // Plain neumorphism: raised from the page; pressed, it sinks into it.
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: palette.paper },
        pressed
          ? { boxShadow: `inset 4px 4px 9px ${alpha(isDark ? "#000000" : "#A3A9C9", 0.55)}, inset -4px -4px 9px ${isDark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.9)"}` }
          : raised(palette, 0.9),
      ]}
    >
      <Plus size={size * 0.38} color={isDark ? mix(color, "#FFFFFF", 0.3) : color} strokeWidth={2.6} />
    </View>
  )
}
