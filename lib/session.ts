import { auth } from "@/auth"
import { NextResponse } from "next/server"
import { readBearer } from "./mobile-token"
import { admits, forgetAccount } from "./standing"

/**
 * The account behind this request, or null.
 *
 * Every API route starts here, and every query it runs is then filtered on
 * `user.id`: that filter is what keeps one person's plumes away from another.
 *
 * Tokens and cookies issued before accounts existed carry sub "1"; they map to
 * the administrator so nobody is signed out by the upgrade. A deleted account
 * loses access at once, since the account is looked up (cached a minute); so
 * does a suspended or banned one, and a session signed in before a moderator
 * cut its tokens off (lib/standing.ts).
 */
export interface SessionUser {
  id: string
  role: "admin" | "user"
}

/** Drop cached lookups, after an account is deleted, suspended or reinstated. */
export function forgetUser(id: string) {
  forgetAccount(id)
}

export async function currentUser(): Promise<SessionUser | null> {
  const session = await auth()
  const sub = session?.user?.id
  if (!sub) return null
  const user = await admits(sub, session.authAt)
  return user ? { id: user.id, role: user.role } : null
}

/**
 * The account behind an `Authorization: Bearer …` header only, ignoring any
 * cookie. For requests from the browser extension (app/api/capture): a call
 * made across origins must be authenticated by the token the extension holds,
 * never by a session cookie the browser happened to attach.
 */
export async function bearerUser(header: string | null | undefined): Promise<SessionUser | null> {
  const token = await readBearer(header)
  if (!token?.sub) return null
  const user = await admits(token.sub, tokenAuthAt(token))
  return user ? { id: user.id, role: user.role } : null
}

/** When a phone token was signed in: its own claim, or its issue date for tokens made before the claim existed. */
export function tokenAuthAt(token: { authAt?: unknown; iat?: unknown }): number | null {
  if (typeof token.authAt === "number") return token.authAt
  return typeof token.iat === "number" ? token.iat * 1000 : null
}

export const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 })
export const forbidden = () => NextResponse.json({ error: "Forbidden" }, { status: 403 })
