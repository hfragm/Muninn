"use client"

import { useEffect } from "react"
/** Set by Échap ×3 for the page that replaces this one (read by NsfwProvider). */
export const PANIC_KEY = "muninn.panic"

/** Three presses of Échap within this window trigger the panic. */
const WINDOW_MS = 1000
const NEUTRAL_TITLE = "Muninn"

/**
 * Échap ×3 and the stealth mode, on the web (the phone's panic is the shake
 * or the taps, mobile/src/lib/prefs.tsx).
 *
 * Échap pressed three times within a second, wherever the focus is (listened
 * to in the capture phase, before any dialog handles it), and at once:
 *
 *   1. the screen is covered, every image, video and frame of the page loses
 *      its source, and `window.stop()` stops what was still loading: nothing
 *      sensitive stays on screen, nothing more arrives;
 *   2. the page that comes next is told to start hidden (session storage,
 *      read by NsfwProvider before anything is fetched), and « Voilé » is
 *      dropped;
 *   3. the server is asked for « Masqué » (`keepalive`, so it survives the
 *      page): hidden everywhere, phone included, every unlock window closed;
 *   4. the tab is *replaced* (`location.replace`), not navigated: by the home
 *      page, hidden, or by the harmless page chosen in the settings. The page
 *      that was open (a sensitive plume, say) does not stay behind as the
 *      previous page: Back does not bring it back. What came before it in the
 *      history cannot be erased by a page, so those entries stay, but they
 *      open hidden, since the server now answers « Masqué ».
 *
 * Mode furtif: the tab's title stays « Muninn » whatever the page sets, so
 * nothing about a plume shows in the tab bar, the window switcher or the
 * history menu. The icon is Muninn's own, never a site's favicon. Muninn
 * sends no browser notification at all.
 */
export function StealthGuard({ escape, stealth, target }: { escape: boolean; stealth: boolean; target: string }) {
  useEffect(() => {
    if (!escape) return
    const presses: number[] = []
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      const now = Date.now()
      presses.push(now)
      while (presses.length && now - presses[0] > WINDOW_MS) presses.shift()
      if (presses.length >= 3) {
        presses.length = 0
        e.preventDefault()
        e.stopPropagation()
        panic(target)
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [escape, target])

  useEffect(() => {
    if (!stealth) return
    const keep = () => {
      if (document.title !== NEUTRAL_TITLE) document.title = NEUTRAL_TITLE
    }
    keep()
    const observer = new MutationObserver(keep)
    observer.observe(document.head, { childList: true, subtree: true, characterData: true })
    return () => observer.disconnect()
  }, [stealth])

  return null
}

let panicking = false

function panic(target: string) {
  if (panicking) return
  panicking = true

  // 1. Off the screen, now.
  const cover = document.createElement("div")
  cover.setAttribute("aria-hidden", "true")
  cover.style.cssText = `position:fixed;inset:0;z-index:2147483647;background:${getComputedStyle(document.body).backgroundColor || "#fff"}`
  document.body.appendChild(cover)
  document.querySelectorAll<HTMLElement>("img, video, audio, source, iframe, picture, image").forEach((el) => {
    if (el instanceof HTMLMediaElement) el.pause()
    el.removeAttribute("srcset")
    el.removeAttribute("src")
    el.removeAttribute("href")
    el.removeAttribute("poster")
  })
  document.querySelectorAll<HTMLElement>("[style*='background']").forEach((el) => {
    el.style.backgroundImage = "none"
  })
  document.title = NEUTRAL_TITLE
  try {
    window.stop()
  } catch {
    // Not available: the replacement below stops everything anyway.
  }

  // 2. The next page starts hidden.
  try {
    sessionStorage.setItem(PANIC_KEY, "1")
    localStorage.setItem("muninn.veil", "0")
  } catch {
    // Storage blocked: the server's answer below is what counts.
  }

  // 3. Hidden on the server, for every device.
  const hidden = fetch("/api/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nsfwEnabled: false }),
    keepalive: true,
  })
    .then((r) => {
      if (r.ok) sessionStorage.removeItem(PANIC_KEY)
    })
    .catch(() => {})

  // 4. Replaced, not navigated: the open page does not stay as « previous ».
  void Promise.race([hidden, new Promise((r) => setTimeout(r, 1500))]).finally(() => {
    window.location.replace(target)
  })
}
