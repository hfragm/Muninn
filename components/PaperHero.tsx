"use client"

import { useId, useLayoutEffect, useRef, useState } from "react"
import { PaperTitle } from "./PaperTitle"

/**
 * A scene of stacked coloured paper seen through a window cut into the
 * page: a sky, an optional paper sun or moon, and six sheets in a motif
 * (hills, waves or circles), each casting its shadow on the next. The same
 * craft as the list covers, at hero size. Each page has its own scene.
 */
export interface PaperScene {
  sky: [string, string, string]
  /** Sun or moon: outer and inner disc; null for none. */
  orb: { outer: string; inner: string; x: number; y: number; r: number } | null
  /** Back to front. */
  layers: [string, string, string, string, string, string]
  motif: "hills" | "waves" | "circles"
}

export const SCENES = {
  /** Plumes: dusk, violet hills toward rose, a low sun. */
  dusk: { sky: ["#FFD6A8", "#FFB8B0", "#F79BC0"], orb: { outer: "#FFE7B8", inner: "#FFF4D9", x: 430, y: 96, r: 46 }, layers: ["#3A2D8C", "#5B3FD0", "#7E4BF0", "#A54BE0", "#D14BB8", "#EC6B8C"], motif: "hills" },
  /** Collections: open sea, waves from deep blue to foam. */
  ocean: { sky: ["#D9F1FF", "#B8E3F7", "#9BD3EE"], orb: { outer: "#FFF1C9", inner: "#FFFBEA", x: 140, y: 70, r: 34 }, layers: ["#0E3B6B", "#14558F", "#1F7FE0", "#3A97F5", "#6BB3FF", "#A9D3FF"], motif: "waves" },
  /** Lists: a garden, green hills. */
  garden: { sky: ["#F4FBE6", "#DDF3D2", "#C6EBD0"], orb: { outer: "#FFE29A", inner: "#FFF3C9", x: 470, y: 78, r: 38 }, layers: ["#053A28", "#0E6B4A", "#12996B", "#22B07C", "#4FC892", "#93E0B5"], motif: "hills" },
  /** Tags: citrus, orange rings rising from the corner. */
  citrus: { sky: ["#FFF6E2", "#FFE6C2", "#FFD3A3"], orb: null, layers: ["#5A1A08", "#A8361A", "#F0582F", "#FF7A3D", "#FFA23C", "#FFCB5C"], motif: "circles" },
  /** Statistics: night, navy rings, a moon. */
  night: { sky: ["#1B1F3F", "#262B5C", "#343B7A"], orb: { outer: "#E8E4FF", inner: "#FFFFFF", x: 170, y: 72, r: 28 }, layers: ["#151936", "#232A5A", "#343E86", "#4A57AA", "#6B78CC", "#9AA6EA"], motif: "circles" },
  /** Discover: dawn, prune rings. */
  dawn: { sky: ["#FFE9F3", "#F9D3EC", "#EDBBF0"], orb: null, layers: ["#22105A", "#3B1F8F", "#5B3BE0", "#6E4BFF", "#9A4BEA", "#C048D8"], motif: "circles" },
  /** Élagage: a forest edge, teal hills. */
  forest: { sky: ["#EAF7F3", "#D3EFE8", "#BDE6DD"], orb: { outer: "#FFF0B8", inner: "#FFFAE0", x: 150, y: 84, r: 30 }, layers: ["#032E2B", "#06514C", "#0A7D76", "#12A69C", "#3CC8BC", "#8FE5DC"], motif: "hills" },
  /** Lenses: a lagoon, teal waves. */
  lagoon: { sky: ["#E7FBF7", "#CFF3EE", "#B7EAE4"], orb: { outer: "#FFF4CF", inner: "#FFFDF0", x: 470, y: 70, r: 32 }, layers: ["#032E2B", "#086A64", "#0A7D76", "#12A69C", "#3CC8BC", "#8FE5DC"], motif: "waves" },
  /** Friends: coral waves, warm. */
  coral: { sky: ["#FFF0EA", "#FFDCD2", "#FFC6BD"], orb: { outer: "#FFE3A8", inner: "#FFF5D8", x: 120, y: 80, r: 34 }, layers: ["#4A0A26", "#8E1F4A", "#D23A78", "#EC4683", "#F47AA6", "#FBB3CD"], motif: "waves" },
  /** Settings and account: slate hills, calm. */
  slate: { sky: ["#F3F4FA", "#E3E6F2", "#D3D7EA"], orb: { outer: "#FFE9B8", inner: "#FFF8E6", x: 460, y: 82, r: 30 }, layers: ["#262B5C", "#3C4382", "#5B62A3", "#7C83BF", "#A1A7D6", "#C7CBE8"], motif: "hills" },
  /** The wall and its programmes: aurora rings. */
  aurora: { sky: ["#10233A", "#173452", "#1E476A"], orb: null, layers: ["#06284F", "#0E4E7A", "#0A7D76", "#12A69C", "#6E4BFF", "#C048D8"], motif: "circles" },
} satisfies Record<string, PaperScene>

export type SceneName = keyof typeof SCENES

/** The six sheets' outlines in a 600 x 260 box, back to front. */
function sheet(motif: PaperScene["motif"], i: number): React.ReactNode {
  if (motif === "circles") {
    // Rings rising from the bottom right corner, smaller toward the viewer.
    // Centred inside the window, not on its corner, so the rings fill it
    // instead of crowding one edge (the window crops the sides when narrow).
    const r = [310, 255, 202, 152, 106, 64][i]
    return <circle cx={460} cy={340} r={r} />
  }
  if (motif === "waves") {
    // Starting low enough that the sky and the orb keep the top of the window.
    const y = 106 + i * 25
    const a = 16 - i
    const p = i * 37
    return <path d={`M0 ${y} C${100 + (p % 60)} ${y - a} ${170 + (p % 50)} ${y + a} 270 ${y} C${370 - (p % 40)} ${y - a} 440 ${y + a} 520 ${y - 4} C560 ${y - a / 2} 585 ${y} 600 ${y} V320 H0Z`} />
  }
  const d = [
    "M0 120 C90 70 170 90 250 70 C330 50 400 80 480 60 C540 45 580 60 600 55 V320 H0Z",
    "M0 150 C80 110 150 125 230 105 C310 85 380 120 460 100 C530 82 570 95 600 90 V320 H0Z",
    "M0 175 C70 145 140 160 220 140 C300 120 360 155 440 138 C510 122 560 132 600 128 V320 H0Z",
    "M0 200 C90 172 160 188 250 170 C330 155 400 185 480 170 C540 160 580 168 600 165 V320 H0Z",
    "M0 222 C80 202 170 214 260 200 C350 186 420 210 500 198 C550 191 585 196 600 194 V320 H0Z",
    "M0 244 C100 228 190 238 280 228 C370 218 450 236 530 228 C565 225 590 227 600 226 V320 H0Z",
  ][i]
  // Lowered so the sky and the orb keep the top third of the window.
  return <path d={d} transform="translate(0 46)" />
}

/** The window cut into the paper, showing one page's scene. */
export function PaperWindow({ scene = "dusk", className = "" }: { scene?: SceneName; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  const s: PaperScene = SCENES[scene]
  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden rounded-[30px] ${className}`}
      style={{ background: `linear-gradient(180deg, ${s.sky[0]} 0%, ${s.sky[1]} 45%, ${s.sky[2]} 100%)` }}
    >
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 600 260" preserveAspectRatio="xMidYMax slice">
        <defs>
          <filter id={`sh${id}`} x="-10%" y="-30%" width="120%" height="160%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        {s.orb ? (
          <g>
            <circle cx={s.orb.x + 4} cy={s.orb.y + 6} r={s.orb.r} fill="#1E1B3A" opacity="0.18" filter={`url(#sh${id})`} />
            <circle cx={s.orb.x} cy={s.orb.y} r={s.orb.r} fill={s.orb.outer} />
            <circle cx={s.orb.x} cy={s.orb.y} r={s.orb.r * 0.7} fill={s.orb.inner} />
          </g>
        ) : null}
        {s.layers.map((fill, i) => (
          <g key={i}>
            <g fill="#1E1B3A" opacity="0.32" filter={`url(#sh${id})`} transform="translate(0 -6)">
              {sheet(s.motif, i)}
            </g>
            <g fill={fill}>{sheet(s.motif, i)}</g>
          </g>
        ))}
      </svg>
      {/* The cut edge of the white sheet above: an inner shadow, darkest at the top left. */}
      <div className="pointer-events-none absolute inset-0 rounded-[30px]" style={{ boxShadow: "inset 7px 9px 16px rgba(38,43,92,0.38), inset -3px -3px 8px rgba(255,255,255,0.55)" }} />
    </div>
  )
}

/** Width of the live card on the right of a page header. */
const ASIDE = 340

/**
 * The desktop header of a page: the papercut title as the hero, very large
 * and cut straight into the page (no card), then a quiet line of counts and
 * the page's actions. On the right, when the title leaves room, a small live
 * card of the page (`aside`): a memory, the next thing to tick, and so on.
 * Hidden below md, where pages keep their compact header. `scene` and
 * `titleSize` are kept for the call sites.
 */
export function PageHero({
  title,
  kicker,
  meta,
  aside,
  children,
}: {
  title: string
  kicker?: string
  meta?: React.ReactNode
  aside?: React.ReactNode
  scene?: SceneName
  children?: React.ReactNode
  titleSize?: number
}) {
  // The card shows only when it fits beside the title as drawn: the title
  // keeps its full size and nothing runs under it.
  const sectionRef = useRef<HTMLElement>(null)
  const titleRef = useRef<HTMLDivElement>(null)
  const [fits, setFits] = useState(false)
  useLayoutEffect(() => {
    const section = sectionRef.current
    const el = titleRef.current
    if (!section || !el || !aside) return
    const measure = () => {
      const w = el.querySelector("svg")?.getBoundingClientRect().width ?? el.offsetWidth
      setFits(section.offsetWidth - w - 48 >= ASIDE)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(section)
    ro.observe(el)
    return () => ro.disconnect()
  }, [title, aside])
  const side = aside && fits
  return (
    <section ref={sectionRef} className="relative mb-8 hidden min-h-[250px] flex-col justify-end pb-6 pt-8 md:flex">
      {side ? (
        <div className="absolute right-0 top-1/2 -translate-y-1/2" style={{ width: ASIDE }}>
          {aside}
        </div>
      ) : null}
      <div className="relative min-w-0">
        {kicker ? <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.22em] text-muninn-sub">{kicker}</p> : null}
        <div ref={titleRef} className="w-fit max-w-full">
          <PaperTitle size={128}>{title}</PaperTitle>
        </div>
        {meta || children ? (
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3" style={side ? { paddingRight: ASIDE + 32 } : undefined}>
            {meta ? <p className="font-mono text-xs uppercase tracking-[0.12em] text-muninn-sub">{meta}</p> : null}
            {children ? <div className="min-w-0 flex-1">{children}</div> : null}
          </div>
        ) : null}
      </div>
    </section>
  )
}
