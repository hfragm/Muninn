import { In, Like } from "typeorm"
import { getDB } from "./db"
import { SettingEntity } from "./entities/setting.entity"

export interface AppSettings {
  /** Master switch: true = NSFW-tagged bookmarks are shown. */
  nsfwEnabled: boolean
  /** Image URL used as the /login wallpaper, or null for the plain background. */
  loginBackground: string | null
  /** Currently active lens, or null for the unfiltered view. */
  activeLensId: string | null
  /**
   * Restrict the ambient wall to one collection, or null for the whole library.
   * A screen in the hallway showing family photos shouldn't also show everything
   * else you happen to have saved.
   */
  wallCollectionId: string | null
  /**
   * Offer « Marquer comme sensible ? » when a plume's link is on a known adult
   * site (lib/nsfw-sites.ts). A suggestion only: nothing is marked without a click.
   */
  nsfwSuggest: boolean
  /**
   * Minutes without activity after which « Visible » closes by itself (the
   * server answers « hide », lib/nsfw-lock.ts). 0: never.
   */
  nsfwTimeout: number
  /** Échap pressed three times within a second hides everything at once (components/StealthGuard.tsx). */
  nsfwEscape: boolean
  /** Where Échap ×3 goes: the home page, hidden, or a harmless page outside Muninn. */
  nsfwPanicPage: "home" | "neutral"
  /** The harmless page (http or https). */
  nsfwNeutralUrl: string
  /** Mode furtif: the tab always reads « Muninn », whatever page is open. */
  nsfwStealth: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  nsfwEnabled: false,
  loginBackground: null,
  activeLensId: null,
  wallCollectionId: null,
  nsfwSuggest: true,
  nsfwTimeout: 0,
  nsfwEscape: true,
  nsfwPanicPage: "home",
  nsfwNeutralUrl: "https://fr.wikipedia.org/wiki/Wikip%C3%A9dia:Accueil_principal",
  nsfwStealth: false,
}

const KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]

/**
 * Server-wide settings keep their plain key: the login wallpaper is shown
 * before anyone signs in. Every other setting is a person's own choice,
 * stored as « <userId>:<key> ».
 */
const SERVER_WIDE = new Set<keyof AppSettings>(["loginBackground"])
const storageKey = (userId: string | null, key: keyof AppSettings) => (SERVER_WIDE.has(key) || !userId ? key : `${userId}:${key}`)

/**
 * Per-request memo for the settings reads.
 *
 * A single GET /api/bookmarks used to read the settings table three times: the
 * NSFW gate asked for `nsfwEnabled`, then the lens resolution asked for
 * `activeLensId`, twice, because the lens is resolved once inside the gate and
 * once by the route. With a scope, every `getSetting` of the request shares one
 * read of all the account's keys (a handful of rows, one round-trip).
 *
 * Why not React's `cache()`: it only memoises during a Server Component render.
 * In a Route Handler, which is where every duplicated call is, React has no
 * request cache installed and `cache()` degrades to a plain call.
 *
 * The scope is any object that lives exactly as long as the request: in
 * practice the request's own `URLSearchParams`, built fresh from `request.url`
 * on each request and unreachable once the response is sent, so a WeakMap on it
 * can neither outlive the request nor be shared with another one. Inside it the
 * memo is still keyed by account, so a scope handed to two accounts' reads by
 * mistake would not mix them either.
 *
 * Without a scope the read is uncached, which is what a write path wants.
 */
const settingsByScope = new WeakMap<object, Map<string, Promise<AppSettings>>>()

export function getSettings(userId: string, scope?: object): Promise<AppSettings> {
  if (!scope) return loadSettings(userId)
  let byUser = settingsByScope.get(scope)
  if (!byUser) settingsByScope.set(scope, (byUser = new Map()))
  let pending = byUser.get(userId)
  if (!pending) byUser.set(userId, (pending = loadSettings(userId)))
  return pending
}

async function loadSettings(userId: string): Promise<AppSettings> {
  const db = await getDB()
  const keys = KEYS.map((k) => storageKey(userId, k))
  const rows = await db.getRepository(SettingEntity).find({ where: { key: In(keys) } })
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  for (const k of KEYS) {
    const row = rows.find((r) => r.key === storageKey(userId, k))
    if (row) out[k] = row.value
  }
  return out as unknown as AppSettings
}

/**
 * `userId` null only for server-wide keys read before sign-in. With a request
 * scope (see `getSettings`), the read is shared with every other setting the
 * same request asks for.
 */
export async function getSetting<K extends keyof AppSettings>(
  userId: string | null,
  key: K,
  scope?: object
): Promise<AppSettings[K]> {
  if (scope && userId) return (await getSettings(userId, scope))[key]
  const db = await getDB()
  const row = await db.getRepository(SettingEntity).findOne({ where: { key: storageKey(userId, key) } })
  return (row ? row.value : DEFAULT_SETTINGS[key]) as AppSettings[K]
}

/**
 * S3 credentials, stored under its own key rather than folded into AppSettings —
 * AppSettings is returned to the browser wholesale and this holds a secret.
 * Everything that reads it must mask `secretAccessKey` before it leaves the server.
 */
export interface StoredS3Config {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  publicBaseUrl: string
  prefix: string
  forcePathStyle: boolean
}

const S3_KEY = "s3"

export async function getStoredS3Config(): Promise<StoredS3Config | null> {
  const db = await getDB()
  const row = await db.getRepository(SettingEntity).findOne({ where: { key: S3_KEY } })
  const v = row?.value as Partial<StoredS3Config> | undefined
  if (!v || typeof v !== "object") return null

  // Partial rows are useless — the client can save a draft, but storage stays off
  // until every mandatory field is present.
  if (!v.endpoint || !v.bucket || !v.accessKeyId || !v.secretAccessKey) return null

  return {
    endpoint: v.endpoint,
    region: v.region || "us-east-1",
    bucket: v.bucket,
    accessKeyId: v.accessKeyId,
    secretAccessKey: v.secretAccessKey,
    publicBaseUrl: v.publicBaseUrl || "",
    prefix: v.prefix || "",
    forcePathStyle: v.forcePathStyle !== false,
  }
}

/** Raw read, including incomplete drafts. For the settings form only. */
export async function getRawS3Config(): Promise<Partial<StoredS3Config> | null> {
  const db = await getDB()
  const row = await db.getRepository(SettingEntity).findOne({ where: { key: S3_KEY } })
  return (row?.value as Partial<StoredS3Config>) ?? null
}

export async function setStoredS3Config(value: Partial<StoredS3Config> | null): Promise<void> {
  const db = await getDB()
  const repo = db.getRepository(SettingEntity)
  const row = (await repo.findOne({ where: { key: S3_KEY } })) ?? repo.create({ key: S3_KEY })
  row.value = value
  await repo.save(row)
}

export async function setSettings(userId: string, patch: Partial<AppSettings>): Promise<void> {
  const db = await getDB()
  const repo = db.getRepository(SettingEntity)

  for (const [key, value] of Object.entries(patch)) {
    if (!(KEYS as string[]).includes(key)) continue
    const k = storageKey(userId, key as keyof AppSettings)
    // save() rather than upsert() so the updateDate column is refreshed on both paths
    const row = (await repo.findOne({ where: { key: k } })) ?? repo.create({ key: k })
    row.value = value
    await repo.save(row)
  }
}

/** Every personal setting of an account, for its deletion. */
export async function deleteUserSettings(userId: string): Promise<void> {
  const db = await getDB()
  await db.getRepository(SettingEntity).delete({ key: Like(`${userId}:%`) })
}
