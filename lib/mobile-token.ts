import { decode, encode, type JWT } from "next-auth/jwt"

/**
 * Bearer tokens for the phone app.
 *
 * The web app authenticates with the Auth.js session cookie. A native app has
 * no cookie jar worth relying on, so it signs in once against
 * /api/mobile/token and then sends `Authorization: Bearer <token>` on every
 * call. Same secret, same routes, same database: the token is just a
 * different envelope for the same session. Its subject is the account id.
 *
 * The salt is distinct from the cookie's, so a mobile token can't be replayed
 * as a session cookie or the other way round.
 *
 * Revocation: deleting the account stops its tokens (lib/session.ts looks
 * the account up), and so does a moderator suspending or banning it: every
 * token signed in before then stays refused (lib/standing.ts). Rotating
 * AUTH_SECRET / NEXTAUTH_SECRET signs everyone out.
 */

const SALT = "muninn-mobile-token"

/** Long-lived on purpose: the phone keeps it in the OS keystore, behind Face ID. */
export const MOBILE_TOKEN_MAX_AGE = 180 * 24 * 60 * 60

/** Same resolution as auth.ts, so the two can never disagree about the secret. */
export function authSecret(): string | undefined {
  return process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET
}

export async function issueMobileToken(user: { id: string; email: string; username: string }): Promise<{ token: string; expiresAt: string }> {
  const secret = authSecret()
  if (!secret) throw new Error("AUTH_SECRET / NEXTAUTH_SECRET is not set")
  const token = await encode({
    // authAt: the moment of sign-in, checked against a moderator's cut-off (lib/standing.ts).
    token: { sub: user.id, email: user.email, name: user.username, authAt: Date.now() },
    secret,
    salt: SALT,
    maxAge: MOBILE_TOKEN_MAX_AGE,
  })
  return { token, expiresAt: new Date(Date.now() + MOBILE_TOKEN_MAX_AGE * 1000).toISOString() }
}

/** The decoded token from an `Authorization: Bearer …` header, or null. */
export async function readBearer(header: string | null | undefined): Promise<JWT | null> {
  if (!header?.startsWith("Bearer ")) return null
  const secret = authSecret()
  if (!secret) return null
  try {
    // decode() verifies the signature and rejects an expired token.
    return await decode({ token: header.slice(7).trim(), secret, salt: SALT })
  } catch {
    return null
  }
}
