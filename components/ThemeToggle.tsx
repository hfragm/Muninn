"use client"

import { Moon, Sun } from "lucide-react"
import { useEffect, useState } from "react"

/** `compact`: a round raised icon button, the label in its tooltip (the sidebar footer row). */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [dark, setDark] = useState(false)

  useEffect(() => {
    const stored = localStorage.getItem("muninn-theme")
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches
    const isDark = stored === "dark" || (!stored && prefersDark)
    setDark(isDark)
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light")
  }, [])

  function toggle() {
    const next = !dark
    setDark(next)
    document.documentElement.setAttribute("data-theme", next ? "dark" : "light")
    localStorage.setItem("muninn-theme", next ? "dark" : "light")
  }

  return (
    <button
      onClick={toggle}
      className={compact ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[color-mix(in_srgb,var(--tint)_14%,transparent)] text-[var(--tint)] transition-transform active:scale-95 disabled:opacity-40" : "flex w-full items-center gap-2 rounded-2xl px-2.5 py-2 text-sm text-muninn-ink/50 hover:raised-sm hover:text-muninn-ink"}
      aria-label="Changer de thème"
      title={compact ? (dark ? "Thème clair" : "Thème sombre") : undefined}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      {compact ? null : dark ? "Thème clair" : "Thème sombre"}
    </button>
  )
}
