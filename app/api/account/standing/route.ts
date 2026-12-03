import { checkCredentialsThrottled } from "@/lib/accounts"
import { appeal, standingFor } from "@/lib/moderation"
import { NextResponse } from "next/server"

/**
 * For an account that may not sign in (suspended or banned): why, until
 * when, and a way to contest. `{ email, password, appeal? }`.
 *
 * A suspended account has no session, so it proves who it is with its
 * credentials, behind the same failure counter as the sign-in (wrong
 * password: 401, like the sign-in, telling nothing). With `appeal`, the
 * message contests the decision (once), and the case goes back to the
 * moderators.
 *
 * Open without a session (proxy.ts), like the sign-in.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 })
  const { user, waitMs } = await checkCredentialsThrottled(body.email, body.password, request)
  if (waitMs > 0) {
    const minutes = Math.ceil(waitMs / 60_000)
    return NextResponse.json({ error: `Trop d'essais. Réessaie dans ${minutes} minute${minutes > 1 ? "s" : ""}.` }, { status: 429 })
  }
  if (!user) return NextResponse.json({ error: "E-mail ou mot de passe incorrect." }, { status: 401 })
  const standing = await standingFor(user)
  if (!standing) return NextResponse.json({ restricted: false })
  if (body.appeal !== undefined) {
    if (!standing.decisionId) return NextResponse.json({ error: "Aucune décision à contester." }, { status: 404 })
    const { status, body: answer } = await appeal(user.id, standing.decisionId, body.appeal)
    return NextResponse.json(answer, { status })
  }
  return NextResponse.json({ restricted: true, ...standing })
}
