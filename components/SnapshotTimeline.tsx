"use client"

import { useToast } from "@/components/Toaster"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, Camera, History, Info, Loader2 } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

interface Snapshot {
  id: string
  imageUrl: string
  phash?: string | null
  distanceFromPrevious?: number | null
  changed: boolean
  capturedAt: string
}

/**
 * Time slider over archived captures of a page, plus the drift signal: when a
 * capture differs enough from the one before it, that snapshot is flagged and the
 * two can be compared side by side.
 */
export function SnapshotTimeline({ bookmarkId, hasUrl }: { bookmarkId: string; hasUrl: boolean }) {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [index, setIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [capturing, setCapturing] = useState(false)
  const [unavailable, setUnavailable] = useState<string | null>(null)
  const [threshold, setThreshold] = useState(12)
  const [compare, setCompare] = useState(false)
  const toast = useToast()

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/bookmarks/${bookmarkId}/snapshot`)
      if (!res.ok) return
      const data = await res.json()
      const list: Snapshot[] = Array.isArray(data.snapshots) ? data.snapshots : []
      setSnapshots(list)
      setIndex(Math.max(0, list.length - 1)) // land on the newest
      setUnavailable(data.unavailableReason ?? null)
      setThreshold(data.driftThreshold ?? 12)
    } catch {
      // Silent: the section simply won't offer anything.
    } finally {
      setLoading(false)
    }
  }, [bookmarkId])

  useEffect(() => { load() }, [load])

  async function capture() {
    setCapturing(true)
    try {
      const res = await fetch(`/api/bookmarks/${bookmarkId}/snapshot`, { method: "POST" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "Capture échouée")
      await load()
      const d = data.snapshot?.distanceFromPrevious
      if (data.snapshot?.changed) toast.error(`La page a changé (${d}/64 bits)`)
      else if (data.unchanged) toast.success("Capture identique à la précédente")
      else toast.success("Capture enregistrée")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Capture échouée")
    } finally {
      setCapturing(false)
    }
  }

  if (loading) return null
  // Nothing archived and no way to archive: don't advertise a dead feature.
  if (!hasUrl || (snapshots.length === 0 && unavailable)) return null

  const current = snapshots[index]
  const previous = index > 0 ? snapshots[index - 1] : null
  const driftCount = snapshots.filter((s) => s.changed).length

  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })

  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">
          <History className="h-3.5 w-3.5" />
          Archive de la page
          {snapshots.length > 0 && (
            <span className="font-normal normal-case tracking-normal text-muninn-ink/30">
              · {snapshots.length} capture{snapshots.length > 1 ? "s" : ""}
              {driftCount > 0 && ` · ${driftCount} changement${driftCount > 1 ? "s" : ""}`}
            </span>
          )}
        </h2>
        <button
          onClick={capture}
          disabled={capturing || !!unavailable}
          title={unavailable ?? "Capturer la page maintenant"}
          className="raised-sm flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-ink disabled:opacity-40"
        >
          {capturing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
          {capturing ? "Capture…" : "Capturer"}
        </button>
      </div>

      {unavailable && (
        <div className="mb-3 flex gap-2 rounded-lg bg-muninn-muted px-3 py-2 text-[11px] text-muninn-ink/50">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{unavailable}</span>
        </div>
      )}

      {snapshots.length === 0 ? (
        <p className="text-xs text-muninn-ink/35">
          Aucune capture. Archive la page pour suivre ses changements dans le temps.
        </p>
      ) : (
        <>
          {current.changed && previous && (
            <div className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-muninn-orange/40 bg-muninn-orange/10 px-3 py-2">
              <div className="flex gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muninn-orange" />
                <p className="text-[11px] leading-snug text-muninn-ink/70">
                  <strong className="text-muninn-orange">La page a changé</strong> entre le{" "}
                  {fmt(previous.capturedAt)} et le {fmt(current.capturedAt)},{" "}
                  {current.distanceFromPrevious}/64 bits d&apos;écart (seuil {threshold}).
                </p>
              </div>
              <button
                onClick={() => setCompare((c) => !c)}
                className="shrink-0 rounded px-2 py-0.5 text-[10px] font-medium text-muninn-orange hover:bg-muninn-orange/15 transition-colors"
              >
                {compare ? "Vue simple" : "Comparer"}
              </button>
            </div>
          )}

          <div className={`overflow-hidden rounded-xl border border-muninn-muted bg-muninn-muted ${compare && previous ? "grid grid-cols-2 gap-px" : ""}`}>
            {compare && previous && (
              <figure className="relative max-h-[28rem] overflow-y-auto bg-muninn-surface">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previous.imageUrl} alt={`Capture du ${fmt(previous.capturedAt)}`} className="w-full" />
                <figcaption className="sticky bottom-0 bg-muninn-ink/70 px-2 py-1 text-[10px] text-white/80 backdrop-blur">
                  Avant · {fmt(previous.capturedAt)}
                </figcaption>
              </figure>
            )}
            <AnimatePresence mode="wait">
              <motion.figure
                key={current.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
                className="relative max-h-[28rem] overflow-y-auto bg-muninn-surface"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={current.imageUrl} alt={`Capture du ${fmt(current.capturedAt)}`} className="w-full" />
                {compare && previous && (
                  <figcaption className="sticky bottom-0 bg-muninn-ink/70 px-2 py-1 text-[10px] text-white/80 backdrop-blur">
                    Après · {fmt(current.capturedAt)}
                  </figcaption>
                )}
              </motion.figure>
            </AnimatePresence>
          </div>

          {snapshots.length > 1 && (
            <div className="mt-3">
              <input
                type="range"
                min={0}
                max={snapshots.length - 1}
                value={index}
                onChange={(e) => setIndex(Number(e.target.value))}
                aria-label="Position dans le temps"
                className="w-full accent-muninn-teal"
              />
              <div className="mt-1 flex items-center justify-between text-[10px] text-muninn-ink/35">
                <span>{fmt(snapshots[0].capturedAt)}</span>
                <span className="font-medium text-muninn-ink/60">{fmt(current.capturedAt)}</span>
                <span>{fmt(snapshots[snapshots.length - 1].capturedAt)}</span>
              </div>
              {/* Drift markers, positioned along the same axis as the slider */}
              <div className="relative mt-1 h-1.5">
                {snapshots.map((s, i) =>
                  s.changed ? (
                    <button
                      key={s.id}
                      onClick={() => setIndex(i)}
                      title={`Changement le ${fmt(s.capturedAt)} (${s.distanceFromPrevious}/64)`}
                      // A 6px dot with no text: title alone is a tooltip, the last
                      // resort of the accessible name, so it was read as « bouton ».
                      aria-label={`Voir la capture du ${fmt(s.capturedAt)} : changement de ${s.distanceFromPrevious}/64`}
                      style={{ left: `${(i / (snapshots.length - 1)) * 100}%` }}
                      className="absolute h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-muninn-orange hover:scale-150 transition-transform"
                    />
                  ) : null
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
