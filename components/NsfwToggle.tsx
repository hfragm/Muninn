"use client"

import { motion, AnimatePresence } from "framer-motion"
import { Eye, EyeOff, Lock, ScanEye } from "lucide-react"
import { useNsfw } from "@/lib/nsfw-context"

/** `compact`: a round raised icon button, the label in its tooltip (the sidebar footer row). */
export function NsfwToggle({ compact = false }: { compact?: boolean }) {
  const { mode, setMode, ready, nsfwLockedBy } = useNsfw()
  // A click steps through the phone's three modes: masqué, voilé, visible.
  const next = mode === "hidden" ? "veiled" : mode === "veiled" ? "visible" : "hidden"
  const label = mode === "hidden" ? "NSFW masqué" : mode === "veiled" ? "NSFW voilé" : "NSFW visible"

  // A scheduled lens can force the gate. Saying so beats a toggle that flips back.
  const locked = !!nsfwLockedBy

  return (
    <button
      onClick={() => setMode(next)}
      disabled={!ready || locked}
      title={
        locked
          ? `Imposé par la lentille « ${nsfwLockedBy!.lens} » (${nsfwLockedBy!.mode === "hide" ? "masqué" : "affiché"})`
          : compact
            ? label
            : undefined
      }
      className={compact ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[color-mix(in_srgb,var(--tint)_14%,transparent)] text-[var(--tint)] transition-transform active:scale-95 disabled:opacity-40" : "flex w-full items-center gap-2 rounded-2xl px-2.5 py-2 text-sm text-muninn-ink/50 enabled:hover:raised-sm hover:text-muninn-ink disabled:cursor-default disabled:opacity-40"}
      aria-label={`${label}, changer`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={mode}
          initial={{ scale: 0.6, opacity: 0, rotate: -15 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          exit={{ scale: 0.6, opacity: 0, rotate: 15 }}
          transition={{ duration: 0.15 }}
          className="flex"
        >
          {mode === "visible" ? <Eye className="h-4 w-4" /> : mode === "veiled" ? <ScanEye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </motion.span>
      </AnimatePresence>
      {compact ? null : label}
      {locked && !compact && <Lock className="ml-auto h-3 w-3" />}
    </button>
  )
}
