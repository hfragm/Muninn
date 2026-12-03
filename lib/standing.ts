import { adminUser, findUser } from "./accounts"
import type { User } from "./entities/user.entity"

/**
 * An account's standing: whether it may be signed in at all, and whether a
 * given session still counts.
 *
 * A moderator can suspend an account (until a date) or ban it (for good):
 * then nobody can sign in to it, and every session and phone token already
 * issued is refused. `tokensValidAfter` is the cut-off: a session signed in
 * before it (its `authAt`, the moment of sign-in, which unlike `iat` does not
 * move when Auth.js refreshes the cookie) stays refused even once the
 * suspension is over. Signing in again is what brings the account back.
 *
 * Looked up once a minute per account (the cache lib/session.ts always had),
 * dropped at once in this server process when a moderator acts
 * (`forgetAccount`); another process (a second replica) sees it within the minute.
 */

export interface Resolved {
  id: string
  role: "admin" | "user"
  suspendedUntil: number | null
  banned: boolean
  tokensValidAfter: number | null
}

/*
  On globalThis, like the database connection (lib/db.ts): Next bundles route
  handlers and pages apart, each with its own copy of this module. A cache per
  copy let a page keep serving a suspended account for up to a minute after
  the moderator's route had forgotten it.
*/
declare global {
  var _muninnAccounts: Map<string, { user: Resolved | null; at: number }> | undefined
}
const cache = (globalThis._muninnAccounts ??= new Map())
const TTL = 60_000

/** The account behind a token's subject, cached a minute. Sub "1": tokens from before accounts existed. */
export async function resolveAccount(sub: string): Promise<Resolved | null> {
  const hit = cache.get(sub)
  if (hit && Date.now() - hit.at < TTL) return hit.user
  const row = sub === "1" ? await adminUser() : await findUser(sub)
  const user: Resolved | null = row
    ? {
        id: row.id,
        role: row.role,
        suspendedUntil: row.suspendedUntil?.getTime() ?? null,
        banned: !!row.bannedAt,
        tokensValidAfter: row.tokensValidAfter?.getTime() ?? null,
      }
    : null
  cache.set(sub, { user, at: Date.now() })
  return user
}

/** Drop cached lookups of this account: deleted, suspended, banned or reinstated. */
export function forgetAccount(id: string) {
  for (const [sub, v] of cache) if (sub === id || v.user?.id === id) cache.delete(sub)
}

/** Suspended (until a date still to come) or banned. */
export function isRestricted(u: Pick<User, "suspendedUntil" | "bannedAt"> | null | undefined, now = Date.now()): boolean {
  if (!u) return false
  return !!u.bannedAt || (!!u.suspendedUntil && u.suspendedUntil.getTime() > now)
}

function restrictedResolved(r: Resolved, now = Date.now()): boolean {
  return r.banned || (r.suspendedUntil !== null && r.suspendedUntil > now)
}

/**
 * The account, if a session or token of `sub` signed in at `authAt` (ms
 * since the epoch; unknown for cookies issued before this check existed)
 * may still be used. Null: no such account, suspended, banned, or signed in
 * before the cut-off.
 */
export async function admits(sub: string, authAt: number | null | undefined): Promise<Resolved | null> {
  const r = await resolveAccount(sub)
  if (!r || restrictedResolved(r)) return null
  if (r.tokensValidAfter !== null && (authAt ?? 0) < r.tokensValidAfter) return null
  return r
}

/** Why an account may not sign in, for the sign-in screens: null when it may. */
export interface Restriction {
  kind: "suspended" | "banned"
  /** End of a suspension; null for a ban. */
  until: Date | null
  /** The decision, whose reasons are shown and which can be contested. */
  actionId: string | null
}

export function restrictionOf(u: Pick<User, "suspendedUntil" | "bannedAt" | "standingActionId">, now = Date.now()): Restriction | null {
  if (u.bannedAt) return { kind: "banned", until: null, actionId: u.standingActionId ?? null }
  if (u.suspendedUntil && u.suspendedUntil.getTime() > now) return { kind: "suspended", until: u.suspendedUntil, actionId: u.standingActionId ?? null }
  return null
}
