"use client"

import { useRouter } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { NsfwPinDialog } from "@/components/NsfwPinDialog"
import { PANIC_KEY, StealthGuard } from "@/components/StealthGuard"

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
  /** The code and the timeout guarding « Visible », and this browser's window (lib/nsfw-lock.ts). */
  nsfwLock: NsfwLock
  /** Minutes of inactivity before « Visible » closes; 0: never. */
  nsfwTimeout: number
  /** Échap ×3 hides everything (components/StealthGuard.tsx). */
  nsfwEscape: boolean
  /** Where Échap ×3 goes: the hidden home page, or a harmless page. */
  nsfwPanicPage: "home" | "neutral"
  nsfwNeutralUrl: string
  /** Mode furtif: the tab always reads « Muninn ». */
  nsfwStealth: boolean
}

export interface NsfwLock {
  pin: boolean
  timeout: number
  unlocked: boolean
  expiresAt: string | null
}

const EMPTY: NsfwState = {
  nsfwEnabled: false,
  nsfwTags: [],
  nsfwCollections: [],
  nsfwLockedBy: null,
  nsfwSites: [],
  nsfwSuggest: true,
  nsfwLock: { pin: false, timeout: 0, unlocked: false, expiresAt: null },
  nsfwTimeout: 0,
  nsfwEscape: true,
  nsfwPanicPage: "home",
  nsfwNeutralUrl: "",
  nsfwStealth: false,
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
  /**
   * Resolves true when this browser may see sensitive content in clear (no
   * code, or a window already open); otherwise asks for the code first.
   */
  ensureUnlocked: (title?: string) => Promise<boolean>
  /** « Verrouiller »: closes this browser's window now. */
  lockNow: () => Promise<void>
  /** Re-reads the settings and the lock from the server. */
  refresh: () => Promise<void>
  /** The inactivity timeout; refused (false) when it lengthens it without a window. */
  setNsfwTimeout: (minutes: number) => Promise<boolean>
  /** Échap ×3 and the stealth mode's settings. Resolves to the server's error, or null. */
  saveStealth: (patch: Partial<Pick<NsfwState, "nsfwEscape" | "nsfwPanicPage" | "nsfwNeutralUrl" | "nsfwStealth">>) => Promise<string | null>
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
  ensureUnlocked: async () => false,
  lockNow: async () => {},
  refresh: async () => {},
  setNsfwTimeout: async () => false,
  saveStealth: async () => null,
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
    nsfwLock: normalizeLock(d.nsfwLock),
    nsfwTimeout: typeof d.nsfwTimeout === "number" ? d.nsfwTimeout : 0,
    nsfwEscape: d.nsfwEscape !== false,
    nsfwPanicPage: d.nsfwPanicPage === "neutral" ? "neutral" : "home",
    nsfwNeutralUrl: typeof d.nsfwNeutralUrl === "string" ? d.nsfwNeutralUrl : "",
    nsfwStealth: d.nsfwStealth === true,
  }
}

function normalizeLock(v: unknown): NsfwLock {
  const l = (v ?? {}) as Record<string, unknown>
  return {
    pin: l.pin === true,
    timeout: typeof l.timeout === "number" ? l.timeout : 0,
    unlocked: l.unlocked === true,
    expiresAt: typeof l.expiresAt === "string" ? l.expiresAt : null,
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
    // Échap ×3 asked the server for « Masqué » before leaving the page; if
    // that did not get through (offline, too slow), it is asked again here,
    // before anything waits on `ready`.
    let pending: Promise<Response | null> = Promise.resolve(null)
    try {
      if (sessionStorage.getItem(PANIC_KEY)) {
        pending = fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nsfwEnabled: false }) })
          .then((r) => {
            if (r.ok) sessionStorage.removeItem(PANIC_KEY)
            return r
          })
          .catch(() => null)
      }
    } catch {
      // No session storage: nothing was left behind.
    }
    pending
      .then(() => fetch("/api/settings"))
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

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/settings", { cache: "no-store" })
      if (res.ok) setState(normalize(await res.json()))
    } catch {
      // Offline: keep what we have.
    }
  }, [])

  // The code, asked by a dialog; the promise answers whoever needed it.
  const [prompt, setPrompt] = useState<{ title: string; submit: (pin: string) => Promise<string | null>; done: (ok: boolean) => void } | null>(null)
  const askPin = useCallback(
    (title: string, submit: (pin: string) => Promise<string | null>) =>
      new Promise<boolean>((resolve) => {
        setPrompt({
          title,
          submit: async (pin) => {
            const refused = await submit(pin)
            if (!refused) {
              setPrompt(null)
              resolve(true)
            }
            return refused
          },
          done: (ok) => {
            setPrompt(null)
            resolve(ok)
          },
        })
      }),
    []
  )

  const ensureUnlocked = useCallback(
    async (title = "Afficher le contenu sensible") => {
      if (!state.nsfwLock.pin || state.nsfwLock.unlocked) return true
      return askPin(title, async (pin) => {
        const res = await fetch("/api/nsfw/lock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) }).catch(() => null)
        const data = res ? await res.json().catch(() => null) : null
        if (!res?.ok) return data?.error ?? "Code refusé."
        setState((s) => ({ ...s, nsfwLock: normalizeLock(data) }))
        return null
      })
    },
    [askPin, state.nsfwLock.pin, state.nsfwLock.unlocked]
  )

  const lockNow = useCallback(async () => {
    await fetch("/api/nsfw/lock", { method: "DELETE" }).catch(() => {})
    await refresh()
    router.refresh()
  }, [refresh, router])

  const setNsfwTimeout = useCallback(async (minutes: number) => {
    const res = await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nsfwTimeout: minutes }) }).catch(() => null)
    if (!res?.ok) return false
    setState(normalize(await res.json()))
    return true
  }, [])

  const saveStealth = useCallback(async (patch: Partial<NsfwState>) => {
    const res = await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) }).catch(() => null)
    const data = res ? await res.json().catch(() => null) : null
    if (!res?.ok) return data?.error ?? "Enregistrement impossible."
    setState(normalize(data))
    return null
  }, [])

  // The deadline, kept by the server: when it passes, this tab drops back to
  // « Masqué » at once, and the pages fetch again without the sensitive plumes.
  useEffect(() => {
    if (!state.nsfwLock.unlocked || !state.nsfwLock.expiresAt) return
    const wait = Math.max(0, new Date(state.nsfwLock.expiresAt).getTime() - Date.now()) + 500
    const timer = setTimeout(() => {
      void refresh().then(() => router.refresh())
    }, Math.min(wait, 2_147_000_000))
    return () => clearTimeout(timer)
  }, [state.nsfwLock.unlocked, state.nsfwLock.expiresAt, refresh, router])

  // Signs of life: only while someone uses this tab (keys, pointer, wheel)
  // does it tell the server to start the timeout again. A tab left open sends
  // nothing, so its window closes. Back from the background, it asks the
  // server where things stand (the timer may have slept).
  const lastInput = useRef(0)
  useEffect(() => {
    if (!state.nsfwLock.unlocked || !state.nsfwLock.timeout) return
    const mark = () => {
      lastInput.current = Date.now()
    }
    const events = ["pointerdown", "keydown", "wheel", "touchstart", "pointermove"] as const
    for (const e of events) window.addEventListener(e, mark, { passive: true })
    const ping = setInterval(() => {
      if (Date.now() - lastInput.current > 60_000) return
      void fetch("/api/nsfw/lock", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ touch: true }) })
        .then((r) => (r.ok ? r.json() : null))
        .then((lock) => {
          if (!lock) return
          const next = normalizeLock(lock)
          if (!next.unlocked) void refresh().then(() => router.refresh())
          else setState((s) => ({ ...s, nsfwLock: next }))
        })
        .catch(() => {})
    }, 30_000)
    const back = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    document.addEventListener("visibilitychange", back)
    return () => {
      for (const e of events) window.removeEventListener(e, mark)
      clearInterval(ping)
      document.removeEventListener("visibilitychange", back)
    }
  }, [state.nsfwLock.unlocked, state.nsfwLock.timeout, refresh, router])

  const persist = useCallback(async (patch: Partial<NsfwState>) => {
    // Optimistic so the toggle feels instant; the response is authoritative.
    setState((current) => ({ ...current, ...patch }))
    try {
      const send = () =>
        fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        })
      let res = await send()
      // Unmarking with a code and no window: the code, then the same change once more.
      if (res.status === 403 && (await res.clone().json().catch(() => null))?.pinRequired && (await ensureUnlocked("Retirer une protection"))) {
        res = await send()
      }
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
  }, [router, ensureUnlocked])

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
      // « Visible » with a code and no window: the code first, sent with the
      // switch; the server opens the window and answers with the new state.
      if (m === "visible" && !state.nsfwEnabled && state.nsfwLock.pin && !state.nsfwLock.unlocked) {
        void askPin("Afficher le contenu sensible", async (pin) => {
          const res = await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nsfwEnabled: true, pin }) }).catch(() => null)
          const data = res ? await res.json().catch(() => null) : null
          if (!res?.ok) return data?.error ?? "Code refusé."
          keepVeil(false)
          setState(normalize(data))
          router.refresh()
          return null
        })
        return
      }
      keepVeil(m === "veiled")
      if ((m === "visible") !== state.nsfwEnabled) persist({ nsfwEnabled: m === "visible" })
    },
    [askPin, keepVeil, persist, router, state.nsfwEnabled, state.nsfwLock.pin, state.nsfwLock.unlocked]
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
      value={{ ...state, mode, setMode, nsfwParam: mode === "visible" ? "1" : mode === "veiled" ? "veil" : "0", isVeiled, setNsfwEnabled, setNsfwTags, setNsfwCollections, setNsfwSites, setNsfwSuggest, ensureUnlocked, lockNow, refresh, setNsfwTimeout, saveStealth, isNsfw, shownName, ready }}
    >
      {children}
      {ready ? <StealthGuard escape={state.nsfwEscape} stealth={state.nsfwStealth} target={state.nsfwPanicPage === "neutral" && state.nsfwNeutralUrl ? state.nsfwNeutralUrl : "/"} /> : null}
      <NsfwPinDialog open={!!prompt} title={prompt?.title ?? ""} submit={(pin) => prompt ? prompt.submit(pin) : Promise.resolve(null)} onClose={() => prompt?.done(false)} />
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
  const { ensureUnlocked } = useNsfw()
  const reveal = useCallback(
    (on: boolean) => {
      wanted.current = on
      if (!on) {
        setPlume(null)
        return
      }
      fetchRevealed<T>(id).then(async (b) => {
        // With a code and no window: the code, then the hold starts again.
        if (b === LOCKED) {
          wanted.current = false
          await ensureUnlocked()
          return
        }
        // Let go before the answer came: it is dropped, not shown.
        if (wanted.current && b) setPlume(b)
      })
    },
    [id, ensureUnlocked]
  )
  return { plume, reveal }
}

/** What fetchRevealed answers when the server wants the code first (lib/nsfw-lock.ts). */
export const LOCKED = Symbol("locked")

/** GET one plume in clear from the veiled view. Null when it can't be had, LOCKED when the code is needed. */
export async function fetchRevealed<T>(id: string): Promise<T | null | typeof LOCKED> {
  try {
    const res = await fetch(`/api/bookmarks/${id}?nsfw=veil&reveal=1`, { cache: "no-store" })
    if (res.status === 403) {
      const body = await res.json().catch(() => null)
      return body?.pinRequired ? LOCKED : null
    }
    if (!res.ok) return null
    const b = await res.json()
    return b && !b.error && !b.veiled ? (b as T) : null
  } catch {
    return null
  }
}
