import { useFocusEffect } from "expo-router"
import { useCallback, useEffect, useRef } from "react"
import { AppState } from "react-native"

/**
 * Re-run `refresh` whenever the screen comes back into view: on focus (back
 * from a bookmark, the add sheet, another tab) and when the app returns to
 * the foreground while this screen is the one showing (changes made on the
 * website in the meantime).
 *
 * The first focus is skipped: the screen's own mount load covers it.
 */
export function useRefreshOnReturn(refresh: () => unknown) {
  const latest = useRef(refresh)
  useEffect(() => {
    latest.current = refresh
  }, [refresh])
  const focused = useRef(false)
  const seen = useRef(false)

  useFocusEffect(
    useCallback(() => {
      focused.current = true
      if (seen.current) void latest.current()
      seen.current = true
      return () => {
        focused.current = false
      }
    }, [])
  )

  useEffect(() => {
    let last = AppState.currentState
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && last !== "active" && focused.current) void latest.current()
      last = state
    })
    return () => sub.remove()
  }, [])
}
