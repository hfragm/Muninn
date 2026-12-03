import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const TAG_COLORS = ["green", "coral", "teal", "orange"] as const
export type TagColor = (typeof TAG_COLORS)[number]

export function colorToClass(color: string): string {
  const map: Record<string, string> = {
    green: "bg-muninn-green/20 text-muninn-green border-muninn-green/30",
    coral: "bg-muninn-coral/20 text-muninn-coral border-muninn-coral/30",
    teal: "bg-muninn-teal/20 text-muninn-teal border-muninn-teal/30",
    orange: "bg-muninn-orange/20 text-muninn-orange border-muninn-orange/30",
  }
  return map[color] ?? map.green
}

export function nextColor(existingColors: string[]): TagColor {
  const counts = TAG_COLORS.reduce(
    (acc, c) => ({ ...acc, [c]: 0 }),
    {} as Record<string, number>
  )
  existingColors.forEach((c) => {
    if (c in counts) counts[c]++
  })
  return TAG_COLORS.reduce((a, b) => (counts[a] <= counts[b] ? a : b))
}
