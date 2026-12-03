import * as Haptics from "expo-haptics"
import { router } from "expo-router"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { AppState, Platform, useColorScheme, View } from "react-native"
import * as SecureStore from "expo-secure-store"
import { askPinCode } from "@/components/PinSheet"
import { verifyOwner } from "./biometric"
import { api, ApiError, hasNsfwGrant, setNsfwGrant, useSession } from "./session"
import { getJSON, setJSON } from "./storage"
import { DEFAULT_REMINDER, disableReviewReminder, enableReviewReminder, type ReminderPrefs } from "./reviewReminder"
import { dark, light, type Palette } from "./theme"
import type { NsfwLock, Settings } from "./types"

/**
 * Everything the screens share: theme, the NSFW gate, the home filters, and the
 * panic mode that ties the last two together.
 *
 * Theme and panic preferences are per device, like the web's theme toggle. The
 * NSFW switch is not: it lives in the server's `settings` table, so flipping it
 * here flips it on the website too.
 */

export type PanicTrigger = "lists" | "discover" | "title" | "shake"

export interface PanicConfig {
  enabled: boolean
  trigger: PanicTrigger
  taps: 2 | 3 | 4
  goHome: boolean
  clearFilters: boolean
  /** Face ID before NSFW can come back after a panic. */
  requireBiometric: boolean
  /**
   * Blank Muninn's preview in Android's recent apps (FLAG_SECURE). Off by
   * default because Android only offers it together with blocking screenshots.
   */
  hideInRecents: boolean
}

interface LocalPrefs {
  theme: "system" | "light" | "dark"
  /** Ask for Face ID / fingerprint every time the app opens. */
  appLock: boolean
  panic: PanicConfig
  /**
   * Set by a panic, cleared only by verifying the owner. While set, every query
   * hides NSFW and bypasses lenses — a lens forcing NSFW on must not undo the
   * panic. Persisted, so killing and reopening the app doesn't undo it either.
   */
  panicLocked: boolean
  /** The Élagage notification. Read by the background task from storage too. */
  reminder: ReminderPrefs
  /**
   * "Voilé" chosen: NSFW bookmarks are fetched but shown blurred. Phone only:
   * the server setting stays "hidden", so the website shows nothing.
   */
  veil: boolean
  /** Going to the background turns "Visible" back into "Voilé". */
  veilOnLeave: boolean
  /** Imported photos keep where they were taken (see lib/place.ts). Off by default. */
  photoPlace: boolean
  /** The look of the centre + button: plain neumorphism, cut paper, or the first paper discs. */
  fabStyle: FabStyle
  /**
   * The account's code kept on this phone, released by the fingerprint
   * (expo-secure-store, behind the phone's own authentication): the server
   * still checks the code, the finger only saves typing it.
   */
  pinBiometric: boolean
}

export type FabStyle = "neu" | "paper" | "discs"

export type NsfwMode = "hidden" | "veiled" | "visible"

const DEFAULTS: LocalPrefs = {
  theme: "system",
  appLock: false,
  panic: { enabled: true, trigger: "lists", taps: 3, goHome: true, clearFilters: true, requireBiometric: true, hideInRecents: false },
  panicLocked: false,
  reminder: DEFAULT_REMINDER,
  veil: false,
  veilOnLeave: false,
  photoPlace: false,
  fabStyle: "neu",
  pinBiometric: false,
}

export interface HomeFilters {
  q: string
  type: string
  tag: string
  collection: string
  hue: number | null
  hueRange: number
  /** "hue": the rainbow view, whole collection in spectrum order; "title": A to Z. */
  sort: "createdAt" | "hue" | "title"
  /**
   * The collection was opened as a folder (from Collections or a widget),
   * not picked as a chip on the home grid: the tab bar then shows
   * Collections, and Back returns there.
   */
  folder: boolean
}

export const NO_FILTERS: HomeFilters = { q: "", type: "", tag: "", collection: "", hue: null, hueRange: 25, sort: "createdAt", folder: false }

const KEY = "muninn.prefs"

interface PrefsContext extends LocalPrefs {
  palette: Palette
  isDark: boolean
  ready: boolean
  setTheme: (t: LocalPrefs["theme"]) => void
  setAppLock: (v: boolean) => Promise<void>
  setPanic: (p: Partial<PanicConfig>) => void
  /** Returns false if turning it on was refused (notification permission). */
  setReminder: (r: Partial<ReminderPrefs>) => Promise<boolean>

  /**
   * NSFW shown in full. False in "Voilé": names of NSFW tags and collections
   * stay out of every list, and only images appear, blurred.
   */
  nsfwEnabled: boolean
  nsfwMode: NsfwMode
  /** Returns false if refused (biometric failed after a panic, lens lock, network). */
  setNsfwMode: (m: NsfwMode) => Promise<boolean>
  setVeilOnLeave: (v: boolean) => void
  setPhotoPlace: (v: boolean) => void
  setFabStyle: (v: FabStyle) => void
  /** True when this bookmark must be drawn blurred, with its title hidden. */
  isVeiled: (b: { nsfw?: boolean; sensitive?: boolean; veiled?: boolean; tags?: { name: string; nsfw?: boolean }[]; collections?: { id: string; nsfw?: boolean }[] }) => boolean
  /**
   * The name to show for a tag or collection: a sensitive one reads
   * « Tag voilé » / « Collection voilée » unless sensitive content is set to
   * Visible. For management screens that list everything (lenses, wall
   * programs, settings, reorder) without spelling out what is private.
   */
  shownName: (kind: "tag" | "collection", item: { id?: string; name: string; nsfw?: boolean }) => string
  nsfwLockedBy: Settings["nsfwLockedBy"]
  /** The lens in effect now (chosen or scheduled), null without one or during a panic. */
  activeLens: NonNullable<Settings["activeLens"]> | null
  /** Returns false if the change was refused (biometric failed, lens lock). */
  setNsfwEnabled: (v: boolean) => Promise<boolean>
  refreshSettings: () => Promise<void>
  /** Sensitive whatever the mode: an NSFW tag or collection, or the server's flags. */
  isSensitive: (b: { nsfw?: boolean; sensitive?: boolean; veiled?: boolean; tags?: { name: string; nsfw?: boolean }[]; collections?: { id: string; nsfw?: boolean }[] }) => boolean
  /**
   * Query params every bookmark read must carry: nsfw=1 in Visible, nsfw=veil
   * in Voilé (the server then sends sensitive plumes redacted, nothing
   * legible), nsfw=0 in Masqué.
   */
  nsfwParams: () => URLSearchParams
  /**
   * For lists of names and counts (collection pickers, stats): like
   * nsfwParams, so a panic still bypasses lenses, but without NSFW in
   * "Voilé": a picker of « Collection voilée » entries would let a plume be
   * filed somewhere nobody can read.
   */
  namesParams: () => URLSearchParams

  filters: HomeFilters
  setFilters: (f: Partial<HomeFilters>) => void
  /** Bumped by a panic so mounted lists drop what they're showing at once. */
  panicEpoch: number
  triggerPanic: () => void

  /** The server's lock on « Visible »: the code, the timeout, this phone's window. */
  nsfwLock: NsfwLock
  /** Minutes of inactivity before « Visible » closes; 0: never. */
  nsfwTimeout: number
  /** Refused (false) when it lengthens the timeout and the code is not given. */
  setNsfwTimeout: (minutes: number) => Promise<boolean>
  /** True when this phone may see sensitive content in clear; asks for the code first if needed. */
  ensureUnlocked: (title?: string) => Promise<boolean>
  /** « Verrouiller »: closes this phone's window now. */
  lockNow: () => Promise<void>
  /** The account's sensitive sites (ASCII), and the adult-site suggestion. */
  nsfwSites: string[]
  setNsfwSites: (domains: string[]) => void
  nsfwSuggest: boolean
  setNsfwSuggest: (v: boolean) => void
  setPinBiometric: (v: boolean) => Promise<boolean>
}

const NO_LOCK: NsfwLock = { pin: false, timeout: 0, unlocked: false, expiresAt: null }
/** Where the code is kept for the fingerprint (pinBiometric). */
const PIN_KEY = "muninn.nsfwPin"

const Ctx = createContext<PrefsContext | null>(null)

export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme()
  const { signedIn } = useSession()
  const [prefs, setPrefs] = useState<LocalPrefs>(DEFAULTS)
  const [ready, setReady] = useState(false)
  const [serverNsfw, setServerNsfw] = useState(false)
  const [nsfwLockedBy, setNsfwLockedBy] = useState<Settings["nsfwLockedBy"]>(null)
  const [activeLens, setActiveLens] = useState<Settings["activeLens"]>(null)
  const [nsfwNames, setNsfwNames] = useState<{ tags: string[]; collections: string[] }>({ tags: [], collections: [] })
  const [filters, setFiltersState] = useState<HomeFilters>(NO_FILTERS)
  const [panicEpoch, setPanicEpoch] = useState(0)
  const [lock, setLockState] = useState<NsfwLock>(NO_LOCK)
  const lockRef = useRef(lock)
  const setLock = useCallback((l: NsfwLock) => {
    lockRef.current = l
    setLockState(l)
  }, [])
  const [nsfwTimeout, setTimeoutState] = useState(0)
  const [nsfwSites, setNsfwSitesState] = useState<string[]>([])
  const [nsfwSuggest, setNsfwSuggestState] = useState(true)
  const prefsRef = useRef(prefs)
  useEffect(() => {
    prefsRef.current = prefs
  }, [prefs])

  useEffect(() => {
    getJSON<LocalPrefs>(KEY, DEFAULTS).then((p) => {
      const panic = { ...DEFAULTS.panic, ...p.panic }
      // The Élagage tab became the Listes tab, in the same place: carry the gesture over.
      if ((panic.trigger as string) === "review") panic.trigger = "lists"
      setPrefs({ ...DEFAULTS, ...p, panic, reminder: { ...DEFAULTS.reminder, ...p.reminder } })
      setReady(true)
    })
  }, [])

  const update = useCallback((patch: Partial<LocalPrefs>) => {
    // The ref is updated at once too: a panic followed by an unlock in the same
    // tick must see the panic.
    const next = { ...prefsRef.current, ...patch }
    prefsRef.current = next
    setPrefs(next)
    void setJSON(KEY, next)
  }, [])

  const refreshSettings = useCallback(
    () =>
      api<Settings>("/api/settings")
        .then((s) => {
          const l = s.nsfwLock ?? NO_LOCK
          // The server closed this phone's window (the timeout, Masqué elsewhere): forget the token.
          if (!l.unlocked && hasNsfwGrant()) setNsfwGrant(null)
          setLock(l)
          setTimeoutState(s.nsfwTimeout ?? 0)
          setNsfwSitesState(s.nsfwSites ?? [])
          setNsfwSuggestState(s.nsfwSuggest !== false)
          setServerNsfw(s.nsfwEnabled)
          setNsfwLockedBy(s.nsfwLockedBy)
          setActiveLens(s.activeLens ?? null)
          setNsfwNames({ tags: s.nsfwTags ?? [], collections: s.nsfwCollections ?? [] })
        })
        // Keep the last known value. With no value at all, NSFW stays hidden.
        .catch(() => {}),
    [setLock]
  )

  useEffect(() => {
    if (signedIn) void refreshSettings()
  }, [signedIn, refreshSettings])

  const nsfwEnabled = !prefs.panicLocked && serverNsfw
  // A lens that forces NSFW decides the mode outright: « Voilé » showed on the
  // selector while a hiding lens had the grid masked.
  const nsfwMode: NsfwMode = prefs.panicLocked
    ? "hidden"
    : nsfwLockedBy?.mode === "hide"
      ? "hidden"
      : nsfwLockedBy?.mode === "show"
        ? "visible"
        : serverNsfw
          ? "visible"
          : prefs.veil
            ? "veiled"
            : "hidden"
  const veiled = nsfwMode === "veiled"

  const nsfwParams = useCallback(() => {
    const p = new URLSearchParams()
    // Veiled still fetches NSFW bookmarks, as server-made placeholders drawn
    // blurred. "1" is only a request: the server honours it only when the
    // account's setting is on.
    p.set("nsfw", nsfwEnabled ? "1" : veiled ? "veil" : "0")
    if (prefsRef.current.panicLocked) p.set("lens", "none")
    return p
  }, [nsfwEnabled, veiled])
  const namesParams = useCallback(() => {
    const p = nsfwParams()
    if (veiled) p.set("nsfw", "0")
    return p
  }, [nsfwParams, veiled])

  const isSensitive = useCallback<PrefsContext["isSensitive"]>(
    (b) =>
      b.veiled === true ||
      b.nsfw === true ||
      b.sensitive === true ||
      !!b.tags?.some((t) => t.nsfw || nsfwNames.tags.includes(t.name)) ||
      !!b.collections?.some((c) => c.nsfw || nsfwNames.collections.includes(c.id)),
    [nsfwNames]
  )
  // A plume the server redacted is veiled whatever the mode says.
  const isVeiled = useCallback<PrefsContext["isVeiled"]>((b) => b.veiled === true || (veiled && isSensitive(b)), [veiled, isSensitive])

  const shownName = useCallback<PrefsContext["shownName"]>(
    (kind, item) => {
      const sensitive = !!item.nsfw || (kind === "tag" ? nsfwNames.tags.includes(item.name) : !!item.id && nsfwNames.collections.includes(item.id))
      if (!sensitive || nsfwMode === "visible") return item.name
      return kind === "tag" ? "Tag voilé" : "Collection voilée"
    },
    [nsfwMode, nsfwNames]
  )

  /** Opens this phone's window with the code. Null when accepted, else the server's message. */
  const openWindow = useCallback(
    async (pin: string): Promise<string | null> => {
      try {
        const r = await api<NsfwLock & { grant?: string }>("/api/nsfw/lock", { method: "POST", json: { pin } })
        if (r.grant) setNsfwGrant(r.grant)
        setLock({ pin: r.pin, timeout: r.timeout, unlocked: r.unlocked, expiresAt: r.expiresAt })
        return null
      } catch (e) {
        return e instanceof ApiError ? e.message : "Code refusé."
      }
    },
    [setLock]
  )

  const ensureUnlocked = useCallback(
    async (title = "Afficher le contenu sensible") => {
      if (!lockRef.current.pin || (lockRef.current.unlocked && hasNsfwGrant())) return true
      // The code kept for the fingerprint: reading it asks for the finger.
      if (prefsRef.current.pinBiometric && Platform.OS !== "web") {
        const saved = await SecureStore.getItemAsync(PIN_KEY, { requireAuthentication: true, authenticationPrompt: title }).catch(() => null)
        if (saved) {
          if (!(await openWindow(saved))) return true
          // Changed elsewhere: forget it, ask for the new one.
          await SecureStore.deleteItemAsync(PIN_KEY).catch(() => {})
        }
      }
      return askPinCode(title, async (pin) => {
        const refused = await openWindow(pin)
        if (!refused && prefsRef.current.pinBiometric && Platform.OS !== "web") {
          await SecureStore.setItemAsync(PIN_KEY, pin, { requireAuthentication: true }).catch(() => {})
        }
        return refused
      })
    },
    [openWindow]
  )

  const lockNow = useCallback(async () => {
    setNsfwGrant(null)
    await api("/api/nsfw/lock", { method: "DELETE" }).catch(() => {})
    await refreshSettings()
  }, [refreshSettings])

  const setNsfwEnabled = useCallback(
    async (v: boolean) => {
      if (v && prefsRef.current.panicLocked) {
        if (prefsRef.current.panic.requireBiometric) {
          const ok = await verifyOwner("Réafficher le contenu masqué")
          if (!ok) return false
        }
        update({ panicLocked: false })
      }
      if (nsfwLockedBy) return false
      // With a code, the window first (the server refuses « Visible » without it).
      if (v && !(await ensureUnlocked())) return false
      setServerNsfw(v)
      try {
        const s = await api<Settings>("/api/settings", { method: "PATCH", json: { nsfwEnabled: v } })
        // A timeout without a code: the switch itself opened the window.
        if (s.grant) setNsfwGrant(s.grant)
        if (!v) setNsfwGrant(null)
        if (s.nsfwLock) setLock(s.nsfwLock)
        setServerNsfw(s.nsfwEnabled)
      } catch {
        setServerNsfw(!v)
        return false
      }
      return true
    },
    [nsfwLockedBy, update, ensureUnlocked, setLock]
  )

  const setNsfwTimeout = useCallback(
    async (minutes: number) => {
      const send = () => api<Settings>("/api/settings", { method: "PATCH", json: { nsfwTimeout: minutes } })
      try {
        let s: Settings
        try {
          s = await send()
        } catch (e) {
          // Lengthening it with a code needs the window, like any loosening.
          if (!(e instanceof ApiError && e.status === 403) || !(await ensureUnlocked("Allonger le délai"))) return false
          s = await send()
        }
        setTimeoutState(s.nsfwTimeout ?? minutes)
        if (s.nsfwLock) setLock(s.nsfwLock)
        return true
      } catch {
        return false
      }
    },
    [ensureUnlocked, setLock]
  )

  // The deadline, kept by the server: when it passes, the app asks where
  // things stand, and drops to « Masqué ».
  useEffect(() => {
    if (!lock.unlocked || !lock.expiresAt) return
    const wait = Math.max(0, new Date(lock.expiresAt).getTime() - Date.now()) + 500
    const t = setTimeout(() => void refreshSettings(), Math.min(wait, 2_147_000_000))
    return () => clearTimeout(t)
  }, [lock.unlocked, lock.expiresAt, refreshSettings])

  // Signs of life: a touch in the last minute restarts the server's timeout,
  // every 30 seconds at most. An app left open untouched sends nothing.
  const lastTouch = useRef(0)
  useEffect(() => {
    if (!lock.unlocked || !lock.timeout) return
    const ping = setInterval(() => {
      if (Date.now() - lastTouch.current > 60_000) return
      void api<NsfwLock>("/api/nsfw/lock", { method: "PATCH", json: { touch: true } })
        .then((l) => {
          if (!l.unlocked) void refreshSettings()
          else setLock(l)
        })
        .catch(() => {})
    }, 30_000)
    return () => clearInterval(ping)
  }, [lock.unlocked, lock.timeout, refreshSettings, setLock])

  // Back in the foreground: the window may have closed meanwhile.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && signedIn) void refreshSettings()
    })
    return () => sub.remove()
  }, [signedIn, refreshSettings])

  const setNsfwMode = useCallback(
    async (m: NsfwMode) => {
      // Showing anything again after a panic goes through the same check as before.
      if (m !== "hidden" && prefsRef.current.panicLocked) {
        if (prefsRef.current.panic.requireBiometric && !(await verifyOwner("Réafficher le contenu masqué"))) return false
        update({ panicLocked: false })
      }
      if (m === "visible") {
        update({ veil: false })
        return setNsfwEnabled(true)
      }
      update({ veil: m === "veiled" })
      // Hidden and veiled both keep the server, and so the website, on hidden.
      return serverNsfw ? setNsfwEnabled(false) : true
    },
    [setNsfwEnabled, update, serverNsfw]
  )

  // "Revenir au voile en quittant l'app": Visible doesn't survive going to the background.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" && prefsRef.current.veilOnLeave && nsfwMode === "visible") void setNsfwMode("veiled")
    })
    return () => sub.remove()
  }, [nsfwMode, setNsfwMode])

  // Stable: screens put it in effect dependencies.
  // Changing the collection any other way than as a folder drops the folder.
  const setFilters = useCallback(
    (f: Partial<HomeFilters>) => setFiltersState((prev) => ({ ...prev, ...f, ...(f.collection !== undefined && f.folder === undefined ? { folder: false } : {}) })),
    []
  )

  const triggerPanic = useCallback(() => {
    const cfg = prefsRef.current.panic
    // Local first, synchronously: nothing may wait on the network here.
    // The window goes too: showing again asks for the code (and the finger).
    setNsfwGrant(null)
    setLock({ ...lockRef.current, unlocked: false, expiresAt: null })
    update({ panicLocked: true })
    setServerNsfw(false)
    setPanicEpoch((e) => e + 1)
    if (cfg.clearFilters) setFiltersState(NO_FILTERS)
    // navigate, not replace: replace stacks a second copy of the tabs.
    if (cfg.goHome) router.navigate("/")
    // The only feedback: a buzz the person feels and the room doesn't see.
    if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    // Then persist it, so the website hides NSFW too (and every window closes, there too).
    void api("/api/settings", { method: "PATCH", json: { nsfwEnabled: false } }).catch(() => {})
  }, [update, setLock])

  const palette = useMemo(() => {
    // A lens may force its theme (Soirée, Nuit…) while it is in effect.
    // Panic bypasses lenses, their theme included.
    const lensTheme = prefs.panicLocked ? null : activeLens?.theme
    const theme = lensTheme === "dark" || lensTheme === "light" ? lensTheme : prefs.theme
    const isDark = theme === "dark" || (theme === "system" && scheme === "dark")
    return isDark ? dark : light
  }, [prefs.theme, prefs.panicLocked, activeLens, scheme])

  const value = useMemo<PrefsContext>(
    () => ({
      ...prefs,
      ready,
      palette,
      isDark: palette === dark,
      activeLens: prefs.panicLocked ? null : (activeLens ?? null),
      setTheme: (theme) => update({ theme }),
      setAppLock: async (v) => {
        // Turning the lock on proves the biometric works before relying on it.
        if (v && !(await verifyOwner("Activer le verrouillage"))) return
        update({ appLock: v })
      },
      setPanic: (p) => update({ panic: { ...prefsRef.current.panic, ...p } }),
      setReminder: async (r) => {
        const next = { ...prefsRef.current.reminder, ...r }
        if (r.enabled === true && !(await enableReviewReminder())) return false
        if (r.enabled === false) await disableReviewReminder()
        update({ reminder: next })
        return true
      },
      nsfwEnabled,
      nsfwMode,
      setNsfwMode,
      setVeilOnLeave: (veilOnLeave) => update({ veilOnLeave }),
      setPhotoPlace: (photoPlace) => update({ photoPlace }),
      setFabStyle: (fabStyle) => update({ fabStyle }),
      isVeiled,
      isSensitive,
      shownName,
      nsfwLockedBy: prefs.panicLocked ? null : nsfwLockedBy,
      setNsfwEnabled,
      refreshSettings,
      nsfwParams,
      namesParams,
      filters,
      setFilters,
      panicEpoch,
      triggerPanic,
      nsfwLock: lock,
      nsfwTimeout,
      setNsfwTimeout,
      ensureUnlocked,
      lockNow,
      nsfwSites,
      setNsfwSites: setNsfwSitesState,
      nsfwSuggest,
      setNsfwSuggest: (v) => {
        setNsfwSuggestState(v)
        void api("/api/settings", { method: "PATCH", json: { nsfwSuggest: v } }).catch(() => setNsfwSuggestState(!v))
      },
      setPinBiometric: async (v) => {
        if (Platform.OS === "web") return false
        if (!v) await SecureStore.deleteItemAsync(PIN_KEY).catch(() => {})
        else if (!(await verifyOwner("Utiliser l'empreinte pour le code"))) return false
        update({ pinBiometric: v })
        return true
      },
    }),
    [prefs, ready, palette, update, nsfwEnabled, nsfwMode, setNsfwMode, isVeiled, isSensitive, shownName, nsfwLockedBy, setNsfwEnabled, refreshSettings, nsfwParams, namesParams, filters, setFilters, panicEpoch, triggerPanic, activeLens, lock, nsfwTimeout, setNsfwTimeout, ensureUnlocked, lockNow, nsfwSites, nsfwSuggest]
  )

  return (
    <Ctx.Provider value={value}>
      {/* Any touch counts as a sign of life for the server's timeout (see above). */}
      <View style={{ flex: 1 }} onTouchStart={() => (lastTouch.current = Date.now())}>
        {children}
      </View>
    </Ctx.Provider>
  )
}

export function usePrefs(): PrefsContext {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error("usePrefs outside PrefsProvider")
  return ctx
}

/**
 * Counts rapid taps for the panic gesture.
 *
 * Returns a handler to call on every tap. When the configured number of taps
 * lands within the window, the panic fires; otherwise `single` runs once the
 * window closes, so a normal tap still does its normal thing.
 */
export function usePanicTaps(trigger: PanicTrigger, single: () => void, windowMs = 450) {
  const { panic, triggerPanic } = usePrefs()
  const count = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const armed = panic.enabled && panic.trigger === trigger

  return useCallback(() => {
    if (!armed) return single()
    count.current += 1
    if (timer.current) clearTimeout(timer.current)
    if (count.current >= panic.taps) {
      count.current = 0
      triggerPanic()
      return
    }
    timer.current = setTimeout(() => {
      count.current = 0
      single()
    }, windowMs)
  }, [armed, panic.taps, single, triggerPanic, windowMs])
}
