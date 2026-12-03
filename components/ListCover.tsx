"use client"

import { useId } from "react"
import { ListIcon, listLook, type List, type Tone } from "./ListLook"

/** The three paper layers of each motif, drawn in a 346 x 132 box (same paths as the phone). */
const MOTIFS: Record<Tone["motif"], (fill: string, i: number) => React.ReactNode> = {
  circles: (fill, i) => <circle cx={346} cy={132} r={[215, 159, 103][i]} fill={fill} />,
  waves: (fill, i) => {
    const x = [156, 215, 273][i]
    return <path d={`M${x} 0 C${x + 34} 33 ${x - 14} 66 ${x + 27} 90 C${x + 62} 108 ${x + 41} 132 ${x + 48} 132 H346 V0Z`} fill={fill} />
  },
  hills: (fill, i) => {
    const y = [0, 26, 53][i]
    return <path d={`M104 132 C145 ${55 + y} 208 ${40 + y} 249 ${62 + y} C284 ${79 + y} 311 ${42 + y} 346 ${49 + y} V132Z`} fill={fill} />
  },
}

const plural = (n: number, word: string) => `${n} ${word.toLowerCase()}${n > 1 && !/[sx]$/i.test(word) ? "s" : ""}`

/** The clear glass disc the phone uses for the medallion and the corner button. */
const GLASS: React.CSSProperties = {
  backgroundColor: "rgba(255,255,255,0.2)",
  border: "1px solid rgba(255,255,255,0.6)",
  boxShadow: "inset 1.5px 1.5px 0px rgba(255,255,255,0.85), 0px 4px 10px rgba(0,0,0,0.15)",
}

/**
 * The open list's cover, as on the phone (mobile/src/components/ListCover):
 * its colour, three sheets of paper cut in its motif, each casting a short
 * shadow, a glass medallion with the icon, the counts and a progress gauge.
 * On the web the shadow is a real blur, which react-native-svg cannot do.
 */
export function ListCover({ list, action }: { list: List; action?: { icon: React.ReactNode; label: string; onClick: () => void } }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  const { tone } = listLook(list.icon, list.name, list.color)
  const total = list.todo + list.doneCount
  const progress = total ? list.doneCount / total : 0
  const motif = MOTIFS[tone.motif]
  return (
    <div
      className="relative h-[132px] overflow-hidden rounded-[26px] transition-colors duration-300"
      style={{ backgroundColor: tone.base, boxShadow: "7px 8px 18px var(--shadow-lo), -6px -6px 14px var(--shadow-hi)" }}
    >
      {/* "meet" anchored right: the motif keeps the phone's proportions on a wide card, the rest is the plain base. */}
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 346 132" preserveAspectRatio="xMaxYMax meet" aria-hidden="true" style={{ overflow: "visible" }}>
        <defs>
          <filter id={`s${id}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>
        {tone.layers.map((fill, i) => (
          <g key={i}>
            <g transform="translate(-4 -2)" opacity={0.3} filter={`url(#s${id})`}>
              {motif(tone.shadow, i)}
            </g>
            {motif(fill, i)}
          </g>
        ))}
      </svg>
      {action ? (
        <button
          type="button"
          onClick={action.onClick}
          aria-label={action.label}
          title={action.label}
          className="absolute bottom-3.5 right-3.5 z-10 flex h-10 w-10 items-center justify-center rounded-full text-white transition-transform active:scale-90"
          style={GLASS}
        >
          {action.icon}
        </button>
      ) : null}
      <div className="relative px-[22px] py-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full" style={GLASS}>
            <ListIcon icon={list.icon} name={list.name} tone={list.color} size={20} color="#fff" />
          </span>
          <h2 className="truncate text-[25px] font-extrabold tracking-[-0.5px] text-white">{list.name}</h2>
        </div>
        <p className="mt-1 text-[13px] font-semibold text-white/95">
          {list.todo} à faire · {plural(list.doneCount, list.doneLabel)}
        </p>
        <div className="mt-4 h-2 w-[150px] rounded" style={{ backgroundColor: "rgba(0,0,0,0.22)", boxShadow: "inset 1px 1px 3px rgba(0,0,0,0.3)" }}>
          <div className="h-2 rounded bg-white transition-[width] duration-500" style={{ width: Math.max(progress ? 8 : 0, 150 * progress) }} />
        </div>
      </div>
    </div>
  )
}
