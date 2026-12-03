"use client"

import { useToast } from "@/components/Toaster"
import { Loader2, Palette, Sparkles, X } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"

interface ColorFilterProps {
  /** Selected hue in degrees, or null for "all colours". */
  hue: number | null
  onHueChange: (hue: number | null) => void
  /** Half-width of the accepted hue window, in degrees. */
  range: number
  onRangeChange: (range: number) => void
}

interface Coverage { withImage: number; fingerprinted: number; pending: number }

/** Coarse hue stops for the gradient. The filter itself is continuous. */
const STOPS = Array.from({ length: 13 }, (_, i) => `hsl(${i * 30} 85% 55%)`)

const RANGES = [
  { value: 12, label: "±12°" },
  { value: 25, label: "±25°" },
  { value: 50, label: "±50°" },
]

export function ColorFilter({ hue, onHueChange, range, onRangeChange }: ColorFilterProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const [coverage, setCoverage] = useState<Coverage | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const toast = useToast()

  const loadCoverage = useCallback(async () => {
    try {
      const res = await fetch("/api/bookmarks/colors")
      if (res.ok) setCoverage(await res.json())
    } catch {
      // Filter still works; we just can't explain an empty result.
    }
  }, [])

  useEffect(() => { loadCoverage() }, [loadCoverage])

  const hueFromClientX = useCallback((clientX: number) => {
    const track = trackRef.current
    if (!track) return null
    const { left, width } = track.getBoundingClientRect()
    if (width === 0) return null
    return Math.round(Math.min(1, Math.max(0, (clientX - left) / width)) * 360)
  }, [])

  const apply = useCallback(
    (clientX: number) => {
      const next = hueFromClientX(clientX)
      if (next !== null) onHueChange(next)
    },
    [hueFromClientX, onHueChange]
  )

  /** Loops until the queue drains — each request handles a bounded batch. */
  async function analyzeAll() {
    setAnalyzing(true)
    let guard = 0
    try {
      for (;;) {
        const res = await fetch("/api/bookmarks/colors", { method: "POST" })
        if (!res.ok) throw new Error()
        const data = await res.json()
        setCoverage((c) => (c ? { ...c, fingerprinted: c.withImage - data.pending, pending: data.pending } : c))
        if (data.pending === 0 || ++guard > 200) break
      }
      await loadCoverage()
      toast.success("Analyse des couleurs terminée")
    } catch {
      toast.error("Analyse interrompue")
      await loadCoverage()
    } finally {
      setAnalyzing(false)
    }
  }

  const needsAnalysis = !!coverage && coverage.pending > 0

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Palette className="h-3.5 w-3.5 shrink-0 text-muninn-ink/35" />

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Filtrer par teinte"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={hue ?? 0}
        onPointerDown={(e) => {
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          apply(e.clientX)
        }}
        onPointerMove={(e) => { if (dragging.current) apply(e.clientX) }}
        onPointerUp={(e) => {
          dragging.current = false
          e.currentTarget.releasePointerCapture(e.pointerId)
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") onHueChange((((hue ?? 0) - 5) % 360 + 360) % 360)
          else if (e.key === "ArrowRight") onHueChange(((hue ?? 0) + 5) % 360)
          else if (e.key === "Escape") onHueChange(null)
          else return
          e.preventDefault()
        }}
        className="relative h-4 min-w-35 flex-1 cursor-pointer touch-none rounded-full focus:outline-none focus:ring-2 focus:ring-muninn-teal/50"
        style={{ background: `linear-gradient(to right, ${STOPS.join(", ")})` }}
      >
        {hue !== null && (
          <>
            <div
              className="pointer-events-none absolute inset-0 rounded-full"
              style={{
                background: `linear-gradient(to right,
                  rgba(0,0,0,.6) 0%,
                  rgba(0,0,0,.6) ${Math.max(0, (hue - range) / 360 * 100)}%,
                  transparent ${Math.max(0, (hue - range) / 360 * 100)}%,
                  transparent ${Math.min(100, (hue + range) / 360 * 100)}%,
                  rgba(0,0,0,.6) ${Math.min(100, (hue + range) / 360 * 100)}%,
                  rgba(0,0,0,.6) 100%)`,
              }}
            />
            <span
              className="pointer-events-none absolute top-1/2 h-5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-black/25 bg-white shadow"
              style={{ left: `${(hue / 360) * 100}%` }}
            />
          </>
        )}
      </div>

      {hue !== null && (
        <div className="flex shrink-0 items-center gap-1">
          {RANGES.map((r) => (
            <button
              key={r.value}
              onClick={() => onRangeChange(r.value)}
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                range === r.value
                  ? "bg-muninn-ink text-muninn-paper"
                  : "text-muninn-ink/40 hover:text-muninn-ink"
              }`}
            >
              {r.label}
            </button>
          ))}
          <button
            onClick={() => onHueChange(null)}
            aria-label="Retirer le filtre couleur"
            className="rounded-full p-0.5 text-muninn-ink/40 hover:text-muninn-coral transition-colors"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/*
        The whole reason this exists: pre-existing bookmarks have no fingerprint,
        so filtering by hue hid everything and looked like an empty collection.
      */}
      {needsAnalysis && (
        <button
          onClick={analyzeAll}
          disabled={analyzing}
          title={`${coverage!.pending} image(s) jamais analysée(s) : elles n'apparaîtront dans aucun filtre couleur.`}
          className="flex shrink-0 items-center gap-1 rounded-full bg-muninn-orange/15 px-2 py-0.5 text-[10px] font-medium text-muninn-orange hover:bg-muninn-orange/25 disabled:opacity-50 transition-colors"
        >
          {analyzing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
          {analyzing ? `${coverage!.pending} restantes…` : `Analyser ${coverage!.pending} image(s)`}
        </button>
      )}
    </div>
  )
}
