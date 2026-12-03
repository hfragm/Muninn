import { resetPassword } from "@/lib/password-reset"
import { currentUser, forbidden, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/**
 * Administrators only: give an account a temporary password,
 * `POST { userId }`. Answers `{ username, temporaryPassword }`, shown once;
 * the account is signed out everywhere and must choose a new password at
 * its next sign-in (lib/password-reset.ts).
 */
export async function POST(request: Request) {
  const me = await currentUser()
  if (!me) return unauthorized()
  if (me.role !== "admin") return forbidden()
  const body = await request.json().catch(() => null)
  const { status, body: answer } = await resetPassword(me, body?.userId)
  // A password in the answer: never stored by a cache on the way.
  return NextResponse.json(answer, { status, headers: { "Cache-Control": "no-store" } })
}
