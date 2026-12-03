"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Loader2, Maximize, Minimize, Pause, Play, Settings2 } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"

/**
 * Ambient display. Meant for a spare tablet, a TV on a shelf, or a projector:
 * full-bleed, slow crossfade, chrome that fades out and comes back on movement.
 *
 * What it shows is decided entirely by the server (see lib/wall.ts). This page
 * receives a finished playlist and never the rules, so nothing here can put an
 * image on a shared screen that the active programme excluded.
 *
 * Two things make it work unattended:
 *   - it re-asks which programme is current every minute, so a time slot change
 *     takes effect on its own;
 *   - it holds a screen wake lock, so the display doesn't sleep mid-slideshow.
 */

interface Slide { id: string; image: string; title: string }

interface WallState {
  programId: string | null
  programName: string | null
  schedule: string | null
  slideSeconds: number
  shuffle: boolean
  nsfwMode: string
  slides: Slide[]
}

const IDLE_MS = 3_000
/** How often to re-check which programme is in force. */
const POLL_MS = 60_000

/** Fisher-Yates. Order must not repeat run to run, or it stops feeling ambient. */
function shuffleArray<T>(input: T[]): T[] {
  const out = [...input]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export default function WallPage() {
  const [state, setState] = useState<WallState | null>(null)
  const [slides, setSlides] = useState<Slide[]>([])
  const [index, setIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [paused, setPaused] = useState(false)
  const [chromeVisible, setChromeVisible] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const programIdRef = useRef<string | null | undefined>(undefined)

  // Poll for the current programme. Swapping the playlist only when the
  // programme actually changes keeps the slideshow from restarting every minute.
  useEffect(() => {
    let cancelled = false

    const load = async () => {
      try {
        const res = await fetch("/api/wall/current")
        if (!res.ok || cancelled) return
        const data: WallState = await res.json()
        if (cancelled) return

        setState(data)
        if (programIdRef.current !== data.programId) {
          programIdRef.current = data.programId
          setSlides(data.shuffle ? shuffleArray(data.slides) : data.slides)
          setIndex(0)
        }
      } catch {
        // Leave whatever is on screen. A display that blanks on a transient
        // network blip is worse than one showing a slightly stale playlist.
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    const t = setInterval(load, POLL_MS)
    return () => { cancelled = true; clearInterval(t) }
  }, [])

  // Advance
  useEffect(() => {
    if (paused || slides.length < 2) return
    const ms = Math.max(3, state?.slideSeconds ?? 20) * 1000
    const t = setInterval(() => setIndex((i) => (i + 1) % slides.length), ms)
    return () => clearInterval(t)
  }, [paused, slides.length, state?.slideSeconds])

  // Keep the screen awake. Re-acquired on visibility change because the lock is
  // dropped whenever the tab is hidden.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let cancelled = false

    const acquire = async () => {
      try {
        if (document.visibilityState !== "visible") return
        lock = await navigator.wakeLock?.request("screen")
      } catch {
        // Unsupported, or refused without a gesture. Nothing to recover from.
      }
    }

    acquire()
    const onVisible = () => { if (!cancelled && document.visibilityState === "visible") acquire() }
    document.addEventListener("visibilitychange", onVisible)

    return () => {
      cancelled = true
      document.removeEventListener("visibilitychange", onVisible)
      lock?.release().catch(() => {})
    }
  }, [])

  const wake = useCallback(() => {
    setChromeVisible(true)
    clearTimeout(idleTimer.current)
    idleTimer.current = setTimeout(() => setChromeVisible(false), IDLE_MS)
  }, [])

  useEffect(() => {
    idleTimer.current = setTimeout(() => setChromeVisible(false), IDLE_MS)
    return () => clearTimeout(idleTimer.current)
  }, [])

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [])

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      // Denied without a user gesture, or unsupported.
    }
  }

  const current = slides[index]
  const next = slides[(index + 1) % Math.max(1, slides.length)]

  return (
    <div
      onPointerMove={wake}
      onPointerDown={wake}
      className="relative h-full w-full overflow-hidden bg-black"
    >
      {loading ? (
        <div className="flex h-full items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-white/30" />
        </div>
      ) : slides.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-sm text-white/50">
            {state?.programName
              ? `« ${state.programName} » ne sélectionne aucune image.`
              : "Aucune image à projeter."}
          </p>
          <Link
            href="/wall/programs"
            className="rounded-full bg-white/10 px-4 py-1.5 text-xs font-medium text-white/70 hover:bg-white/20"
          >
            Configurer les programmations
          </Link>
        </div>
      ) : (
        <>
          <AnimatePresence mode="sync">
            <motion.div
              key={current.id + index}
              initial={{ opacity: 0, scale: 1.04 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{
                opacity: { duration: 2 },
                scale: { duration: Math.max(3, state?.slideSeconds ?? 20), ease: "linear" },
              }}
              className="absolute inset-0"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={current.image} alt="" className="h-full w-full object-cover" />
            </motion.div>
          </AnimatePresence>

          {/* Warm the next frame so the crossfade never shows a blank */}
          {next && next.id !== current.id && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={next.image} alt="" className="pointer-events-none absolute h-px w-px opacity-0" />
          )}

          <AnimatePresence>
            {chromeVisible && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4 }}
                className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-linear-to-t from-black/70 to-transparent p-6"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white/90">{current.title}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-white/40">
                    <span className="font-mono">{index + 1} / {slides.length}</span>
                    {state?.programName && <span>· {state.programName}</span>}
                    {state?.schedule && <span>· {state.schedule}</span>}
                    <span>· {state?.slideSeconds ?? 20}s</span>
                    {state?.nsfwMode === "show" && (
                      <span className="text-muninn-orange">· NSFW autorisé</span>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Link
                    href="/wall/programs"
                    aria-label="Programmations du mur"
                    className="rounded-full bg-white/10 p-2.5 text-white/70 backdrop-blur hover:bg-white/20 transition-colors"
                  >
                    <Settings2 className="h-4 w-4" />
                  </Link>
                  <button
                    onClick={() => setPaused((p) => !p)}
                    aria-label={paused ? "Reprendre" : "Mettre en pause"}
                    className="rounded-full bg-white/10 p-2.5 text-white/70 backdrop-blur hover:bg-white/20 transition-colors"
                  >
                    {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                  </button>
                  <button
                    onClick={toggleFullscreen}
                    aria-label={isFullscreen ? "Quitter le plein écran" : "Plein écran"}
                    className="rounded-full bg-white/10 p-2.5 text-white/70 backdrop-blur hover:bg-white/20 transition-colors"
                  >
                    {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  )
}
