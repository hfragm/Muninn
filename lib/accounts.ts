import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { getDB } from "./db"
import { UserEntity, type User } from "./entities/user.entity"
import { forgetLoginFailures, lockoutRemaining, loginKeys, recordLoginFailure } from "./login-throttle"
import { hashPassword, verifyPassword } from "./password"

/**
 * Accounts: who may sign in, and how the server is run.
 *
 * MUNINN_MODE=single (the default): one account, the one configured by
 * MUNINN_EMAIL / MUNINN_PASSWORD. Nobody can sign up. This is the
 * self-hosted install as it always was.
 *
 * MUNINN_MODE=multi: anyone can create an account (/api/register). The
 * configured account is still there, as administrator.
 */
export type ServerMode = "single" | "multi"

export function serverMode(): ServerMode {
  return process.env.MUNINN_MODE?.trim().toLowerCase() === "multi" ? "multi" : "single"
}

export const OWNED_TABLES = ["bookmarks", "collections", "tags", "lists", "lenses", "wall_programs"] as const

const USERNAME = /^[a-z0-9_.]{3,24}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const normalizeEmail = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "")
export const normalizeUsername = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "")

/** French messages, shown as is by the web and the app. Null when valid. */
export function validateSignup(input: { email: string; username: string; password: unknown }): string | null {
  if (!EMAIL.test(input.email) || input.email.length > 254) return "Adresse e-mail invalide."
  if (!USERNAME.test(input.username))
    return "Nom d'utilisateur : 3 à 24 caractères, lettres minuscules, chiffres, point ou tiret bas."
  return validatePassword(input.password)
}

/** The rule for every new password, at sign-up and when changing it. Null when valid. */
export function validatePassword(password: unknown): string | null {
  if (typeof password !== "string" || password.length < 10) return "Mot de passe : 10 caractères minimum."
  if (password.length > 200) return "Mot de passe trop long."
  return null
}

/**
 * The account matching these credentials, or null.
 *
 * Shared by the web sign-in and the phone token endpoint. When the database
 * has no account yet (the migration ran without MUNINN_EMAIL set), the
 * configured credentials create the administrator on first sign-in and it
 * receives every row that has no owner.
 */
/** A hash of nothing in particular, verified against when no account matches. */
let DUMMY_HASH = ""
void hashPassword(randomBytes(16).toString("hex")).then((h) => (DUMMY_HASH = h))

/** Constant-time string comparison (hashing first makes the lengths equal). */
function sameSecret(a: string, b: string): boolean {
  const h = (v: string) => createHash("sha256").update(v).digest()
  return timingSafeEqual(h(a), h(b))
}

/**
 * checkCredentials behind the failure counter (lib/login-throttle.ts): every
 * wrong password lengthens the wait for that client and that account, and a
 * locked one is refused without even checking the password.
 */
export async function checkCredentialsThrottled(
  email: unknown,
  password: unknown,
  request: Request | undefined
): Promise<{ user: User | null; waitMs: number }> {
  const keys = loginKeys(request, normalizeEmail(email) ?? email)
  const wait = lockoutRemaining(keys)
  if (wait > 0) return { user: null, waitMs: wait }
  const user = await checkCredentials(email, password)
  if (user) keys.forEach(forgetLoginFailures)
  else keys.forEach((k) => recordLoginFailure(k))
  return { user, waitMs: 0 }
}

export async function checkCredentials(email: unknown, password: unknown): Promise<User | null> {
  const mail = normalizeEmail(email)
  if (!mail || typeof password !== "string" || !password) return null
  const db = await getDB()
  const repo = db.getRepository(UserEntity)

  const user = await repo.findOne({ where: { email: mail } })
  if (user) return (await verifyPassword(password, user.passwordHash)) ? user : null
  // Same scrypt cost when the address is unknown, so timing does not tell which emails have an account.
  await verifyPassword(password, DUMMY_HASH).catch(() => false)

  const confEmail = normalizeEmail(process.env.MUNINN_EMAIL)
  const confPassword = process.env.MUNINN_PASSWORD
  if (!confEmail || !confPassword) {
    if ((await repo.count()) === 0)
      console.error("[auth] No account exists and MUNINN_EMAIL / MUNINN_PASSWORD are not set: nobody can sign in.")
    return null
  }
  if (mail !== confEmail || !sameSecret(password, confPassword)) return null
  if (await repo.findOne({ where: { role: "admin" } })) return null
  return bootstrapAdmin(confEmail, confPassword)
}

async function bootstrapAdmin(email: string, password: string): Promise<User> {
  const db = await getDB()
  return db.transaction(async (m) => {
    const repo = m.getRepository(UserEntity)
    const username = (email.split("@")[0].replace(/[^a-z0-9_.]/g, "") || "admin").slice(0, 24)
    const admin = await repo.save(repo.create({ email, username, passwordHash: await hashPassword(password), role: "admin" }))
    for (const t of OWNED_TABLES) await m.query(`UPDATE "${t}" SET "userId" = $1 WHERE "userId" IS NULL`, [admin.id])
    return admin
  })
}

/** The administrator, for tokens issued before accounts existed (sub "1"). */
export async function adminUser(): Promise<User | null> {
  const db = await getDB()
  return db.getRepository(UserEntity).findOne({ where: { role: "admin" }, order: { createdAt: "ASC" } })
}

export async function findUser(id: string): Promise<User | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const db = await getDB()
  return db.getRepository(UserEntity).findOne({ where: { id } })
}

/**
 * Whether the account has confirmed being an adult. Until it has, the server
 * shows no sensitive content at all, whatever the app or a lens asks for:
 * the 18+ notice is a gate, not a suggestion. Cached a minute, dropped when
 * the account answers the notice.
 */
const adults = new Map<string, { ok: boolean; at: number }>()

export async function isAdult(userId: string): Promise<boolean> {
  const hit = adults.get(userId)
  if (hit && Date.now() - hit.at < 60_000) return hit.ok
  const db = await getDB()
  const row = await db.getRepository(UserEntity).findOne({ where: { id: userId }, select: { id: true, ageConfirmedAt: true } })
  const ok = !!row?.ageConfirmedAt
  adults.set(userId, { ok, at: Date.now() })
  return ok
}

export function forgetAdult(userId: string) {
  adults.delete(userId)
}
