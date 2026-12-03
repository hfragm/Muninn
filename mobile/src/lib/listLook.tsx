import {
  BookOpen,
  ChefHat,
  Clapperboard,
  Footprints,
  Gift,
  Heart,
  Lightbulb,
  MapPin,
  Music,
  Plane,
  Scissors,
  ShoppingCart,
  Sparkles,
  Sprout,
  Wine,
  Wrench,
  type LucideIcon,
} from "lucide-react-native"
import { ItemIcon } from "@/components/ItemIcon"

/**
 * A list's colour in the redesign: a solid base, three paper layers cut in
 * one of three motifs (circles from a corner, vertical waves, hills), and the
 * dark tone their shadows take.
 */
export interface Tone {
  base: string
  /** Slightly deeper, for the selected chip. */
  chip: string
  shadow: string
  layers: [string, string, string]
  motif: "circles" | "waves" | "hills"
}

export const TONES = {
  bleu: { base: "#1F7FE0", chip: "#1A6FC8", shadow: "#06284F", layers: ["#3A97F5", "#6BB3FF", "#A9D3FF"], motif: "circles" },
  orange: { base: "#F0582F", chip: "#E2502F", shadow: "#5A1A08", layers: ["#FF7A3D", "#FFA23C", "#FFCB5C"], motif: "waves" },
  vert: { base: "#12996B", chip: "#0E8A60", shadow: "#053A28", layers: ["#22B07C", "#4FC892", "#93E0B5"], motif: "hills" },
  prune: { base: "#6E4BFF", chip: "#5B3BE0", shadow: "#22105A", layers: ["#9A4BEA", "#C048D8", "#EC4683"], motif: "circles" },
  fuchsia: { base: "#D23A78", chip: "#C0306B", shadow: "#4A0A26", layers: ["#EC4683", "#F47AA6", "#FBB3CD"], motif: "waves" },
  teal: { base: "#0A7D76", chip: "#086A64", shadow: "#032E2B", layers: ["#12A69C", "#3CC8BC", "#8FE5DC"], motif: "hills" },
} satisfies Record<string, Tone>

/**
 * The icons a list can take. The server and the website store the emoji, so
 * the emoji stays the key; the app draws the matching Lucide icon in the
 * list's colour.
 */
export const LIST_ICONS: { emoji: string; Icon: LucideIcon; tone: Tone; label: string }[] = [
  { emoji: "🛒", Icon: ShoppingCart, tone: TONES.bleu, label: "Courses" },
  { emoji: "🍳", Icon: ChefHat, tone: TONES.orange, label: "Cuisine" },
  { emoji: "📍", Icon: MapPin, tone: TONES.vert, label: "Lieu" },
  { emoji: "✨", Icon: Sparkles, tone: TONES.prune, label: "Envie" },
  { emoji: "📚", Icon: BookOpen, tone: TONES.teal, label: "Lecture" },
  { emoji: "🎬", Icon: Clapperboard, tone: TONES.fuchsia, label: "Film" },
  { emoji: "🎵", Icon: Music, tone: TONES.prune, label: "Musique" },
  { emoji: "🎁", Icon: Gift, tone: TONES.fuchsia, label: "Cadeau" },
  { emoji: "💡", Icon: Lightbulb, tone: TONES.orange, label: "Idée" },
  { emoji: "🌱", Icon: Sprout, tone: TONES.vert, label: "Jardin" },
  { emoji: "🧶", Icon: Scissors, tone: TONES.fuchsia, label: "Couture" },
  { emoji: "🏃", Icon: Footprints, tone: TONES.teal, label: "Sport" },
  { emoji: "🍷", Icon: Wine, tone: TONES.fuchsia, label: "Vin" },
  { emoji: "✈️", Icon: Plane, tone: TONES.bleu, label: "Voyage" },
  { emoji: "🛠️", Icon: Wrench, tone: TONES.teal, label: "Bricolage" },
  { emoji: "❤️", Icon: Heart, tone: TONES.fuchsia, label: "Coup de cœur" },
]

const ORDER = Object.values(TONES)

/** Colour and icon for a list; an emoji set on the website keeps showing as such. */
function baseLook(icon: string | null | undefined, name = "") {
  const known = LIST_ICONS.find((i) => i.emoji === (icon ?? "✨"))
  if (known) return known
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0
  return { emoji: icon ?? "✨", Icon: null, tone: ORDER[Math.abs(h) % ORDER.length], label: icon ?? "" }
}

/** The look of a list; a chosen tone (lists.color) overrides the icon's own. */
export function listLook(icon: string | null | undefined, name = "", color?: string | null) {
  const look = baseLook(icon, name)
  const chosen = color && color in TONES ? (TONES as Record<string, Tone>)[color] : null
  return chosen ? { ...look, tone: chosen } : look
}

/** The list's icon at a size and colour. */
export function ListIcon({ icon, name, size = 16, color, tone }: { icon: string | null | undefined; name?: string; size?: number; color?: string; tone?: string | null }) {
  const look = listLook(icon, name, tone)
  // Any icon from the shared sets (emoji, OpenMoji, Lucide, Iconoir), in the list's colour.
  if (!look.Icon) return <ItemIcon icon={look.emoji} size={size} color={color ?? look.tone.base} />
  return <look.Icon size={size} color={color ?? look.tone.base} strokeWidth={2.1} />
}
