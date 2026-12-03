import { useEffect, useSyncExternalStore } from "react"
import { AppState } from "react-native"
import { usePrefs } from "./prefs"
import { api } from "./session"

/**
 * The unread notifications count, for the « Plus » tab and its rows.
 *
 * No phone push yet: the count is asked of the server when the app opens,
 * when it comes back to the foreground, every POLL ms while it is in front,
 * and whenever `refreshUnread()` is called (after reading). One store, one
 * poll, however many badges show it. The request carries the app's NSFW
 * params like any read: a notification about a hidden plume is not counted.
 */
const POLL = 2 * 60_000

let count = 0
let params = ""
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null
let appSub: { remove: () => void } | null = null
let inflight = false

export async function refreshUnread(): Promise<void> {
  if (inflight || !params) return
  inflight = true
  try {
    const d = await api<{ unread: number }>(`/api/notifications?count=1&${params}`)
    const next = Number(d?.unread) || 0
    if (next !== count) {
      count = next
      for (const l of listeners) l()
    }
  } catch {
    // Offline: keep the last count.
  } finally {
    inflight = false
  }
}

function start() {
  timer = setInterval(() => {
    if (AppState.currentState === "active") void refreshUnread()
  }, POLL)
  appSub = AppState.addEventListener("change", (s) => {
    if (s === "active") void refreshUnread()
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) start()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      if (timer) clearInterval(timer)
      appSub?.remove()
      timer = null
      appSub = null
    }
  }
}

/** The unread count, kept fresh while the component is mounted. */
export function useUnread(): number {
  const { nsfwParams } = usePrefs()
  const value = useSyncExternalStore(subscribe, () => count, () => 0)
  useEffect(() => {
    // A change of NSFW mode (or a panic) changes what counts.
    params = nsfwParams().toString()
    void refreshUnread()
  }, [nsfwParams])
  return value
}
