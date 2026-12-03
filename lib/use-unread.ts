"use client"

import { useEffect, useSyncExternalStore } from "react"
import { useNsfw } from "./nsfw-context"

/**
 * The unread notifications count, for the bell and the bottom bar.
 *
 * One store for the page, however many badges show it: a single poll runs
 * while at least one is mounted. It refreshes on mount, when the tab comes
 * back into view, every POLL ms while it is visible, and whenever
 * `refreshUnread()` is called (after marking read). The count carries the
 * NSFW view like every read of plumes: a notification about a hidden plume
 * is not counted.
 */
const POLL = 60_000

let count = 0
let param = "0"
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null
let inflight = false

function emit() {
  for (const l of listeners) l()
}

export async function refreshUnread(): Promise<void> {
  if (inflight || typeof document === "undefined" || document.visibilityState === "hidden") return
  inflight = true
  try {
    const res = await fetch(`/api/notifications?count=1&nsfw=${param}`, { cache: "no-store" })
    if (res.ok) {
      const next = Number((await res.json())?.unread) || 0
      if (next !== count) {
        count = next
        emit()
      }
    }
  } catch {
    // Offline or signed out: keep the last count.
  } finally {
    inflight = false
  }
}

function onVisible() {
  if (document.visibilityState === "visible") void refreshUnread()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    timer = setInterval(() => void refreshUnread(), POLL)
    document.addEventListener("visibilitychange", onVisible)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      if (timer) clearInterval(timer)
      timer = null
      document.removeEventListener("visibilitychange", onVisible)
    }
  }
}

/** The unread count, kept fresh while the component is mounted. */
export function useUnread(): number {
  const { nsfwParam, ready } = useNsfw()
  const value = useSyncExternalStore(subscribe, () => count, () => 0)
  useEffect(() => {
    if (!ready) return
    // A switch of the NSFW mode changes what counts.
    param = nsfwParam
    void refreshUnread()
  }, [nsfwParam, ready])
  return value
}
