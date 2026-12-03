/** Background tones a list icon can take; same keys as TONES in ListLook. */
export const LIST_TONES = ["bleu", "orange", "vert", "prune", "fuchsia", "teal"] as const

/** A known tone key, null to clear, undefined when the value is not one. */
export function parseTone(v: unknown): string | null | undefined {
  if (v === null || v === "") return null
  return typeof v === "string" && (LIST_TONES as readonly string[]).includes(v) ? v : undefined
}
