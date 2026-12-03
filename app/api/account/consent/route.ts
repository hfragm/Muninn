import { forgetAdult } from "@/lib/accounts"
import { getDB } from "@/lib/db"
import { UserEntity } from "@/lib/entities/user.entity"
import { currentUser, unauthorized } from "@/lib/session"
import { setSettings } from "@/lib/settings"
import { NextResponse } from "next/server"

/**
 * The answer to the 18+ notice: `{ adult: true, showNsfw: boolean }`.
 *
 * Muninn may hold content for adults only, so an account must confirm being
 * one before anything sensitive is shown (lib/accounts.ts isAdult). The same
 * notice asks whether to show that content now; the switch stays in the
 * settings afterwards. Saying no to « adult » is the app's cue to sign out.
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const body = await request.json().catch(() => ({}))
  if (body.adult !== true) {
    return NextResponse.json({ error: "Muninn est réservé aux personnes majeures." }, { status: 403 })
  }

  const db = await getDB()
  const repo = db.getRepository(UserEntity)
  const row = await repo.findOne({ where: { id: user.id } })
  if (!row) return unauthorized()
  const now = new Date()
  row.ageConfirmedAt = row.ageConfirmedAt ?? now
  row.nsfwPromptedAt = now
  await repo.save(row)
  forgetAdult(user.id)
  await setSettings(user.id, { nsfwEnabled: body.showNsfw === true })

  return NextResponse.json({ ageConfirmed: true, nsfwEnabled: body.showNsfw === true })
}
