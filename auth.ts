import NextAuth, { CredentialsSignin, type Session } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { headers } from "next/headers"
import { readBearer } from "@/lib/mobile-token"
import { checkCredentialsThrottled } from "@/lib/accounts"
import { admits, restrictionOf } from "@/lib/standing"

declare module "next-auth" {
  interface Session {
    /** When this session was signed in (ms), checked against the account's token cut-off (lib/standing.ts). */
    authAt?: number | null
  }
}

/**
 * The right password for a suspended or banned account. The code reaches
 * the sign-in page (`?code=`), which then asks /api/account/standing for the
 * reasons, with the same credentials. It says no more than that.
 */
class RestrictedSignin extends CredentialsSignin {
  code = "restricted"
}

const nextAuth = NextAuth({
  trustHost: true,
  /*
    Auth.js v5 reads AUTH_SECRET; v4 read NEXTAUTH_SECRET. Our own docs and
    .env.example say NEXTAUTH_SECRET, and proxy.ts passes it to getToken()
    explicitly — so a deployment following the documentation would set only that
    name and fail at runtime with "MissingSecret", after building cleanly.

    Accept either, so the two halves of the app can never disagree about which
    secret is in force.
  */
  secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        // Shared with /api/mobile/token so the web and the phone check the
        // same thing, behind the same failure counter. The token's subject is the account id.
        const { user } = await checkCredentialsThrottled(credentials?.email, credentials?.password, request)
        if (user && restrictionOf(user)) throw new RestrictedSignin()
        return user ? { id: user.id, email: user.email, name: user.username } : null
      },
    }),
  ],
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
  callbacks: {
    /*
      Runs at sign-in (with `user`) and every time the cookie is read. At
      sign-in it stamps `authAt`; afterwards a session the account no longer
      admits (suspended, banned, signed in before a moderator's cut-off,
      deleted) returns null, which makes Auth.js clear the cookie where it can.
    */
    async jwt({ token, user }) {
      if (user) {
        token.authAt = Date.now()
        return token
      }
      if (token.sub && !(await admits(token.sub, typeof token.authAt === "number" ? token.authAt : null))) return null
      return token
    },
    session({ session, token }) {
      if (session.user && token.sub) session.user.id = token.sub
      session.authAt = typeof token.authAt === "number" ? token.authAt : null
      return session
    },
  },
})

export const { handlers, signIn, signOut } = nextAuth

/**
 * The session for this request: the web's cookie, or the phone app's bearer
 * token (see lib/mobile-token.ts).
 *
 * Every route already calls `auth()`, so accepting the token here is what lets
 * the app reach the exact same routes — and the same database — as the site,
 * without touching any of them.
 */
export async function auth(): Promise<Session | null> {
  const session = await nextAuth.auth()
  if (session) return session

  const token = await readBearer((await headers()).get("authorization"))
  if (!token) return null
  return {
    user: { id: token.sub ?? "", email: token.email ?? null, name: token.name ?? null },
    // Tokens made before the claim existed: their issue date is their sign-in.
    authAt: typeof token.authAt === "number" ? token.authAt : typeof token.iat === "number" ? token.iat * 1000 : null,
    expires: new Date(((token.exp as number | undefined) ?? 0) * 1000).toISOString(),
  }
}
