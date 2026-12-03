"use client"

import { Plus } from "lucide-react"
import { useFabStyle } from "@/lib/fab-style"

/**
 * The « + » that creates a plume, in the look chosen in Réglages, Apparence,
 * as the phone's centre button (mobile/src/components/CenterButton.tsx):
 *
 * - « Relief » (default): a paper disc raised out of the page, the + in teal;
 * - « Papier »: hand-cut sheets stepping down to the middle;
 * - « Disques »: paper discs from prune to fuchsia.
 *
 * It springs on hover and sinks when pressed. `as` is the element it is
 * rendered in (a button on desktop, the link in the phone bar).
 */
export function CreateButtonFace({ size = 62 }: { size?: number }) {
  const [style] = useFabStyle()
  const plus = <Plus className="relative" style={{ width: size * 0.4, height: size * 0.4 }} strokeWidth={2.6} />

  if (style === "discs") {
    const k = size / 62
    return (
      <span
        className="relative flex items-center justify-center overflow-hidden rounded-full bg-muninn-prune text-white shadow-[0_14px_26px_rgba(110,75,255,0.45),inset_0_1px_0_rgba(255,255,255,0.4)]"
        style={{ width: size, height: size }}
      >
        <span className="absolute rounded-full bg-[#C04BF0] shadow-[0_-3px_8px_rgba(30,27,58,0.3)]" style={{ width: 70 * k, height: 70 * k, left: 14 * k, top: 20 * k }} />
        <span className="absolute rounded-full bg-muninn-fuchsia shadow-[0_-3px_8px_rgba(30,27,58,0.3)]" style={{ width: 70 * k, height: 70 * k, left: 26 * k, top: 34 * k }} />
        {plus}
      </span>
    )
  }

  if (style === "paper") {
    // Four hand-cut sheets, each a step deeper toward the centre, as the phone's PaperFab.
    const sheets = [1, 0.8, 0.62, 0.46]
    return (
      <span className="relative flex items-center justify-center text-muninn-teal" style={{ width: size, height: size }}>
        {sheets.map((r, i) => (
          <span
            key={i}
            className="absolute rounded-full"
            style={{
              width: size * r,
              height: size * r,
              background: `color-mix(in srgb, var(--color-muninn-paper) ${100 - i * 7}%, #c3c8dc)`,
              boxShadow:
                i === 0
                  ? "-5px -5px 12px var(--shadow-hi), 6px 7px 15px var(--shadow-lo)"
                  : "inset 1.5px 2px 3px rgba(38,43,92,0.28), inset -1px -1px 1px rgba(255,255,255,0.8)",
              borderRadius: `${48 + i * 3}% ${52 - i * 2}% ${50 + i}% ${50 - i * 2}% / ${50 - i}% ${48 + i * 2}% ${52 - i}% ${50 + i}%`,
            }}
          />
        ))}
        {plus}
      </span>
    )
  }

  return (
    <span className="relative flex items-center justify-center rounded-full bg-muninn-paper text-muninn-teal shadow-[-6px_-6px_14px_var(--shadow-hi),7px_8px_18px_var(--shadow-lo)]" style={{ width: size, height: size }}>
      {plus}
    </span>
  )
}
