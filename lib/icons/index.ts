import emoji from "./emoji.json"
import iconoir from "./iconoir.json"
import lucide from "./lucide.json"

/**
 * Icons of collections and plumes. A value is one of:
 *   - an emoji, as typed on the phone ("🍳");
 *   - "lucide:<name>" or "iconoir:<name>", a line icon drawn in the text colour;
 *   - "openmoji:<hex>", a cartoon emoji from OpenMoji (CC BY-SA 4.0), e.g.
 *     "openmoji:1F373".
 * Data built by scripts/build-icons.mjs.
 */
export const LUCIDE = lucide as Record<string, string>
export const ICONOIR = iconoir as Record<string, string>
export const EMOJI = emoji as { u: string; h: string | null; l: string; t: string; g: number }[]

const OPENMOJI = new Set(EMOJI.map((e) => e.h).filter(Boolean) as string[])

/** The SVG wrapper of each line set: their own stroke widths. */
export const LINE_ATTRS = {
  lucide: 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"',
  iconoir: 'fill="none" stroke-width="1.5"',
} as const

/**
 * A stored icon from a request, or null to clear it, or undefined when the
 * value is not acceptable (unknown name, too long, plain text).
 */
export function parseIcon(value: unknown): string | null | undefined {
  if (value === null || value === "") return null
  if (typeof value !== "string" || value.length > 80) return undefined
  const [set, name] = value.includes(":") ? [value.slice(0, value.indexOf(":")), value.slice(value.indexOf(":") + 1)] : ["", value]
  if (set === "lucide") return name in LUCIDE ? value : undefined
  if (set === "iconoir") return name in ICONOIR ? value : undefined
  if (set === "openmoji") return OPENMOJI.has(name) ? value : undefined
  // An emoji: short, and no letters or digits (which would be plain text).
  return value.length <= 16 && !/[\p{L}\p{N}]/u.test(value.replace(/[⃣️]/g, "")) ? value : undefined
}

/**
 * The full SVG of a line icon, for the icon route. Drawn black: the website
 * uses it as a CSS mask over the text colour.
 */
export function lineSvg(set: "lucide" | "iconoir", name: string): string | null {
  const body = set === "lucide" ? LUCIDE[name] : ICONOIR[name]
  return body ? `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" ${LINE_ATTRS[set].replace("currentColor", "#000")} color="#000">${body}</svg>` : null
}
