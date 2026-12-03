import { File, Paths } from "expo-file-system"
import { useSyncExternalStore } from "react"
import { Platform } from "react-native"
import { veilPlaceholder } from "./reveal"
import { api, ApiError, duplicateOf } from "./session"
import { limitOf } from "./plan"
import type { Bookmark } from "./types"

/**
 * Offline support, deliberately small:
 *
 * - The home grid's last unfiltered page is kept on the phone, one copy
 *   without sensitive plumes and one with them. Offline, the grid shows the
 *   copy matching the *current* state, so a panic or NSFW-off never brings
 *   back a list that had NSFW in it. A sensitive plume is never written in
 *   clear: the copy that has them holds only the veiled placeholders the
 *   server sends in « Voilé » (made here from a Visible page), so the phone's
 *   storage never holds a title, address or real image of one.
 * - A bookmark saved with no network is queued and sent when it comes back.
 *
 * Plain files in the app's documents folder (the keystore is for secrets, not
 * for lists). The browser preview uses localStorage.
 */

/* ── tiny JSON file store ─────────────────────────────────────────────── */

async function readJSON<T>(name: string): Promise<T | null> {
  try {
    if (Platform.OS === "web") {
      const raw = globalThis.localStorage?.getItem(`muninn.${name}`)
      return raw ? (JSON.parse(raw) as T) : null
    }
    const f = new File(Paths.document, `${name}.json`)
    return f.exists ? (JSON.parse(await f.text()) as T) : null
  } catch {
    return null
  }
}

async function writeJSON(name: string, value: unknown): Promise<void> {
  try {
    if (Platform.OS === "web") {
      globalThis.localStorage?.setItem(`muninn.${name}`, JSON.stringify(value))
      return
    }
    const f = new File(Paths.document, `${name}.json`)
    if (!f.exists) f.create()
    await f.write(JSON.stringify(value))
  } catch {
    // A cache that can't be written is a cache that's empty next time.
  }
}

/** Fetch failed because there is no network, not because the server said no. */
export function isNetworkError(e: unknown): boolean {
  if (e instanceof ApiError) return false
  return e instanceof Error && /network request failed|failed to fetch|network error|load failed/i.test(e.message)
}

/* ── grid cache ───────────────────────────────────────────────────────── */

interface GridCache {
  savedAt: number
  items: Bookmark[]
}

// "grid-nsfw" was the earlier copy with sensitive plumes, written in clear.
const gridName = (nsfw: boolean) => `grid-${nsfw ? "veiled" : "safe"}`

async function removeJSON(name: string): Promise<void> {
  try {
    if (Platform.OS === "web") {
      globalThis.localStorage?.removeItem(`muninn.${name}`)
      return
    }
    const f = new File(Paths.document, `${name}.json`)
    if (f.exists) f.delete()
  } catch {
    // Left behind: nothing reads it any more.
  }
}

/**
 * Keep the grid for offline use. `isSensitive` says which plumes are; those
 * are dropped from the safe copy and veiled in the other, whatever the mode
 * they were fetched in.
 */
export function cacheGrid(nsfw: boolean, items: Bookmark[], isSensitive: (b: Bookmark) => boolean) {
  const kept = nsfw
    ? items.map((b) => (b.veiled ? b : isSensitive(b) ? veilPlaceholder(b) : b))
    : items.filter((b) => !b.veiled && !isSensitive(b))
  return writeJSON(gridName(nsfw), { savedAt: Date.now(), items: kept } satisfies GridCache)
}

export function readCachedGrid(nsfw: boolean) {
  return readJSON<GridCache>(gridName(nsfw))
}

/** Drop caches from earlier versions that held sensitive plumes in clear. */
export function purgeLegacyCaches() {
  return removeJSON("grid-nsfw")
}

/* ── outbox ───────────────────────────────────────────────────────────── */

/** The body of POST /api/bookmarks, as the add sheet built it. */
export type QueuedBookmark = Record<string, unknown> & { title: string; url?: string | null; image?: string | null }

let pending = 0
const listeners = new Set<() => void>()
const setPending = (n: number) => {
  pending = n
  listeners.forEach((l) => l())
}

export async function loadOutboxCount() {
  setPending((await readJSON<QueuedBookmark[]>("outbox"))?.length ?? 0)
}

export async function enqueueBookmark(body: QueuedBookmark) {
  const list = (await readJSON<QueuedBookmark[]>("outbox")) ?? []
  list.push(body)
  await writeJSON("outbox", list)
  setPending(list.length)
}

let flushing = false

/**
 * Send what was saved offline. Each bookmark with an address but no image has
 * its page read first, so it arrives with the image and description it would
 * have had. Stops at the first network failure and keeps the rest for later.
 * `duplicates` counts the ones the server refused because the link was already
 * in the collection: nothing was added for them, and the person should know.
 * `limited`: the server's words when it refused one for the free plan's
 * limit; the flush stops there and the queue is kept.
 */
export async function flushOutbox(): Promise<{ sent: number; duplicates: number; limited: string | null }> {
  if (flushing) return { sent: 0, duplicates: 0, limited: null }
  flushing = true
  let sent = 0
  let duplicates = 0
  let limited: string | null = null
  try {
    const list = (await readJSON<QueuedBookmark[]>("outbox")) ?? []
    while (list.length > 0) {
      const body = { ...list[0] }
      try {
        if (body.url && !body.image) {
          try {
            const m = await api<{ image?: string | null; favicon?: string | null; description?: string | null; analysis?: unknown; type?: string; video?: string | null }>(
              "/api/fetch-meta",
              { method: "POST", json: { url: body.url } }
            )
            body.image = m.image ?? null
            body.favicon = m.favicon ?? null
            body.description ??= m.description ?? null
            body.analysis = m.analysis ?? null
            // A direct link to a video: the server kept a copy (no poster
            // here, where nothing can be decoded in the background).
            if (m.video) {
              body.video = m.video
              body.type = "video"
            }
          } catch (e) {
            if (isNetworkError(e)) throw e
            // The page itself can't be read: save the bookmark as typed.
          }
        }
        await api("/api/bookmarks", { method: "POST", json: body })
        sent++
      } catch (e) {
        if (isNetworkError(e)) break
        // The free plan is full: keep them all, they go out once the account
        // can add again (subscription), rather than being dropped.
        limited = limitOf(e)
        if (limited) break
        // Already in the collection (409), or refused as bad data: drop it
        // rather than retry forever.
        if (duplicateOf(e)) duplicates++
      }
      list.shift()
      await writeJSON("outbox", list)
      setPending(list.length)
    }
  } finally {
    flushing = false
  }
  return { sent, duplicates, limited }
}

/** How many bookmarks are waiting to be sent. Re-renders when it changes. */
export function useOutboxCount(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => pending
  )
}
