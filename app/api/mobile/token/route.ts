import { checkCredentialsThrottled } from "@/lib/accounts"
import { standingFor } from "@/lib/moderation"
import { issueMobileToken } from "@/lib/mobile-token"
import { corsHeaders, preflight } from "@/lib/capture"
import { NextResponse } from "next/server"

/**
 * Sign-in for the phone app and the browser extension: credentials in,
 * bearer token out.
 *
 * Same credential check as the web login form. The token then works on every
 * /api route, because auth() accepts it (see auth.ts).
 *
 * The extension calls from its own origin (chrome-extension://…,
 * moz-extension://…), so its answers carry CORS headers for that origin, and
 * only for it (lib/capture.ts). No cookie is involved either way: what comes
 * back is the token, sent explicitly afterwards.
 */
export function OPTIONS(request: Request) {
  return preflight(request)
}

export async function POST(request: Request) {
  const cors = corsHeaders(request.headers.get("origin"))
  const json = (body: unknown, init?: { status?: number; headers?: Record<string, string> }) =>
    NextResponse.json(body, { status: init?.status, headers: { ...cors, ...init?.headers } })

  let body: { email?: unknown; password?: unknown }
  try {
    body = await request.json()
  } catch {
    return json({ error: "Invalid JSON" }, { status: 400 })
  }

  const { user, waitMs } = await checkCredentialsThrottled(body.email, body.password, request)
  if (waitMs > 0) {
    const minutes = Math.ceil(waitMs / 60_000)
    return json(
      { error: `Trop d'essais. Réessaie dans ${minutes} minute${minutes > 1 ? "s" : ""}.` },
      { status: 429, headers: { "Retry-After": String(Math.ceil(waitMs / 1000)) } }
    )
  }
  if (!user) return json({ error: "Identifiants invalides" }, { status: 401 })
  // Suspended or banned: no token, but the reasons and the way to contest
  // (/api/account/standing), as the website shows them.
  const standing = await standingFor(user)
  if (standing) return json({ error: standing.message, code: "restricted", ...standing }, { status: 403 })

  try {
    return json({ ...(await issueMobileToken(user)), username: user.username, role: user.role })
  } catch (err) {
    console.error("[mobile-token]", err)
    return json({ error: "Server misconfigured" }, { status: 500 })
  }
}
