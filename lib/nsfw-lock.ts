import { createHash, randomBytes } from "node:crypto"
import { getDB } from "./db"
import { NsfwGrantEntity, type NsfwGrant } from "./entities/nsfw-grant.entity"
import { UserEntity } from "./entities/user.entity"
import { hashPassword, verifyPassword } from "./password"
import { getSetting } from "./settings"

/**
 * The lock on « Visible »: an optional code (PIN) and an optional inactivity
 * timeout, enforced by the server.
 *
 * Without either, nothing changes: « Visible » is the account's stored
 * setting, as before. With one of them, the account is *protected*, and the
 * server shows sensitive content in clear only to a request that carries an
 * open window (a « grant »):
 *
 *   - Opening one: entering the code (POST /api/nsfw/lock, or the PATCH that
 *     switches to « Visible »), or simply switching to « Visible » when the
 *     account has a timeout and no code. The device receives a random token:
 *     an httpOnly cookie on the web (`muninn_nsfw`, never readable by the
 *     page's scripts), the `X-Muninn-Nsfw` header on the phone, which keeps
 *     it in memory only. The database keeps its SHA-256, the sign-in it
 *     belongs to (`authAt` of the session or phone token: signing out and in
 *     again does not inherit it, another account's session cannot use it),
 *     and `lastActiveAt`.
 *   - Keeping it: a window lasts `nsfwTimeout` minutes after the last sign of
 *     life (« jamais »: until the browser session or the app closes). Signs
 *     of life are explicit (PATCH /api/nsfw/lock {touch}), sent by a client
 *     only while someone is using it: a tab left open does not keep itself
 *     alive by polling, and its next request after the deadline gets « hide ».
 *   - Closing it: the deadline, « Verrouiller », « Masqué » or a panic (they
 *     close every window of the account), a new code, sign-out.
 *
 * `resolveNsfwView` asks `showAllowed` wherever it would answer « show »
 * (the stored setting, a lens forcing it, a wall programme), and the single
 * plume `reveal=1` asks `revealAllowed`: with a code, revealing one veiled
 * plume needs the window too. « Voilé » and « Masqué » never need it: they
 * carry nothing legible.
 *
 * The code itself: 4 to 6 digits, hashed with scrypt as the password is,
 * never stored or logged in clear. Five wrong codes in a row, then each
 * further one, hold the next try back (one minute, doubling, up to a day),
 * counted on the account so that changing device or restarting the server
 * does not reset it. The account's password sets, changes or removes it, and
 * that is also how a forgotten code is reset.
 */

export const GRANT_COOKIE = "muninn_nsfw"
export const GRANT_HEADER = "x-muninn-nsfw"
export const PIN = /^\d{4,6}$/
/** The inactivity timeouts offered, in minutes; 0 is « jamais ». */
export const TIMEOUTS = [0, 5, 15, 30, 60] as const
const FREE_TRIES = 5
const MAX_WAIT_MS = 24 * 3600_000

export interface Protection {
  pin: boolean
  /** Minutes of inactivity before the window closes; 0: no timeout. */
  timeout: number
}

const hash = (token: string) => createHash("sha256").update(token).digest("hex")

const protectionByScope = new WeakMap<object, Map<string, Promise<Protection>>>()
const grantByScope = new WeakMap<object, Map<string, Promise<NsfwGrant | null>>>()

/** Whether the account has a code, and its timeout. Memoised on the request scope. */
export function protectionOf(userId: string, scope?: object): Promise<Protection> {
  if (!scope) return loadProtection(userId)
  let byUser = protectionByScope.get(scope)
  if (!byUser) protectionByScope.set(scope, (byUser = new Map()))
  let pending = byUser.get(userId)
  if (!pending) byUser.set(userId, (pending = loadProtection(userId, scope)))
  return pending
}

async function loadProtection(userId: string, scope?: object): Promise<Protection> {
  const db = await getDB()
  const [row, timeout] = await Promise.all([
    db.getRepository(UserEntity).createQueryBuilder("u").select("u.nsfwPinHash", "pin").where("u.id = :id", { id: userId }).getRawOne<{ pin: string | null }>(),
    getSetting(userId, "nsfwTimeout", scope),
  ])
  return { pin: !!row?.pin, timeout: TIMEOUTS.includes(timeout as never) ? timeout : 0 }
}

export const isProtected = (p: Protection) => p.pin || p.timeout > 0

/** The token this request carries: the phone's header, else the web's cookie. */
async function requestToken(): Promise<string | null> {
  try {
    const { cookies, headers } = await import("next/headers")
    const fromHeader = (await headers()).get(GRANT_HEADER)
    if (fromHeader) return fromHeader
    return (await cookies()).get(GRANT_COOKIE)?.value ?? null
  } catch {
    // Outside a request (a script, a background job): no window.
    return null
  }
}

/** The sign-in this request belongs to (ms), or null. */
async function requestAuthAt(): Promise<number | null> {
  try {
    const { auth } = await import("@/auth")
    const session = await auth()
    return typeof session?.authAt === "number" ? session.authAt : null
  } catch {
    return null
  }
}

/** When this window closes, or null for « jamais ». */
export function grantDeadline(grant: NsfwGrant, protection: Protection): Date | null {
  if (!protection.timeout) return null
  return new Date(new Date(grant.lastActiveAt).getTime() + protection.timeout * 60_000)
}

/** The open window this request carries for `userId`, or null. Memoised on the request scope. */
export function currentGrant(userId: string, scope?: object): Promise<NsfwGrant | null> {
  if (!scope) return loadGrant(userId)
  let byUser = grantByScope.get(scope)
  if (!byUser) grantByScope.set(scope, (byUser = new Map()))
  let pending = byUser.get(userId)
  if (!pending) byUser.set(userId, (pending = loadGrant(userId, scope)))
  return pending
}

async function loadGrant(userId: string, scope?: object): Promise<NsfwGrant | null> {
  const token = await requestToken()
  if (!token || token.length > 200) return null
  const db = await getDB()
  const repo = db.getRepository(NsfwGrantEntity)
  const grant = await repo.findOne({ where: { tokenHash: hash(token), userId } })
  if (!grant) return null
  // Another sign-in's window (signed out and back in, or a copied cookie) is not this one.
  const authAt = await requestAuthAt()
  if (grant.authAt != null && authAt != null && Number(grant.authAt) !== authAt) return null
  const deadline = grantDeadline(grant, await protectionOf(userId, scope))
  if (deadline && deadline.getTime() <= Date.now()) {
    await repo.delete({ id: grant.id })
    return null
  }
  return grant
}

/** Whether this request may see sensitive content in clear (where the view would be « show »). */
export async function showAllowed(userId: string, scope?: object): Promise<boolean> {
  const protection = await protectionOf(userId, scope)
  if (!isProtected(protection)) return true
  return !!(await currentGrant(userId, scope))
}

/** Whether this request may reveal one veiled plume (`reveal=1`): with a code, only inside a window. */
export async function revealAllowed(userId: string, scope?: object): Promise<boolean> {
  const protection = await protectionOf(userId, scope)
  if (!protection.pin) return true
  return !!(await currentGrant(userId, scope))
}

/**
 * Whether this request may loosen the gate (unmark a tag, a collection, a
 * plume or a site, lengthen the timeout): with a code, only inside a window.
 * Otherwise anyone holding a session could unmark their way around the code.
 */
export const mayLoosen = revealAllowed

/** Opens a window for the request's sign-in. Returns the token, for the cookie or the phone. */
export async function openGrant(userId: string): Promise<{ token: string; grant: NsfwGrant }> {
  const db = await getDB()
  const repo = db.getRepository(NsfwGrantEntity)
  // Windows nobody has touched for a month: their devices are gone.
  await repo.createQueryBuilder().delete().where(`"userId" = :userId AND "lastActiveAt" < now() - interval '30 days'`, { userId }).execute()
  const token = randomBytes(32).toString("base64url")
  const authAt = await requestAuthAt()
  const grant = await repo.save(repo.create({ userId, tokenHash: hash(token), authAt: authAt != null ? String(authAt) : null, lastActiveAt: new Date() }))
  return { token, grant }
}

/** A sign of life: the inactivity timeout starts again. */
export async function touchGrant(grant: NsfwGrant): Promise<NsfwGrant> {
  const db = await getDB()
  const now = new Date()
  await db.getRepository(NsfwGrantEntity).update({ id: grant.id }, { lastActiveAt: now })
  return { ...grant, lastActiveAt: now }
}

/** Closes the window this request carries. */
export async function closeGrant(userId: string): Promise<void> {
  const token = await requestToken()
  if (!token) return
  const db = await getDB()
  await db.getRepository(NsfwGrantEntity).delete({ userId, tokenHash: hash(token) })
}

/** Closes every window of the account: « Masqué », a panic, a new code. */
export async function closeAllGrants(userId: string): Promise<void> {
  const db = await getDB()
  await db.getRepository(NsfwGrantEntity).delete({ userId })
}

export type PinCheck = { ok: true } | { ok: false; error: string; waitMs: number; remaining: number | null }

const waitText = (ms: number) => {
  const minutes = Math.ceil(ms / 60_000)
  return minutes >= 60 ? `${Math.ceil(minutes / 60)} h` : `${minutes} min`
}

/**
 * Checks a code against the account's, behind the failure counter. A wrong
 * code past the free tries holds the next one back; a right one resets it.
 */
export async function verifyPin(userId: string, pin: unknown): Promise<PinCheck> {
  const db = await getDB()
  const repo = db.getRepository(UserEntity)
  const row = await repo
    .createQueryBuilder("u")
    .select(["u.id", "u.nsfwPinFailures", "u.nsfwPinLockedUntil"])
    .addSelect("u.nsfwPinHash")
    .where("u.id = :id", { id: userId })
    .getOne()
  if (!row?.nsfwPinHash) return { ok: false, error: "Aucun code n'est défini.", waitMs: 0, remaining: null }
  const lockedFor = row.nsfwPinLockedUntil ? new Date(row.nsfwPinLockedUntil).getTime() - Date.now() : 0
  if (lockedFor > 0) return { ok: false, error: `Trop d'essais. Réessaie dans ${waitText(lockedFor)}.`, waitMs: lockedFor, remaining: 0 }

  const good = typeof pin === "string" && PIN.test(pin) && (await verifyPassword(pin, row.nsfwPinHash))
  if (good) {
    if (row.nsfwPinFailures || row.nsfwPinLockedUntil) await repo.update({ id: userId }, { nsfwPinFailures: 0, nsfwPinLockedUntil: null })
    return { ok: true }
  }
  // Counted in SQL: two wrong codes sent at once both count.
  const [counted] = await db.query(`UPDATE users SET "nsfwPinFailures" = "nsfwPinFailures" + 1 WHERE id = $1 RETURNING "nsfwPinFailures" AS n`, [userId])
  const failures = Number((Array.isArray(counted) ? counted[0] : counted)?.n ?? row.nsfwPinFailures + 1)
  if (failures >= FREE_TRIES) {
    const waitMs = Math.min(MAX_WAIT_MS, 60_000 * 2 ** (failures - FREE_TRIES))
    await repo.update({ id: userId }, { nsfwPinLockedUntil: new Date(Date.now() + waitMs) })
    return { ok: false, error: `Code incorrect. Réessaie dans ${waitText(waitMs)}.`, waitMs, remaining: 0 }
  }
  const remaining = FREE_TRIES - failures
  return { ok: false, error: `Code incorrect. Encore ${remaining} essai${remaining > 1 ? "s" : ""}.`, waitMs: 0, remaining }
}

/** Sets (or replaces) the code. The caller has checked the account's password. */
export async function setPin(userId: string, pin: string): Promise<void> {
  const db = await getDB()
  await db.getRepository(UserEntity).update({ id: userId }, { nsfwPinHash: await hashPassword(pin), nsfwPinFailures: 0, nsfwPinLockedUntil: null })
  // A new code closes the windows the old one opened.
  await closeAllGrants(userId)
}

export async function clearPin(userId: string): Promise<void> {
  const db = await getDB()
  await db.getRepository(UserEntity).update({ id: userId }, { nsfwPinHash: null, nsfwPinFailures: 0, nsfwPinLockedUntil: null })
  await closeAllGrants(userId)
}

/** Whether `password` is the account's, for the code's changes. */
export async function checkAccountPassword(userId: string, password: unknown): Promise<boolean> {
  if (typeof password !== "string" || !password) return false
  const db = await getDB()
  const row = await db.getRepository(UserEntity).findOne({ where: { id: userId }, select: { id: true, passwordHash: true } })
  return !!row && (await verifyPassword(password, row.passwordHash))
}

/** The lock's state, as the clients read it (in /api/settings and /api/nsfw/lock). */
export interface LockState {
  pin: boolean
  timeout: number
  /** This device has an open window. */
  unlocked: boolean
  /** When it closes without a sign of life; null: no timeout, or no window. */
  expiresAt: string | null
}

export async function lockState(userId: string, scope?: object, grant?: NsfwGrant | null): Promise<LockState> {
  const protection = await protectionOf(userId, scope)
  const open = grant === undefined ? await currentGrant(userId, scope) : grant
  const deadline = open ? grantDeadline(open, protection) : null
  return { pin: protection.pin, timeout: protection.timeout, unlocked: !!open, expiresAt: deadline ? deadline.toISOString() : null }
}

/** The cookie that carries a web window: httpOnly, for this browser session only. */
export function grantCookie(request: Request, token: string) {
  const secure = new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https"
  return { name: GRANT_COOKIE, value: token, httpOnly: true, sameSite: "lax" as const, secure, path: "/" }
}

/** Whether the caller is the phone app (it sent a bearer token): it gets the token in the answer. */
export const isBearer = (request: Request) => /^Bearer /i.test(request.headers.get("authorization") ?? "")
