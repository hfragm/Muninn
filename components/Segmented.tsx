"use client"

import { useLayoutEffect, useRef, useState } from "react"

export interface SegmentOption<T extends string> {
  key: T
  label: string
  icon?: React.ReactNode
}

/**
 * The sunk segmented control of the « Clear » redesign, as in the phone app
 * (mobile/src/components/ui.tsx, Segmented): a groove with the chosen option
 * raised out of it. The raised piece slides to the next option and stretches
 * to its width, with a small overshoot, so a switch reads as a movement.
 *
 * `track={false}` drops the groove and keeps only the raised piece (the home
 * kinds, as in the app). `fill` shares the width equally.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  fill = true,
  track = true,
  size = "md",
  disabled,
  className = "",
  label,
}: {
  options: SegmentOption<T>[]
  value: T | null | undefined
  onChange: (v: T) => void
  fill?: boolean
  track?: boolean
  size?: "sm" | "md"
  disabled?: boolean
  className?: string
  label?: string
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [box, setBox] = useState<{ x: number; w: number } | null>(null)
  const [animate, setAnimate] = useState(false)

  useLayoutEffect(() => {
    const el = value != null ? refs.current[value] : null
    if (!el) return setBox(null)
    const place = () => setBox({ x: el.offsetLeft, w: el.offsetWidth })
    place()
    // The first placement appears in place; later ones travel.
    const t = requestAnimationFrame(() => setAnimate(true))
    const ro = new ResizeObserver(place)
    ro.observe(el)
    return () => {
      cancelAnimationFrame(t)
      ro.disconnect()
    }
  }, [value, options.length])

  const h = size === "sm" ? "h-9" : "h-11"
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`relative flex ${h} gap-1 rounded-full p-1 ${track ? "inset" : ""} ${disabled ? "pointer-events-none opacity-50" : ""} ${className}`}
    >
      <span
        aria-hidden="true"
        className="raised-sm absolute bottom-1 top-1 rounded-full"
        style={{
          left: 0,
          width: box?.w ?? 0,
          transform: `translateX(${box?.x ?? 0}px)`,
          opacity: box ? 1 : 0,
          transition: animate ? "transform 380ms cubic-bezier(.34,1.45,.5,1), width 380ms cubic-bezier(.34,1.45,.5,1), opacity 160ms" : "none",
        }}
      />
      {options.map((o) => {
        const on = o.key === value
        return (
          <button
            key={o.key}
            ref={(el) => {
              refs.current[o.key] = el
            }}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.key)}
            className={`relative z-10 flex items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold transition-[color,transform] duration-200 active:scale-95 ${fill ? "flex-1" : ""} ${on ? "text-muninn-ink" : "text-muninn-sub hover:text-muninn-ink"}`}
          >
            {o.icon}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
