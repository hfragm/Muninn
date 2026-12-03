import { validatePassword } from "./accounts"
import { getDB } from "./db"
import { AccountEventEntity, type AccountEventKind } from "./entities/account-event.entity"
import { UserEntity } from "./entities/user.entity"
import { forgetLoginFailures, lockoutRemaining, loginKeys, recordLoginFailure } from "./login-throttle"
import { issueMobileToken } from "./mobile-token"
import { notify } from "./notifications"
import { hashPassword, verifyPassword } from "./password"
import { forgetAccount } from "./standing"

/**
 * Changing one's own password, from the website or the app.
 *
 * The current password is asked, behind the same failure counter as the
 * sign-in (lib/login-throttle.ts, same keys: the client address and the
 * account), so a session left open is no way round the delay.
 *
 * Once changed, every session and phone token signed in before is refused
 * (`tokensValidAfter`, lib/standing.ts): a password changed because it
 * leaked must close what the leak opened. The caller keeps going: the app
 * receives a fresh token in the answer, the website signs in again with the
 * new password at once (components/PasswordSettings.tsx).
 */

export type Outcome = { status: number; body: Record<string, unknown>; headers?: Record<string, string> }

/** One line in the accounts journal. Never throws: the change it records has happened. */
export async function logAccountEvent(user: { id: string; username: string }, kind: AccountEventKind, actorId: string | null): Promise<void> {
  try {
    const db = await getDB()
    const repo = db.getRepository(AccountEventEntity)
    await repo.save(repo.create({ userId: user.id, username: user.username, actorId, kind }))
  } catch (err) {
    console.error("[accounts] journal", kind, err instanceof Error ? err.message : err)
  }
}

export function waitMessage(waitMs: number): Outcome {
  const minutes = Math.ceil(waitMs / 60_000)
  return {
    status: 429,
    body: { error: `Trop d'essais. Réessaie dans ${minutes} minute${minutes > 1 ? "s" : ""}.` },
    headers: { "Retry-After": String(Math.ceil(waitMs / 1000)) },
  }
}

export async function changeOwnPassword(
  userId: string,
  input: { currentPassword?: unknown; newPassword?: unknown },
  request: Request,
  { withToken = false }: { withToken?: boolean } = {}
): Promise<Outcome> {
  const db = await getDB()
  const repo = db.getRepository(UserEntity)
  const user = await repo.findOne({ where: { id: userId } })
  if (!user) return { status: 401, body: { error: "Unauthorized" } }

  const keys = loginKeys(request, user.email)
  const wait = lockoutRemaining(keys)
  if (wait > 0) return waitMessage(wait)
  const current = typeof input.currentPassword === "string" ? input.currentPassword : ""
  if (!current || !(await verifyPassword(current, user.passwordHash))) {
    keys.forEach((k) => recordLoginFailure(k))
    return { status: 403, body: { error: "Mot de passe actuel incorrect." } }
  }
  keys.forEach(forgetLoginFailures)

  const invalid = validatePassword(input.newPassword)
  if (invalid) return { status: 400, body: { error: invalid } }
  const next = input.newPassword as string
  if (next === current) return { status: 400, body: { error: "Le nouveau mot de passe doit être différent de l'actuel." } }

  const now = new Date()
  // Chosen by its owner: a temporary password from an administrator is over.
  await repo.update({ id: user.id }, { passwordHash: await hashPassword(next), tokensValidAfter: now, mustChangePassword: false })
  // At once in this process; another replica within the minute (lib/standing.ts).
  forgetAccount(user.id)
  await logAccountEvent(user, "password_changed", user.id)
  await notify(user.id, "password_changed")

  // Signed in after the cut-off, so it is admitted: the app swaps it in.
  const token = withToken ? await issueMobileToken(user) : null
  return { status: 200, body: { changed: true, ...(token ?? {}) } }
}
