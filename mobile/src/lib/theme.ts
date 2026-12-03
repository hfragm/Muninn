/**
 * Muninn « Clear » tokens, from the redesign's charter: porcelain ground,
 * ink text, soft relief for controls, clear glass over content, paper-cut
 * for the strong moments. The colour still belongs to the collection.
 */

export interface Palette {
  /** Accent (Lagon). The name is kept from the web token so every screen follows. */
  teal: string
  coral: string
  orange: string
  green: string
  ink: string
  paper: string
  muted: string
  surface: string
  /** Secondary text, the redesign's slate. */
  sub: string
  /** Inset wells: fields, tracks, pressed states. */
  well: string
  prune: string
  fuchsia: string
  soleil: string
  corail: string
  ciel: string
  /** Neumorphic light and dark shadows. */
  hi: string
  lo: string
}

/** Muninn « Clear »: porcelain ground, ink text, colour from the images and a few vivid touches. */
export const light: Palette = {
  teal: "#0A7D76",
  coral: "#D2462A",
  orange: "#A86E00",
  green: "#0E8A60",
  ink: "#1E1B3A",
  // White everywhere: page, reliefs and wells share one white; the shadows draw the relief.
  paper: "#FFFFFF",
  muted: "#ECEEF5",
  surface: "#FFFFFF",
  sub: "#5B5D7E",
  well: "#FFFFFF",
  prune: "#6E4BFF",
  fuchsia: "#E23DA8",
  soleil: "#FFB43C",
  corail: "#FF6A4D",
  ciel: "#2F9BFF",
  hi: "rgba(255,255,255,0.95)",
  lo: "rgba(98,106,160,0.24)",
}

/** Nuit: the same materials on a night ground. */
export const dark: Palette = {
  teal: "#3FD0C4",
  coral: "#FF8A70",
  orange: "#FFC660",
  green: "#4CD483",
  ink: "#E9EBF7",
  paper: "#0F1020",
  muted: "#262946",
  surface: "#15172B",
  sub: "#9EA1C4",
  well: "#0B0C19",
  prune: "#9A80FF",
  fuchsia: "#F06BC0",
  soleil: "#FFC660",
  corail: "#FF8A70",
  ciel: "#5DB2FF",
  hi: "rgba(255,255,255,0.06)",
  lo: "rgba(0,0,0,0.6)",
}

/** Raised soft relief: buttons, cards, chips at rest. */
export function raised(p: Palette, r = 1) {
  return {
    backgroundColor: p.surface,
    boxShadow: `${-6 * r}px ${-6 * r}px ${14 * r}px ${p.hi}, ${7 * r}px ${8 * r}px ${18 * r}px ${p.lo}`,
  } as const
}

/** Pressed-in relief: fields, tracks, the active tab. */
export function inset(p: Palette) {
  return {
    backgroundColor: p.well,
    boxShadow: `inset 4px 4px 9px ${p.lo}, inset -4px -4px 9px ${p.hi}`,
  } as const
}

/** Clear glass over content: no blur, a bright rim and a soft drop. */
export const glass = {
  backgroundColor: "rgba(255,255,255,0.22)",
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.55)",
  boxShadow: "inset 1.5px 1.5px 0px rgba(255,255,255,0.95), inset -1px -1px 0px rgba(255,255,255,0.45), 0px 10px 26px rgba(30,27,58,0.16)",
} as const

/** `#rrggbb` + alpha 0–1 → `rgba()`. Stands in for the web's `text-muninn-ink/50`. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

/** Tag colours are token names on the web (`teal`, `coral`…). */
export function tagColor(p: Palette, name: string): string {
  return (p as unknown as Record<string, string>)[name] ?? p.green
}

export const fonts = {
  /** Engraved titles. */
  display: "ArchivoBlack_400Regular",
  /** Dates, domains, counters. */
  mono: "JetBrainsMono_400Regular",
  monoMedium: "JetBrainsMono_500Medium",
}

/** Plus Jakarta Sans ships one family per weight; Android won't pick by fontWeight. */
export function sansFamily(weight?: string | number): string {
  const w = Number(weight ?? 400) || (weight === "bold" ? 700 : 400)
  if (w >= 800) return "PlusJakartaSans_800ExtraBold"
  if (w >= 700) return "PlusJakartaSans_700Bold"
  if (w >= 600) return "PlusJakartaSans_600SemiBold"
  if (w >= 500) return "PlusJakartaSans_500Medium"
  return "PlusJakartaSans_400Regular"
}

/** The web type scale, 1.25 from 0.75rem. */
export const text = {
  "2xs": 11,
  xs: 12,
  sm: 14,
  base: 16,
  lg: 18,
  xl: 22,
  "2xl": 28,
}

/** Same 13 stops as components/ColorFilter.tsx. */
export const SPECTRUM = Array.from({ length: 13 }, (_, i) => `hsl(${i * 30}, 85%, 55%)`)
