import { useEffect } from "react"

/**
 * A tap on the tab already shown scrolls that page back to the top, as in
 * most apps. The tab bar calls scrollToTop(tab); the page listens.
 */
const handlers = new Map<string, () => void>()

export function scrollToTop(tab: string) {
  handlers.get(tab)?.()
}

/** Run `toTop` when this page's tab is tapped again. */
export function useScrollToTop(tab: string, toTop: () => void) {
  useEffect(() => {
    handlers.set(tab, toTop)
    return () => {
      if (handlers.get(tab) === toTop) handlers.delete(tab)
    }
  }, [tab, toTop])
}
