import { getDB } from "@/lib/db"
import { UserEntity } from "@/lib/entities/user.entity"
import { legalConsentRequired, TERMS_VERSION } from "@/lib/legal"
import { currentUser, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/**
 * Accept the current terms (CGU, CGV, privacy policy): `{ version }`, the
 * version the screen showed. Refused (409) when the texts changed since:
 * the screen reloads them. Records the version and the date on the account.
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  if (!legalConsentRequired()) return NextResponse.json({ error: "Aucune condition à accepter sur ce serveur." }, { status: 404 })
  const body = await request.json().catch(() => ({}))
  if (body?.version !== TERMS_VERSION) {
    return NextResponse.json({ error: "Les conditions ont changé entre-temps : relis la nouvelle version.", version: TERMS_VERSION }, { status: 409 })
  }
  const db = await getDB()
  const now = new Date()
  await db.getRepository(UserEntity).update({ id: user.id }, { termsVersion: TERMS_VERSION, termsAcceptedAt: now })
  return NextResponse.json({ version: TERMS_VERSION, acceptedAt: now })
}
