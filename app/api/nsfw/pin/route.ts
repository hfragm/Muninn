import { NextResponse } from "next/server"
import { loginKeys, lockoutRemaining, recordLoginFailure, forgetLoginFailures } from "@/lib/login-throttle"
import { checkAccountPassword, clearPin, GRANT_COOKIE, isBearer, lockState, PIN, setPin } from "@/lib/nsfw-lock"
import { currentUser, unauthorized } from "@/lib/session"

/**
 * The account's code (lib/nsfw-lock.ts), set, changed or removed with the
 * account's password. That is also how a forgotten code is reset: the
 * password wins over the code, never the other way round.
 *
 *   PUT    { password, pin }  → sets it (4 to 6 digits); every window closes
 *   DELETE { password }       → removes it; every window closes
 *
 * Wrong passwords go through the sign-in's failure counter
 * (lib/login-throttle.ts), keyed on this account: the code's page is not a
 * way to guess the password faster than the sign-in page.
 */
async function guarded(request: Request, userId: string, password: unknown): Promise<NextResponse | null> {
  const keys = loginKeys(request, `nsfw-pin:${userId}`)
  const wait = lockoutRemaining(keys)
  if (wait > 0) {
    const minutes = Math.ceil(wait / 60_000)
    return NextResponse.json({ error: `Trop d'essais. Réessaie dans ${minutes} min.` }, { status: 429, headers: { "Retry-After": String(Math.ceil(wait / 1000)) } })
  }
  if (!(await checkAccountPassword(userId, password))) {
    keys.forEach((k) => recordLoginFailure(k))
    return NextResponse.json({ error: "Mot de passe incorrect." }, { status: 403 })
  }
  keys.forEach(forgetLoginFailures)
  return null
}

function closed(request: Request, body: unknown) {
  const res = NextResponse.json(body)
  if (!isBearer(request)) res.cookies.delete(GRANT_COOKIE)
  return res
}

export async function PUT(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const body = await request.json().catch(() => ({}))
  if (typeof body.pin !== "string" || !PIN.test(body.pin)) {
    return NextResponse.json({ error: "Le code fait 4 à 6 chiffres." }, { status: 400 })
  }
  const refused = await guarded(request, user.id, body.password)
  if (refused) return refused
  await setPin(user.id, body.pin)
  return closed(request, await lockState(user.id, undefined, null))
}

export async function DELETE(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const body = await request.json().catch(() => ({}))
  const refused = await guarded(request, user.id, body.password)
  if (refused) return refused
  await clearPin(user.id)
  return closed(request, await lockState(user.id, undefined, null))
}
