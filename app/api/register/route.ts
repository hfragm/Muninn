import { getDB } from "@/lib/db"
import { normalizeEmail, normalizeUsername, serverMode, validateSignup } from "@/lib/accounts"
import { UserEntity } from "@/lib/entities/user.entity"
import { issueMobileToken } from "@/lib/mobile-token"
import { legalConsentRequired, TERMS_VERSION } from "@/lib/legal"
import { hashPassword } from "@/lib/password"
import { NextResponse } from "next/server"

/**
 * Sign-up, open to anyone on a multi-user server (MUNINN_MODE=multi).
 *
 *   POST { email, username, password, confirmAge: true, acceptTerms: true, termsVersion }
 *
 * On the hosted service (MUNINN_HOSTED), the CGU, the CGV and the privacy
 * policy must be accepted, in the version the form showed
 * (`termsVersion`, from /api/settings/public): a form opened before the texts changed is
 * refused, and the account records which version it accepted. A
 * self-hosted server asks for none of it (lib/legal.ts).
 *
 * Answers with a bearer token, so the phone app is signed in at once; the
 * website signs in through Auth.js right after.
 *
 * Limited per address: a handful of accounts an hour is plenty for a person
 * and useless for a script. The limit lives in memory, which is enough for a
 * single container.
 */
const WINDOW = 60 * 60 * 1000
const MAX_PER_WINDOW = 5
const attempts = new Map<string, number[]>()

function limited(ip: string): boolean {
  const now = Date.now()
  const recent = (attempts.get(ip) ?? []).filter((t) => now - t < WINDOW)
  recent.push(now)
  attempts.set(ip, recent)
  if (attempts.size > 10_000) attempts.clear()
  return recent.length > MAX_PER_WINDOW
}

export async function POST(request: Request) {
  if (serverMode() !== "multi") {
    return NextResponse.json({ error: "Les inscriptions sont fermées sur ce serveur." }, { status: 403 })
  }
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local"
  if (limited(ip)) {
    return NextResponse.json({ error: "Trop de tentatives, réessaie dans une heure." }, { status: 429 })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 })
  }

  const email = normalizeEmail(body.email)
  const username = normalizeUsername(body.username)
  const invalid = validateSignup({ email, username, password: body.password })
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })
  const consent = legalConsentRequired()
  if (consent && body.acceptTerms !== true) {
    return NextResponse.json({ error: "Il faut accepter les conditions d'utilisation, les conditions de vente et la politique de confidentialité." }, { status: 400 })
  }
  if (consent && body.termsVersion !== TERMS_VERSION) {
    return NextResponse.json(
      { error: "Les conditions ont changé depuis l'ouverture de ce formulaire : relis-les et accepte la nouvelle version (sur l'app, mets-la à jour).", code: "terms_version", termsVersion: TERMS_VERSION },
      { status: 400 }
    )
  }
  if (body.confirmAge !== true) return NextResponse.json({ error: "Muninn est réservé aux personnes majeures." }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(UserEntity)
  // One message for both cases: telling which one is taken would let anyone
  // check whether an address has an account.
  if ((await repo.existsBy({ email })) || (await repo.existsBy({ username }))) {
    return NextResponse.json({ error: "Cette adresse ou ce nom d'utilisateur est déjà pris." }, { status: 409 })
  }

  const now = new Date()
  let user
  try {
    user = await repo.save(
      repo.create({
        email,
        username,
        passwordHash: await hashPassword(body.password as string),
        role: "user",
        termsAcceptedAt: consent ? now : null,
        termsVersion: consent ? TERMS_VERSION : null,
        ageConfirmedAt: now,
      })
    )
  } catch {
    // Two sign-ups racing for the same name: the unique constraint decides.
    return NextResponse.json({ error: "Cette adresse ou ce nom d'utilisateur est déjà pris." }, { status: 409 })
  }

  return NextResponse.json({ ...(await issueMobileToken(user)), username: user.username, role: user.role }, { status: 201 })
}
