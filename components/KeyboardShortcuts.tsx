"use client"

import { CommandPalette } from "@/components/CommandPalette"
import { useDialog } from "@/lib/use-dialog"
import { AnimatePresence, motion } from "framer-motion"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

/**
 * Global keyboard handling.
 *
 * Two rules run through all of it:
 *
 *   - Nothing fires while you are typing. A shortcut that eats a keystroke in a
 *     notes field is worse than no shortcut.
 *   - `g` starts a chord (`g` then `h` for home), vim-style, so single letters
 *     stay free and there is nothing to memorise beyond the second key. The
 *     chord expires after a second so a stray `g` doesn't swallow what follows.
 */

const GO_TO: Record<string, { href: string; label: string }> = {
  h: { href: "/", label: "Accueil" },
  c: { href: "/collections", label: "Collections" },
  t: { href: "/tags", label: "Tags" },
  s: { href: "/stats", label: "Statistiques" },
  d: { href: "/discover", label: "Découvrir" },
  r: { href: "/review", label: "Élagage" },
  w: { href: "/wall", label: "Mur" },
  l: { href: "/lenses", label: "Lentilles" },
  p: { href: "/settings", label: "Réglages" },
}

const CHORD_MS = 1000

/** True when focus is somewhere that consumes typing. */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable
}

export function KeyboardShortcuts() {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [chord, setChord] = useState<string | null>(null)
  const chordTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const router = useRouter()

  const clearChord = useCallback(() => {
    clearTimeout(chordTimer.current)
    setChord(null)
  }, [])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const meta = e.metaKey || e.ctrlKey

      // ⌘K works everywhere, including from a field — it's the way out.
      if (meta && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setPaletteOpen((o) => !o)
        return
      }

      if (isTyping(e.target)) return
      if (e.altKey || meta) return

      // Resolve a pending chord first.
      if (chord === "g") {
        const dest = GO_TO[e.key.toLowerCase()]
        clearChord()
        if (dest) { e.preventDefault(); router.push(dest.href) }
        return
      }

      switch (e.key) {
        case "g":
          e.preventDefault()
          setChord("g")
          clearTimeout(chordTimer.current)
          chordTimer.current = setTimeout(() => setChord(null), CHORD_MS)
          break
        case "/":
          e.preventDefault()
          // The grid's own search box, when there is one; the palette otherwise.
          {
            const search = document.querySelector<HTMLInputElement>('input[placeholder*="Search"], input[placeholder*="Recherch"]')
            if (search) search.focus()
            else setPaletteOpen(true)
          }
          break
        case "n":
          e.preventDefault()
          router.push("/?add=1")
          break
        case "?":
          e.preventDefault()
          setHelpOpen((o) => !o)
          break
        case "Escape":
          setHelpOpen(false)
          clearChord()
          break
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      clearTimeout(chordTimer.current)
    }
  }, [chord, clearChord, router])

  return (
    <>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      {/* Chord indicator — otherwise a half-typed `g` is invisible state. */}
      <AnimatePresence>
        {chord && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-lg bg-muninn-ink px-3 py-1.5 font-mono text-xs text-muninn-paper shadow-lg"
          >
            g … <span className="text-muninn-paper/50">aller à</span>
          </motion.div>
        )}
      </AnimatePresence>

      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
    </>
  )
}

function ShortcutHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  // All text: useDialog focuses the sheet itself, so Tab and Escape start from here.
  const dialogRef = useDialog(open, onClose)
  const groups: { title: string; rows: [string, string][] }[] = [
    {
      title: "Général",
      rows: [
        ["⌘K", "Palette de commandes"],
        ["/", "Rechercher"],
        ["n", "Nouvelle plume"],
        ["?", "Cette aide"],
        ["esc", "Fermer"],
      ],
    },
    {
      title: "Aller à : g puis…",
      rows: Object.entries(GO_TO).map(([k, v]) => [`g ${k}`, v.label] as [string, string]),
    },
  ]

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-[90] bg-muninn-ink/30 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="shortcut-help-title"
            className="fixed left-1/2 top-1/2 z-[100] w-[min(30rem,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-[26px] bg-muninn-paper p-5 shadow-2xl"
          >
            <h2 id="shortcut-help-title" className="mb-4 font-display text-lg font-bold text-muninn-ink">Raccourcis</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              {groups.map((g) => (
                <div key={g.title}>
                  <p className="mb-2 text-2xs font-semibold uppercase tracking-wider text-muninn-ink/40">
                    {g.title}
                  </p>
                  <div className="space-y-1">
                    {g.rows.map(([key, label]) => (
                      <div key={key} className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-muninn-ink/70">{label}</span>
                        <kbd className="shrink-0 rounded border border-muninn-muted bg-muninn-paper px-1.5 py-0.5 font-mono text-2xs text-muninn-ink/60">
                          {key}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-2xs text-muninn-ink/35">
              Aucun raccourci ne se déclenche pendant que tu écris dans un champ.
            </p>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
