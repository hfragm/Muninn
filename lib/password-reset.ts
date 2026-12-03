import { randomInt } from "node:crypto"
import { In } from "typeorm"
import { getDB } from "./db"
import { AccountEventEntity } from "./entities/account-event.entity"
import { UserEntity } from "./entities/user.entity"
import { forgetLoginFailures, loginKeys } from "./login-throttle"
import { notify } from "./notifications"
import { hashPassword } from "./password"
import { logAccountEvent, type Outcome } from "./password-change"
import type { SessionUser } from "./session"
import { forgetAccount } from "./standing"

/**
 * An administrator's way out for a forgotten password, since Muninn sends no
 * e-mail: the server draws a temporary password, shown once to the
 * administrator, who passes it on. Every session and token of the account is
 * signed out, and at its next sign-in the account must choose its own
 * password before anything else (`mustChangePassword`; the site and the app
 * show only that form until it is done).
 *
 * Journaled (account_events, and the server log), and the account is told in
 * its notifications. Not for the administrator's own account: that one
 * changes its password in the settings, or by the SQL procedure in
 * docs/self-hosting.md when it is the one locked out.
 */

/** No 0/O, 1/l/I: read aloud or copied by hand without a mistake. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"

/** Four groups of four, « abcd-efgh-… »: 19 characters, about 79 bits. */
export function temporaryPassword(): string {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")
  return [group(), group(), group(), group()].join("-")
}

const UUID = /^[0-9a-f-]{36}$/i

export async function resetPassword(admin: SessionUser, userId: unknown): Promise<Outcome> {
  if (admin.role !== "admin") return { status: 403, body: { error: "Forbidden" } }
  if (typeof userId !== "string" || !UUID.test(userId)) return { status: 400, body: { error: "Compte invalide." } }
  if (userId === admin.id) {
    return { status: 400, body: { error: "Pour ton propre compte, change ton mot de passe dans Réglages → Mot de passe." } }
  }
  const db = await getDB()
  const repo = db.getRepository(UserEntity)
  const user = await repo.findOne({ where: { id: userId } })
  if (!user) return { status: 404, body: { error: "Compte introuvable." } }

  const password = temporaryPassword()
  await repo.update({ id: user.id }, { passwordHash: await hashPassword(password), mustChangePassword: true, tokensValidAfter: new Date() })
  forgetAccount(user.id)
  // Whatever wrong guesses locked the account are over: its owner signs in now.
  forgetLoginFailures(loginKeys(undefined, user.email)[1])
  await logAccountEvent(user, "password_reset", admin.id)
  console.info(`[accounts] temporary password set for @${user.username} by administrator ${admin.id}`)
  await notify(user.id, "password_reset")
  return { status: 200, body: { username: user.username, temporaryPassword: password } }
}

/** Accounts matching a handle or an address, for the administrator's search. */
export async function findAccounts(query: string) {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []
  const db = await getDB()
  const rows = await db
    .getRepository(UserEntity)
    .createQueryBuilder("u")
    .select(["u.id", "u.username", "u.email", "u.role", "u.displayName", "u.createdAt", "u.mustChangePassword", "u.bannedAt", "u.suspendedUntil"])
    .where("u.username ILIKE :q OR u.email ILIKE :q", { q: `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` })
    .orderBy("u.username", "ASC")
    .take(20)
    .getMany()
  return rows.map((u) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    displayName: u.displayName ?? null,
    createdAt: u.createdAt,
    mustChangePassword: u.mustChangePassword,
    restricted: !!u.bannedAt || (!!u.suspendedUntil && u.suspendedUntil.getTime() > Date.now()),
  }))
}

/** The journal, newest first: resets by an administrator and changes by the account itself. */
export async function accountJournal(limit = 50) {
  const db = await getDB()
  const rows = await db.getRepository(AccountEventEntity).find({ order: { createdAt: "DESC" }, take: Math.min(limit, 200) })
  const actorIds = [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x))]
  const actors = new Map(
    (actorIds.length ? await db.getRepository(UserEntity).find({ where: { id: In(actorIds) }, select: { id: true, username: true } }) : []).map((u) => [u.id, u.username])
  )
  return rows.map((r) => ({
    id: r.id,
    at: r.createdAt,
    kind: r.kind,
    username: r.username,
    actor: r.actorId ? actors.get(r.actorId) ?? null : null,
    byOwner: !!r.actorId && r.actorId === r.userId,
  }))
}
