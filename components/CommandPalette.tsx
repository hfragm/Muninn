"use client"

import { AnimatePresence, motion } from "framer-motion"
import {
  BarChart2, CornerDownLeft, FolderOpen, Glasses, Home, Monitor, Plus,
  Search, Settings, Shuffle, Sprout, Tag,
} from "lucide-react"
import { useDialog } from "@/lib/use-dialog"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

/**
 * ⌘K palette: jump to a page, or find a bookmark by name.
 *
 * Search is debounced and server-side, so it reaches the whole library rather
 * than whatever the grid happens to have loaded. Navigation entries are matched
 * locally and always shown first — they should feel instant and never wait on a
 * network round-trip.
 */

interface Bookmark { id: string; title: string; image?: string | null; favicon?: string | null }

interface NavCommand {
  label: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  keywords: string
}

const NAV: NavCommand[] = [
  { label: "Toutes les plumes", href: "/", icon: Home, keywords: "accueil home grille" },
  { label: "Nouvelle plume", href: "/?add=1", icon: Plus, keywords: "nouveau new ajout capture" },
  { label: "Collections", href: "/collections", icon: FolderOpen, keywords: "dossiers" },
  { label: "Tags", href: "/tags", icon: Tag, keywords: "étiquettes labels" },
  { label: "Statistiques", href: "/stats", icon: BarChart2, keywords: "carotte chiffres" },
  { label: "Découvrir", href: "/discover", icon: Shuffle, keywords: "hasard aléatoire découvrir" },
  { label: "Élagage", href: "/review", icon: Sprout, keywords: "revue tri nettoyage prune" },
  { label: "Mur", href: "/wall", icon: Monitor, keywords: "écran projection diaporama" },
  { label: "Programmations du mur", href: "/wall/programs", icon: Monitor, keywords: "horaires plages écran" },
  { label: "Lentilles", href: "/lenses", icon: Glasses, keywords: "contextes lens" },
  { label: "Réglages", href: "/settings", icon: Settings, keywords: "paramètres options stockage" },
]

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<Bookmark[]>([])
  const [cursor, setCursor] = useState(0)
  const [searching, setSearching] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()
  // Tab stays inside, focus goes back afterwards (Escape is the field's own, below).
  const dialogRef = useDialog(open, onClose)

  const q = query.trim().toLowerCase()
  const navMatches = q
    ? NAV.filter((n) => n.label.toLowerCase().includes(q) || n.keywords.includes(q))
    : NAV.slice(0, 6)

  const items = [
    ...navMatches.map((n) => ({ kind: "nav" as const, ...n })),
    ...results.map((b) => ({ kind: "bookmark" as const, ...b })),
  ]

  useEffect(() => {
    if (!open) { setQuery(""); setResults([]); setCursor(0) }
  }, [open])

  // Debounced so typing doesn't fire a query per keystroke.
  useEffect(() => {
    if (!open || q.length < 2) { setResults([]); return }
    let cancelled = false
    setSearching(true)
    const t = setTimeout(() => {
      fetch(`/api/bookmarks?q=${encodeURIComponent(q)}&limit=8`)
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => { if (!cancelled) setResults(Array.isArray(d) ? d : []) })
        .catch(() => {})
        .finally(() => { if (!cancelled) setSearching(false) })
    }, 180)
    return () => { cancelled = true; clearTimeout(t) }
  }, [q, open])

  useEffect(() => { setCursor(0) }, [q])

  const run = useCallback(
    (item: (typeof items)[number]) => {
      onClose()
      router.push(item.kind === "nav" ? item.href : `/bookmark/${item.id}`)
    },
    [onClose, router]
  )

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(c + 1, items.length - 1)) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)) }
    else if (e.key === "Enter") { e.preventDefault(); if (items[cursor]) run(items[cursor]) }
    else if (e.key === "Escape") { e.preventDefault(); onClose() }
  }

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
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Palette de commandes"
            className="fixed left-1/2 top-[12vh] z-[100] w-[min(36rem,92vw)] -translate-x-1/2 overflow-hidden rounded-[26px] bg-muninn-paper shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-muninn-muted px-4">
              <Search className="h-4 w-4 shrink-0 text-muninn-ink/30" />
              <input
                ref={inputRef}
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Aller à… ou chercher une plume"
                className="w-full bg-transparent py-3.5 text-sm text-muninn-ink placeholder:text-muninn-ink/30 focus:outline-none"
              />
              {searching && <span className="text-2xs text-muninn-ink/30">…</span>}
            </div>

            <div className="max-h-[50vh] overflow-y-auto p-1.5">
              {items.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-muninn-ink/35">Aucun résultat</p>
              ) : (
                items.map((item, i) => {
                  const active = i === cursor
                  return (
                    <button
                      key={item.kind === "nav" ? item.href : item.id}
                      onClick={() => run(item)}
                      onMouseEnter={() => setCursor(i)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                        active ? "bg-muninn-muted text-muninn-ink" : "text-muninn-ink/70"
                      }`}
                    >
                      {item.kind === "nav" ? (
                        <item.icon className="h-4 w-4 shrink-0 text-muninn-ink/40" />
                      ) : item.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.image} alt="" className="h-6 w-6 shrink-0 rounded object-cover" />
                      ) : (
                        <span className="h-4 w-4 shrink-0" />
                      )}
                      <span className="min-w-0 flex-1 truncate">
                        {item.kind === "nav" ? item.label : item.title}
                      </span>
                      {active && <CornerDownLeft className="h-3 w-3 shrink-0 text-muninn-ink/30" />}
                    </button>
                  )
                })
              )}
            </div>

            <div className="flex items-center gap-3 border-t border-muninn-muted px-4 py-2 text-2xs text-muninn-ink/30">
              <span><kbd className="font-mono">↑↓</kbd> naviguer</span>
              <span><kbd className="font-mono">↵</kbd> ouvrir</span>
              <span><kbd className="font-mono">esc</kbd> fermer</span>
              <span className="ml-auto"><kbd className="font-mono">?</kbd> tous les raccourcis</span>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
