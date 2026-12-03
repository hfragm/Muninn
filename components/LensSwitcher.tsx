"use client"

import { useToast } from "@/components/Toaster"
import { AnimatePresence, motion } from "framer-motion"
import { Check, ChevronDown, Glasses, Settings2 } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import { ItemIcon } from "@/components/ItemIcon"

interface Lens {
  id: string
  name: string
  icon?: string | null
  includeTags: string[]
  excludeTags: string[]
  theme?: string | null
}

/**
 * Switches the active viewing context. Selecting a lens rewrites what the whole
 * app shows, so the choice is persisted server-side rather than kept per-tab.
 *
 * A lens may also force a theme — that's applied to <html> here, since the theme
 * script in the root layout only knows about the global preference.
 */
/** `compact`: a round raised icon button opening the same menu (the sidebar footer row). */
export function LensSwitcher({ compact = false }: { compact?: boolean }) {
  const [lenses, setLenses] = useState<Lens[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const router = useRouter()

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/lenses")
      if (!res.ok) return
      const data = await res.json()
      setLenses(Array.isArray(data.lenses) ? data.lenses : [])
      setActiveId(data.activeLensId ?? null)
    } catch {
      // Sidebar keeps working without lenses.
    }
  }, [])

  useEffect(() => { load() }, [load])

  // Honour a lens-forced theme; fall back to the stored global preference.
  useEffect(() => {
    const active = lenses.find((l) => l.id === activeId)
    const root = document.documentElement
    if (active?.theme) {
      root.setAttribute("data-theme", active.theme)
      return
    }
    try {
      const stored = localStorage.getItem("muninn-theme")
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches
      if (stored === "dark" || (!stored && prefersDark)) root.setAttribute("data-theme", "dark")
      else root.removeAttribute("data-theme")
    } catch {
      // No localStorage — leave whatever is already applied.
    }
  }, [activeId, lenses])

  async function select(id: string | null) {
    setBusy(true)
    const previous = activeId
    setActiveId(id)
    setOpen(false)
    try {
      const res = await fetch("/api/lenses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activeLensId: id }),
      })
      if (!res.ok) throw new Error()
      // Server-side filtering changed; every list on screen is now stale.
      router.refresh()
    } catch {
      setActiveId(previous)
      toast.error("Changement de lentille échoué")
    } finally {
      setBusy(false)
    }
  }

  if (lenses.length === 0) {
    return (
      <Link
        href="/lenses"
        title={compact ? "Lentilles" : undefined}
        aria-label="Lentilles"
        className={compact ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[color-mix(in_srgb,var(--tint)_14%,transparent)] text-[var(--tint)] transition-transform active:scale-95 disabled:opacity-40" : "flex w-full items-center gap-2 rounded-2xl px-2.5 py-2 text-sm text-muninn-ink/50 hover:raised-sm hover:text-muninn-ink"}
      >
        <Glasses className="h-4 w-4" />
        {compact ? null : "Lentilles"}
      </Link>
    )
  }

  const active = lenses.find((l) => l.id === activeId) ?? null

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={busy}
        aria-expanded={open}
        title={compact ? `Lentille : ${active?.name ?? "toutes"}` : undefined}
        aria-label={compact ? `Lentille : ${active?.name ?? "toutes"}` : undefined}
        className={compact ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[color-mix(in_srgb,var(--tint)_14%,transparent)] text-[var(--tint)] transition-transform active:scale-95 disabled:opacity-40" : `flex w-full items-center gap-2 rounded-2xl px-2.5 py-2 text-sm disabled:opacity-40 ${
          active
            ? "inset font-semibold text-muninn-teal"
            : "text-muninn-ink/50 hover:raised-sm hover:text-muninn-ink"
        }`}
      >
        {active?.icon ? <span className="text-base leading-none"><ItemIcon icon={active.icon} /></span> : <Glasses className="h-4 w-4" />}
        {compact ? null : (
          <>
            <span className="flex-1 truncate text-left">{active?.name ?? "Toutes"}</span>
            <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
          </>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.12 }}
              className={`raised absolute bottom-full left-0 z-40 mb-2 overflow-hidden rounded-[20px] py-1.5 ${compact ? "w-56" : "right-0"}`}
            >
              <button
                onClick={() => select(null)}
                className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs text-muninn-ink/70 hover:bg-muninn-muted"
              >
                <span className="w-3.5">{activeId === null && <Check className="h-3.5 w-3.5 text-muninn-teal" />}</span>
                Toutes
              </button>
              {lenses.map((l) => (
                <button
                  key={l.id}
                  onClick={() => select(l.id)}
                  className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs text-muninn-ink/70 hover:bg-muninn-muted"
                >
                  <span className="w-3.5">{activeId === l.id && <Check className="h-3.5 w-3.5 text-muninn-teal" />}</span>
                  {l.icon && <span className="leading-none"><ItemIcon icon={l.icon} /></span>}
                  <span className="truncate">{l.name}</span>
                </button>
              ))}
              <Link
                href="/lenses"
                onClick={() => setOpen(false)}
                className="mt-1 flex items-center gap-2 border-t border-muninn-muted px-2.5 py-1.5 text-xs text-muninn-ink/40 hover:bg-muninn-muted hover:text-muninn-ink/70"
              >
                <Settings2 className="h-3.5 w-3.5" />
                Gérer
              </Link>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}
