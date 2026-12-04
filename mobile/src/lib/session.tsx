import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { getJSON, setJSON } from "./storage"

/**
 * Who we are talking to, and with what token.
 *
 * The app holds no data of its own: every screen reads and writes through the
 * same /api routes as the website, on the user's own server. That is what keeps
 * phone and web on one database.
 */

const KEY = "muninn.session"

/** The hosted Muninn. A self-hosted server is typed in instead. */
export const DEFAULT_SERVER = "https://muninn.asgard-ht.eu"

interface Stored {
  server: string
  token: string | null
  email: string
  /** The account's public handle, and whether it administers the server. */
  username?: string
  role?: "admin" | "user"
}

const EMPTY: Stored = { server: DEFAULT_SERVER, token: null, email: "" }

/**
 * The saved server and token, read straight from storage. For code that runs
 * outside the React tree, like the home-screen widget's background task.
 */
export function readStoredSession(): Promise<Stored> {
  return getJSON<Stored>(KEY, EMPTY)
}

/** Module-level copy, so api() works outside React too. */
let current: Stored = EMPTY
let onUnauthorized: () => void = () => {}

/**
 * This phone's window on sensitive content (the server's lib/nsfw-lock.ts):
 * the token the server gave when the code was entered, sent with every
 * request as `X-Muninn-Nsfw`. Kept in memory only: closing the app, signing
 * out or a panic forgets it, and the code is asked again.
 */
let nsfwGrant: string | null = null

export function setNsfwGrant(token: string | null) {
  nsfwGrant = token
}

export function hasNsfwGrant(): boolean {
  return !!nsfwGrant
}

const grantHeader = (): Record<string, string> => (nsfwGrant ? { "X-Muninn-Nsfw": nsfwGrant } : {})

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** True when the server answered with something that isn't JSON (an HTML page). */
    public notJson = false,
    /** Where the request ended up after redirects. */
    public finalUrl = "",
    /** The parsed JSON body of the refusal, e.g. { bookmarkId } with a 409. */
    public body: unknown = null
  ) {
    super(message)
  }
}

/** The plume already holding this link, when POST /api/bookmarks refused a duplicate (409). */
export function duplicateOf(e: unknown): string | null {
  if (!(e instanceof ApiError) || e.status !== 409) return null
  const id = (e.body as { bookmarkId?: unknown } | null)?.bookmarkId
  return typeof id === "string" ? id : null
}

/**
 * `.catch(goneIsDone)` on a DELETE: the server answers 404 when nothing was
 * deleted (already gone, from the site or another device). For the person,
 * that is the outcome they asked for; any other failure still throws.
 */
export function goneIsDone(e: unknown): void {
  if (e instanceof ApiError && e.status === 404) return
  throw e
}

/**
 * Why sign-in failed, in words the person can act on.
 *
 * The common trap: a Muninn server that predates the phone app has no
 * /api/mobile/token, so its proxy redirects the request to the /login page and
 * the app receives HTML. Say that, instead of "unexpected response".
 */
export function explainSignInError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401) return "Email ou mot de passe incorrect."
    if (e.notJson && /\/login(\?|$)/.test(e.finalUrl)) {
      return "Ce serveur Muninn n'a pas encore l'accès mobile. Mets-le à jour (version avec /api/mobile/token), puis réessaie."
    }
    if (e.notJson || e.status === 404) {
      return "Cette adresse ne répond pas comme un serveur Muninn à jour. Vérifie l'adresse, et que le serveur a l'accès mobile (/api/mobile/token)."
    }
    if (e.status >= 500) return `Le serveur a rencontré une erreur (${e.status}). Regarde ses journaux.`
    return e.message
  }
  if (e instanceof Error && /network request failed|failed to fetch/i.test(e.message)) {
    return "Serveur injoignable. Vérifie l'adresse et ta connexion."
  }
  return e instanceof Error ? e.message : "Connexion impossible."
}

/** "muninn.example.fr" → "https://muninn.example.fr", no trailing slash. */
export function normalizeServer(input: string): string {
  let s = input.trim().replace(/\/+$/, "")
  if (s && !/^https?:\/\//i.test(s)) s = `https://${s}`
  return s
}

/** Image paths from the API are often relative (`/uploads/…`). */
export function resolveUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined
  // Any URI with a scheme (https:, data:, file:, content:, blob:) is already
  // absolute; only server paths like /uploads/… get the server prefix.
  if (/^[a-z][a-z0-9+.-]*:/i.test(path)) return path
  return `${current.server}${path.startsWith("/") ? "" : "/"}${path}`
}

/**
 * Server address and auth header, for transfers that cannot go through api():
 * a video is sent straight from its file on disk, without loading it into JS.
 */
export function rawEndpoint(path: string): { url: string; headers: Record<string, string> } {
  return {
    url: `${current.server}${path}`,
    headers: current.token ? { Authorization: `Bearer ${current.token}`, ...grantHeader() } : {},
  }
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init
  // The token this request carries: a 401 only signs out if it is still the one in use.
  const sent = current.token
  const res = await fetch(`${current.server}${path}`, {
    ...rest,
    headers: {
      Accept: "application/json",
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(current.token ? { Authorization: `Bearer ${current.token}`, ...grantHeader() } : {}),
      ...headers,
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  })
  // A request sent with a token that was replaced meanwhile (the password
  // was just changed here, which revokes it) says nothing about the new one.
  if (res.status === 401 && current.token && current.token === sent) onUnauthorized()
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // An HTML page here means we hit something that isn't Muninn's API.
    throw new ApiError(res.status, "Réponse inattendue du serveur", true, res.url ?? "")
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `Erreur ${res.status}`
    throw new ApiError(res.status, msg, false, "", data)
  }
  return data as T
}

export interface SignUpInput {
  email: string
  username: string
  password: string
  acceptTerms: boolean
  /** The version of the terms shown (hosted service), from /api/settings/public. */
  termsVersion?: string
  confirmAge: boolean
}

type TokenAnswer = { token: string; username?: string; role?: "admin" | "user" }

interface SessionContext {
  ready: boolean
  server: string
  email: string
  username: string
  isAdmin: boolean
  signedIn: boolean
  signIn: (server: string, email: string, password: string) => Promise<void>
  signUp: (server: string, input: SignUpInput) => Promise<void>
  signOut: () => Promise<void>
  /** Swap in the token the server handed back after a password change (the old one is revoked). */
  adoptToken: (token: string) => Promise<void>
  /** Forget everything about the account once the server has deleted it. */
  forget: () => Promise<void>
}

const Ctx = createContext<SessionContext | null>(null)

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Stored>(EMPTY)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    getJSON<Stored>(KEY, EMPTY).then((s) => {
      // Installs from before the hosted server had no default address.
      if (!s.server) s = { ...s, server: DEFAULT_SERVER }
      current = s
      setState(s)
      setReady(true)
    })
  }, [])

  const signOut = useCallback(async () => {
    // Keep the server and email: signing back in should be one field.
    nsfwGrant = null
    const next = { ...current, token: null }
    current = next
    setState(next)
    await setJSON(KEY, next)
  }, [])

  useEffect(() => {
    onUnauthorized = () => void signOut()
  }, [signOut])

  const signIn = useCallback(async (serverInput: string, email: string, password: string) => {
    const server = normalizeServer(serverInput)
    if (!server) throw new Error("Indique l'adresse de ton serveur Muninn")
    current = { server, email, token: null }
    const answer = await api<TokenAnswer>("/api/mobile/token", {
      method: "POST",
      json: { email, password },
    })
    // eslint-disable-next-line react-hooks/immutability -- keep is a hoisted function declaration
    await keep(server, email, answer)
  }, [])

  const signUp = useCallback(async (serverInput: string, input: SignUpInput) => {
    const server = normalizeServer(serverInput)
    if (!server) throw new Error("Indique l'adresse de ton serveur Muninn")
    current = { server, email: input.email, token: null }
    const answer = await api<TokenAnswer>("/api/register", { method: "POST", json: input })
    await keep(server, input.email, answer)
  }, [])

  async function keep(server: string, email: string, answer: TokenAnswer) {
    const next: Stored = { server, email, token: answer.token, username: answer.username, role: answer.role }
    current = next
    setState(next)
    await setJSON(KEY, next)
  }

  const adoptToken = useCallback(async (token: string) => {
    const next = { ...current, token }
    current = next
    setState(next)
    await setJSON(KEY, next)
  }, [])

  const forget = useCallback(async () => {
    const next = { ...EMPTY, server: current.server }
    current = next
    setState(next)
    await setJSON(KEY, next)
  }, [])

  const value = useMemo<SessionContext>(
    () => ({
      ready,
      server: state.server,
      email: state.email,
      username: state.username ?? "",
      isAdmin: state.role === "admin",
      signedIn: !!state.token,
      signIn,
      signUp,
      signOut,
      adoptToken,
      forget,
    }),
    [ready, state, signIn, signUp, signOut, adoptToken, forget]
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSession(): SessionContext {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error("useSession outside SessionProvider")
  return ctx
}
