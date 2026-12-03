"use client"

import { motion } from "framer-motion"
import Link from "next/link"
import { useState } from "react"

export interface Stratum {
  key: string
  label: string
  year: number
  month: number
  count: number
  /** Most frequent dominant colours that month, most common first. */
  colors: string[]
  topTag: { name: string; color: string } | null
}

/**
 * A geological core through the collection.
 *
 * One band per month, oldest at the bottom the way a real core reads, thickness
 * by how much was deposited, and each band coloured with the actual dominant
 * colours of what was saved — not a theme ramp. Months with nothing saved appear
 * as thin hiatus lines rather than being dropped, because the gaps are part of
 * the record.
 *
 * It replaces a bar chart with something you can recognise at a glance: a busy
 * blue autumn looks different from a sparse warm spring.
 */

/** Band height in px for the largest month. */
const MAX_BAND = 44
const MIN_BAND = 8
/** A month with no saves at all. */
const HIATUS_BAND = 3

interface CoreSampleProps {
  strata: Stratum[]
}

/** Fill in months with nothing saved, so the depth axis stays linear in time. */
function withGaps(strata: Stratum[]): Stratum[] {
  if (strata.length === 0) return []
  const out: Stratum[] = []
  const first = strata[0]
  const last = strata[strata.length - 1]
  const byKey = new Map(strata.map((s) => [s.key, s]))

  const cursor = new Date(first.year, first.month, 1)
  const end = new Date(last.year, last.month, 1)

  while (cursor <= end) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`
    out.push(
      byKey.get(key) ?? {
        key,
        label: cursor.toLocaleDateString("fr-FR", { month: "long", year: "numeric" }),
        year: cursor.getFullYear(),
        month: cursor.getMonth(),
        count: 0,
        colors: [],
        topTag: null,
      }
    )
    cursor.setMonth(cursor.getMonth() + 1)
  }
  return out
}

export function CoreSample({ strata }: CoreSampleProps) {
  const [hovered, setHovered] = useState<string | null>(null)
  const bands = withGaps(strata)

  if (bands.length === 0) {
    return (
      <p className="text-sm text-muninn-ink/40">
        Pas encore assez d&apos;historique pour former une carotte.
      </p>
    )
  }

  const peak = Math.max(...bands.map((b) => b.count), 1)
  // Square root, not linear: one outlier month would otherwise flatten the rest
  // into invisible slivers.
  const heightFor = (count: number) =>
    count === 0 ? HIATUS_BAND : MIN_BAND + (Math.sqrt(count) / Math.sqrt(peak)) * (MAX_BAND - MIN_BAND)

  const active = bands.find((b) => b.key === hovered) ?? null

  // Oldest at the bottom, like a core pulled from the ground.
  const ordered = [...bands].reverse()

  return (
    <div className="flex gap-4">
      <div className="w-full max-w-[13rem]">
        <div className="overflow-hidden rounded-lg border border-muninn-muted">
          {ordered.map((band, i) => {
            const isGap = band.count === 0
            const palette = band.colors.length > 0 ? band.colors : ["var(--color-muninn-muted)"]
            return (
              <motion.div
                key={band.key}
                initial={{ opacity: 0, scaleY: 0.4 }}
                animate={{ opacity: 1, scaleY: 1 }}
                transition={{ delay: Math.min(i * 0.012, 0.4), duration: 0.3 }}
                style={{ height: heightFor(band.count), transformOrigin: "center" }}
                onMouseEnter={() => setHovered(band.key)}
                onMouseLeave={() => setHovered(null)}
                className={`relative flex w-full cursor-default transition-[filter] ${
                  hovered && hovered !== band.key ? "brightness-90 saturate-50" : ""
                }`}
              >
                {isGap ? (
                  <div
                    className="h-full w-full bg-muninn-muted"
                    title={`${band.label} : rien de sauvé`}
                  />
                ) : (
                  palette.map((c, j) => (
                    <div
                      key={j}
                      style={{ backgroundColor: c, width: `${100 / palette.length}%` }}
                      className="h-full"
                    />
                  ))
                )}
              </motion.div>
            )
          })}
        </div>
        <p className="mt-1.5 text-2xs text-muninn-ink/35">
          Le plus ancien en bas. Épaisseur = volume, couleur = ce que tu as sauvé.
        </p>
      </div>

      {/* Readout, so the core itself stays uncluttered */}
      <div className="min-w-0 flex-1 pt-1">
        {active ? (
          <motion.div
            key={active.key}
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.15 }}
          >
            <p className="text-sm font-medium capitalize text-muninn-ink">{active.label}</p>
            <p className="mt-0.5 font-mono text-xs text-muninn-ink/50">
              {active.count} plume{active.count > 1 ? "s" : ""}
            </p>
            {active.topTag && (
              <Link
                href={`/?tag=${encodeURIComponent(active.topTag.name)}`}
                className={`mt-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-medium border-muninn-${active.topTag.color}/30 bg-muninn-${active.topTag.color}/10 text-muninn-${active.topTag.color}`}
              >
                #{active.topTag.name}
              </Link>
            )}
            {active.colors.length > 0 && (
              <div className="mt-2 flex gap-1">
                {active.colors.map((c) => (
                  <span
                    key={c}
                    title={c}
                    style={{ backgroundColor: c }}
                    className="h-4 w-4 rounded border border-black/10"
                  />
                ))}
              </div>
            )}
          </motion.div>
        ) : (
          <p className="text-xs text-muninn-ink/35">
            Survole une couche pour la lire.
          </p>
        )}
      </div>
    </div>
  )
}
