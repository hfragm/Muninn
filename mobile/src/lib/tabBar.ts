import { useIsFocused } from "expo-router"
import { useEffect, useSyncExternalStore } from "react"

/**
 * Screens that put their own bar at the bottom (multi-select on the home
 * grid and on Lists) hide the tab bar meanwhile, as photo galleries do: the
 * floating tab bar otherwise covered their actions.
 */
const hiders = new Set<string>()
const listeners = new Set<() => void>()
let version = 0

function notify() {
  version++
  listeners.forEach((l) => l())
}

/** Hide the tab bar while `hidden` is true and this screen is the one shown. */
export function useHideTabBar(key: string, want: boolean) {
  const focused = useIsFocused()
  const hidden = want && focused
  useEffect(() => {
    if (!hidden) return
    hiders.add(key)
    notify()
    return () => {
      hiders.delete(key)
      notify()
    }
  }, [key, hidden])
}

/** Whether some screen asked the tab bar to step aside. */
export function useTabBarHidden(): boolean {
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version
  )
  return hiders.size > 0
}
