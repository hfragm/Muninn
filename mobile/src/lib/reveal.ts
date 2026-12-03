import { useCallback, useRef, useState } from "react"
import { usePrefs } from "./prefs"
import { api, ApiError } from "./session"
import type { Bookmark } from "./types"

/**
 * In « Voilé » the server sends sensitive plumes as placeholders (no title,
 * address, tags or real image). Seeing one is an explicit request for that one
 * plume: `reveal(true)` fetches it in clear (`reveal=1`), `reveal(false)`
 * forgets it. The clear copy lives only in component state, never in the
 * offline cache.
 *
 * Safe in a recycled list cell: a copy fetched for another plume is ignored.
 */
export function useReveal(id: string) {
  const [plume, setPlume] = useState<Bookmark | null>(null)
  const wanted = useRef<string | null>(null)
  const { ensureUnlocked } = usePrefs()
  const reveal = useCallback(
    (on: boolean) => {
      wanted.current = on ? id : null
      if (!on) {
        setPlume(null)
        return
      }
      void fetchRevealed(id).then(async (b) => {
        // With a code and no window: the code (or the finger), then the hold starts again.
        if (b === LOCKED) {
          wanted.current = null
          await ensureUnlocked()
          return
        }
        // Let go (or recycled) before the answer came: dropped, not shown.
        if (b && wanted.current === id) setPlume(b)
      })
    },
    [id, ensureUnlocked]
  )
  return { plume: plume?.id === id ? plume : null, reveal }
}

/** What fetchRevealed answers when the server wants the code first (its lib/nsfw-lock.ts). */
export const LOCKED = Symbol("locked")

/** One plume in clear from the veiled view; null when it can't be had, LOCKED when the code is needed. */
export async function fetchRevealed(id: string): Promise<Bookmark | null | typeof LOCKED> {
  try {
    const b = await api<Bookmark>(`/api/bookmarks/${id}?nsfw=veil&reveal=1`)
    return b && !b.veiled ? b : null
  } catch (e) {
    if (e instanceof ApiError && e.status === 403 && (e.body as { pinRequired?: boolean } | null)?.pinRequired) return LOCKED
    return null
  }
}

/** An image address that is already the server's blurred stand-in. */
export function isVeilUrl(src: string | null | undefined): boolean {
  return !!src && /^\/api\/veil\?/.test(src)
}

/**
 * What the server sends for a sensitive plume in « Voilé », made here for the
 * plumes that arrived in clear (Visible) before they go to the offline cache.
 * Kept to the fields a veiled card draws.
 */
export function veilPlaceholder(b: Bookmark): Bookmark {
  return {
    id: b.id,
    type: b.type,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
    dominantColor: b.dominantColor,
    colorHue: b.colorHue,
    colorSat: b.colorSat,
    title: "Contenu voilé",
    image: b.image ? (isVeilUrl(b.image) ? b.image : `/api/veil?id=${encodeURIComponent(b.id)}`) : null,
    url: null,
    tags: [],
    collections: [],
    nsfw: true,
    veiled: true,
  }
}
