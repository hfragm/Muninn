import { NextResponse } from "next/server"
import { isAdult } from "@/lib/accounts"
import {
  closeGrant,
  currentGrant,
  grantCookie,
  GRANT_COOKIE,
  isBearer,
  isProtected,
  lockState,
  openGrant,
  protectionOf,
  touchGrant,
  verifyPin,
} from "@/lib/nsfw-lock"
import { currentUser, unauthorized } from "@/lib/session"

/**
 * This device's window on sensitive content (lib/nsfw-lock.ts).
 *
 *   GET                 → { pin, timeout, unlocked, expiresAt }
 *   POST   { pin }      → opens a window (the code checked, tries counted);
 *                         the web gets an httpOnly cookie, the phone `grant`
 *   PATCH  { touch }    → a sign of life: the inactivity timeout starts again
 *   DELETE              → « Verrouiller »: closes this device's window
 *
 * Opening a window does not switch to « Visible » (PATCH /api/settings does,
 * with the code): it is what a reveal in « Voilé » needs on an account with
 * a code.
 */
export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()
  return NextResponse.json(await lockState(user.id))
}

export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  if (!(await isAdult(user.id))) return NextResponse.json({ error: "Réservé aux personnes majeures." }, { status: 403 })
  const body = await request.json().catch(() => ({}))
  const protection = await protectionOf(user.id)
  if (!isProtected(protection)) return NextResponse.json(await lockState(user.id))
  if (protection.pin) {
    if (typeof body.pin !== "string" || !body.pin) return NextResponse.json({ error: "Entre ton code.", pinRequired: true }, { status: 400 })
    const check = await verifyPin(user.id, body.pin)
    if (!check.ok) {
      return NextResponse.json(
        { error: check.error, pinRequired: true, waitMs: check.waitMs, remaining: check.remaining },
        { status: check.waitMs ? 429 : 403, headers: check.waitMs ? { "Retry-After": String(Math.ceil(check.waitMs / 1000)) } : undefined }
      )
    }
  }
  const existing = await currentGrant(user.id)
  if (existing) return NextResponse.json(await lockState(user.id, undefined, await touchGrant(existing)))
  const { token, grant } = await openGrant(user.id)
  const state = await lockState(user.id, undefined, grant)
  const res = NextResponse.json(isBearer(request) ? { ...state, grant: token } : state)
  if (!isBearer(request)) res.cookies.set(grantCookie(request, token))
  return res
}

export async function PATCH() {
  const user = await currentUser()
  if (!user) return unauthorized()
  const grant = await currentGrant(user.id)
  // Closed already (the deadline passed): the client learns it here.
  if (!grant) return NextResponse.json(await lockState(user.id, undefined, null))
  return NextResponse.json(await lockState(user.id, undefined, await touchGrant(grant)))
}

export async function DELETE(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  await closeGrant(user.id)
  const res = NextResponse.json(await lockState(user.id, undefined, null))
  if (!isBearer(request)) res.cookies.delete(GRANT_COOKIE)
  return res
}
