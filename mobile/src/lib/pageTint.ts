import { useEffect, useSyncExternalStore } from "react"

/**
 * The dominant colour of each tab's page, which the centre + button takes.
 * A screen announces it (the chosen list's colour on Lists); a tab that says
 * nothing keeps its default.
 */
const tints: Record<string, string | undefined> = {}
const listeners = new Set<() => void>()
let version = 0

function set(tab: string, color: string | undefined) {
  if (tints[tab] === color) return
  tints[tab] = color
  version++
  listeners.forEach((l) => l())
}

/** Announce this tab's colour while the screen shows it. */
export function useAnnouncePageTint(tab: string, color: string | undefined) {
  useEffect(() => {
    set(tab, color)
  }, [tab, color])
}

/** The colour announced for a tab, if any. */
export function usePageTint(tab: string): string | undefined {
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version
  )
  return tints[tab]
}
