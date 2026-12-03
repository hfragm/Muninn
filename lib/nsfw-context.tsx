"use client"

import { useRouter } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"

/**
 * NSFW preferences live in Postgres — `settings.nsfwEnabled` for the master
 * switch, `tags.nsfw` for which tags count as NSFW. Nothing is kept in
 * localStorage, so the filter behaves the same in every browser and survives a
 * cache clear.
 *
 * Consumers must gate their data fetches on `ready`; until the server state has
 * landed there is no safe default to filter with.
 */

interface NsfwState {
  nsfwEnabled: boolean
  nsfwTags: string[]
  /** Ids of collections whose entire contents are hidden. */
  nsfwCollections: string[]
  /**
   * Set when a scheduled lens is forcing the gate. The toggle is disabled and
   * explains itself rather than silently doing nothing.
   */
  nsfwLockedBy: { lens: string; mode: "show" | "hide" } | null
  /** The account's sensitive sites, ASCII (lib/nsfw-sites.ts): every plume on them is sensitive. */
  nsfwSites: string[]
  /** Offer « Marquer comme sensible ? » for links on known adult sites. */
  nsfwSuggest: boolean
}

const EMPTY: NsfwState = {
  nsfwEnabled: false,
  nsfwTags: [],
  nsfwCollections: [],
  nsfwLockedBy: null,
  nsfwSites: [],
  nsfwSuggest: true,
}

export type NsfwMode = "hidden" | "veiled" | "visible"
export type NsfwParam = "1" | "veil" | "0"

/** Anything that may be sensitive: a plume (its tags, collections, or the server's flag). */
export interface Veilable {
  nsfw?: boolean
  /** Flagged by the server: sensitive for any reason (its mark, a tag, a collection, its site). */
  sensitive?: boolean
  /** Redacted by the server (the « Voilé » view): only a placeholder came over the wire. */
  veiled?: boolean
  tags?: { name: string; nsfw?: boolean }[]
  collections?: { id: string; nsfw?: boolean }[]
}

interface NsfwContextType extends NsfwState {
  /**
   * The three modes of the phone app. « Voilé » fetches sensitive plumes as
   * placeholders the server has redacted (no title, address or real image),
   * drawn blurred; revealing one fetches it in clear (`useReveal`). Like on
   * the phone, it is this device's choice (stored in the browser); the server
   * setting stays « hidden ».
   */
  mode: NsfwMode
  setMode: (m: NsfwMode) => void
  /**
   * The `nsfw` query parameter every read carries: "1" in Visible, "veil" in
   * Voilé, "0" in Masqué. The server only honours "1" when the account's
   * setting is on, so this is a request, never the key.
   */
  nsfwParam: NsfwParam
  /** Whether this plume is drawn blurred right now. */
  isVeiled: (b: Veilable) => boolean
  setNsfwEnabled: (v: boolean) => void
  setNsfwTags: (tags: string[]) => void
  setNsfwCollections: (ids: string[]) => void
  /** Replace the sensitive sites after /api/nsfw/sites answered (it returns the list). */
  setNsfwSites: (domains: string[]) => void
  setNsfwSuggest: (v: boolean) => void
  isNsfw: (tags: { name: string }[]) => boolean
  /**
   * A tag or collection name as it may be shown: a sensitive one reads
   * « Tag voilé » / « Collection voilée » unless the mode is Visible. For the
   * screens that list everything (lenses, wall programs, settings, reorder).
   */
  shownName: (kind: "tag" | "collection", item: { id?: string; name: string; nsfw?: boolean }) => string
  /** False until the server state has arrived. */
  ready: boolean
}

const NsfwContext = createContext<NsfwContextType>({
  ...EMPTY,
  mode: "hidden",
  setMode: () => {},
  nsfwParam: "0",
  isVeiled: () => false,
  setNsfwEnabled: () => {},
  setNsfwTags: () => {},
  setNsfwCollections: () => {},
  setNsfwSites: () => {},
  setNsfwSuggest: () => {},
  isNsfw: () => false,
  shownName: (_k, item) => item.name,
  ready: false,
})

function normalize(data: unknown): NsfwState {
  const d = (data ?? {}) as Record<string, unknown>
  return {
    nsfwEnabled: d.nsfwEnabled === true,
    nsfwTags: Array.isArray(d.nsfwTags) ? d.nsfwTags.filter((t): t is string => typeof t === "string") : [],
    nsfwCollections: Array.isArray(d.nsfwCollections)
      ? d.nsfwCollections.filter((t): t is string => typeof t === "string")
      : [],
    nsfwLockedBy:
      d.nsfwLockedBy && typeof d.nsfwLockedBy === "object"
        ? (d.nsfwLockedBy as NsfwState["nsfwLockedBy"])
        : null,
    nsfwSites: Array.isArray(d.nsfwSites) ? d.nsfwSites.filter((t): t is string => typeof t === "string") : [],
    nsfwSuggest: d.nsfwSuggest !== false,
  }
}

const VEIL_KEY = "muninn.veil"

export function NsfwProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<NsfwState>(EMPTY)
  const [ready, setReady] = useState(false)
  const [veil, setVeil] = useState(false)
  const router = useRouter()

  useEffect(() => {
    try {
      setVeil(localStorage.getItem(VEIL_KEY) === "1")
    } catch {
      // Private window or blocked storage: start unveiled-hidden.
    }
  }, [])
  const keepVeil = useCallback((v: boolean) => {
    setVeil(v)
    try {
      localStorage.setItem(VEIL_KEY, v ? "1" : "0")
    } catch {
      // Not stored: the choice lasts this visit.
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setState(normalize(data))
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setReady(true)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const persist = useCallback(async (patch: Partial<NsfwState>) => {
    // Optimistic so the toggle feels instant; the response is authoritative.
    setState((current) => ({ ...current, ...patch }))
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      })
      if (!res.ok) throw new Error(`PATCH /api/settings → ${res.status}`)
      setState(normalize(await res.json()))
      // The sidebar's collections and tags come from a server component that
      // applies the gate from the stored setting. Without this it keeps rendering
      // the pre-toggle list until the next navigation.
      router.refresh()
    } catch (err) {
      console.error("[nsfw] save failed, resyncing from server:", err)
      try {
        const res = await fetch("/api/settings")
        if (res.ok) setState(normalize(await res.json()))
      } catch {
        // Offline — leave the optimistic value; the next mount refetches.
      }
    }
  }, [router])

  const setNsfwEnabled = useCallback(
    (v: boolean) => {
      persist({ nsfwEnabled: v })
    },
    [persist]
  )

  const setNsfwTags = useCallback(
    (tags: string[]) => {
      persist({ nsfwTags: tags })
    },
    [persist]
  )

  const setNsfwCollections = useCallback(
    (ids: string[]) => {
      persist({ nsfwCollections: ids })
    },
    [persist]
  )

  // The list is written by /api/nsfw/sites, which answers with it: no PATCH here.
  const setNsfwSites = useCallback((domains: string[]) => {
    setState((current) => ({ ...current, nsfwSites: domains }))
    router.refresh()
  }, [router])

  const setNsfwSuggest = useCallback(
    (v: boolean) => {
      persist({ nsfwSuggest: v })
    },
    [persist]
  )

  const isNsfw = useCallback(
    (tags: { name: string }[]) => {
      if (state.nsfwEnabled) return false
      return tags.some((t) => state.nsfwTags.includes(t.name))
    },
    [state.nsfwEnabled, state.nsfwTags]
  )

  const veiled = veil && !state.nsfwEnabled && !state.nsfwLockedBy
  const mode: NsfwMode = state.nsfwEnabled ? "visible" : veiled ? "veiled" : "hidden"
  const setMode = useCallback(
    (m: NsfwMode) => {
      keepVeil(m === "veiled")
      if ((m === "visible") !== state.nsfwEnabled) persist({ nsfwEnabled: m === "visible" })
    },
    [keepVeil, persist, state.nsfwEnabled]
  )
  const isVeiled = useCallback(
    (b: Veilable) =>
      // A plume the server redacted is veiled whatever this tab thinks the mode is.
      b.veiled === true ||
      (veiled &&
      (b.nsfw === true ||
        b.sensitive === true ||
        !!b.tags?.some((t) => t.nsfw || state.nsfwTags.includes(t.name)) ||
        !!b.collections?.some((c) => c.nsfw || state.nsfwCollections.includes(c.id)))),
    [veiled, state.nsfwTags, state.nsfwCollections]
  )

  const shownName = useCallback(
    (kind: "tag" | "collection", item: { id?: string; name: string; nsfw?: boolean }) => {
      const sensitive = !!item.nsfw || (kind === "tag" ? state.nsfwTags.includes(item.name) : !!item.id && state.nsfwCollections.includes(item.id))
      if (!sensitive || mode === "visible") return item.name
      return kind === "tag" ? "Tag voilé" : "Collection voilée"
    },
    [mode, state.nsfwTags, state.nsfwCollections]
  )

  return (
    <NsfwContext.Provider
      value={{ ...state, mode, setMode, nsfwParam: mode === "visible" ? "1" : mode === "veiled" ? "veil" : "0", isVeiled, setNsfwEnabled, setNsfwTags, setNsfwCollections, setNsfwSites, setNsfwSuggest, isNsfw, shownName, ready }}
    >
      {children}
    </NsfwContext.Provider>
  )
}

export const useNsfw = () => useContext(NsfwContext)

/**
 * One veiled plume, fetched in clear on demand: the server sends « Voilé »
 * plumes redacted, so seeing one is an explicit request for that plume
 * (`reveal=1`). `reveal(true)` fetches it, `reveal(false)` forgets it — the
 * clear copy lives only in this component's state while it is shown.
 */
export function useReveal<T>(id: string) {
  const [plume, setPlume] = useState<T | null>(null)
  const wanted = useRef(false)
  const reveal = useCallback(
    (on: boolean) => {
      wanted.current = on
      if (!on) {
        setPlume(null)
        return
      }
      fetchRevealed<T>(id).then((b) => {
        // Let go before the answer came: it is dropped, not shown.
        if (wanted.current && b) setPlume(b)
      })
    },
    [id]
  )
  return { plume, reveal }
}

/** GET one plume in clear from the veiled view. Null when it can't be had. */
export async function fetchRevealed<T>(id: string): Promise<T | null> {
  try {
    const res = await fetch(`/api/bookmarks/${id}?nsfw=veil&reveal=1`, { cache: "no-store" })
    if (!res.ok) return null
    const b = await res.json()
    return b && !b.error && !b.veiled ? (b as T) : null
  } catch {
    return null
  }
}
