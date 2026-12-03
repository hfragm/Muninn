import { changeOwnPassword } from "@/lib/password-change"
import { currentUser, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/**
 * Change the signed-in account's password:
 *
 *   POST { currentPassword, newPassword }
 *
 * Every other session and phone token is signed out (lib/password-change.ts).
 * A request from the app (bearer token) gets a new token back, to replace
 * the one this change just revoked; the website signs in again itself.
 */
export async function POST(request: Request) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 })
  const withToken = !!request.headers.get("authorization")?.startsWith("Bearer ")
  const { status, body: answer, headers } = await changeOwnPassword(me.id, body, request, { withToken })
  return NextResponse.json(answer, { status, headers })
}
