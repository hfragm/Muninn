import { serverMode } from "@/lib/accounts"
import { ACCEPTED_PAGES, TERMS_CHANGES, TERMS_VERSION, termsOutstanding } from "@/lib/legal"
import { hiddenBecause } from "@/lib/moderation"
import { isBeta } from "@/lib/plan"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { UserEntity } from "@/lib/entities/user.entity"
import { verifyPassword } from "@/lib/password"
import { currentUser, forgetUser, unauthorized } from "@/lib/session"
import { deleteUserSettings } from "@/lib/settings"
import { deleteUnreferencedFiles, isStoredImage } from "@/lib/storage"
import { NextResponse } from "next/server"

/** The signed-in account, for the settings screens. */
export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()
  const db = await getDB()
  const row = await db.getRepository(UserEntity).findOne({ where: { id: user.id } })
  if (!row) return unauthorized()
  return NextResponse.json({
    email: row.email,
    username: row.username,
    role: row.role,
    // During the beta nothing is ever charged, whatever the stored plan.
    plan: isBeta() ? "beta" : row.plan,
    createdAt: row.createdAt,
    mode: serverMode(),
    displayName: row.displayName ?? null,
    bio: row.bio ?? null,
    avatar: row.avatar ?? null,
    profileVisibility: row.profileVisibility,
    ageConfirmed: !!row.ageConfirmedAt,
    // A temporary password from an administrator: the site and the app ask
    // for a new one before anything else.
    mustChangePassword: !!row.mustChangePassword,
    // The 18+ notice is due until it has been answered once.
    needsConsent: !row.ageConfirmedAt || !row.nsfwPromptedAt,
    // The terms to accept again, on the hosted service, when their version
    // changed: the site and the app block everything else until then.
    terms: {
      required: termsOutstanding(row.termsVersion),
      version: TERMS_VERSION,
      accepted: row.termsVersion ?? null,
      acceptedAt: row.termsAcceptedAt ?? null,
      changes: row.termsVersion ? TERMS_CHANGES : [],
      pages: ACCEPTED_PAGES.map((p) => ({ slug: p.slug, title: p.title })),
    },
    // A profile a moderator hid: why, and the decision to read or contest.
    profileModeration: await hiddenBecause(row.profileModerationId),
  })
}

const VISIBILITY = ["private", "friends", "public"] as const

/**
 * Edit the profile: `{ displayName?, bio?, avatar?, profileVisibility? }`.
 * Only the keys sent change; an empty string clears a field. The photo must
 * be one this server stored (sent first to /api/upload/image).
 */
export async function PATCH(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(UserEntity)
  const row = await repo.findOne({ where: { id: user.id } })
  if (!row) return unauthorized()

  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : undefined)
  const name = text(body.displayName, 60)
  if (name !== undefined) row.displayName = name
  if (typeof body.bio === "string") row.bio = body.bio.trim().slice(0, 500) || null
  if (body.avatar === null || body.avatar === "") {
    row.avatar = null
  } else if (typeof body.avatar === "string") {
    if (!(await isStoredImage(body.avatar))) return NextResponse.json({ error: "Photo invalide : envoie-la d'abord." }, { status: 400 })
    row.avatar = body.avatar
  }
  if (VISIBILITY.includes(body.profileVisibility)) row.profileVisibility = body.profileVisibility
  await repo.save(row)
  return NextResponse.json({ displayName: row.displayName ?? null, bio: row.bio ?? null, avatar: row.avatar ?? null, profileVisibility: row.profileVisibility })
}

/**
 * Delete the account and everything in it: `{ password }`.
 *
 * The password is asked again so a phone left unlocked cannot wipe an
 * account. Rows go by cascade (plumes, collections, tags, lists, lenses,
 * wall programmes, snapshots), then personal settings, then the image and
 * video files no other account shares. The administrator cannot delete
 * itself here: the server would be left without one.
 */
export async function DELETE(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  if (user.role === "admin") {
    return NextResponse.json({ error: "Le compte administrateur ne peut pas être supprimé depuis l'application." }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const db = await getDB()
  const row = await db.getRepository(UserEntity).findOne({ where: { id: user.id } })
  if (!row) return unauthorized()
  if (typeof body.password !== "string" || !(await verifyPassword(body.password, row.passwordHash))) {
    return NextResponse.json({ error: "Mot de passe incorrect." }, { status: 403 })
  }

  const files = await db
    .getRepository(BookmarkEntity)
    .find({ where: { userId: user.id }, select: { id: true, image: true, video: true } })

  await db.getRepository(UserEntity).delete({ id: user.id })
  await deleteUserSettings(user.id)
  forgetUser(user.id)
  const removed = await deleteUnreferencedFiles([...files.flatMap((b) => [b.image ?? "", b.video ?? ""]), row.avatar ?? ""])

  return NextResponse.json({ deleted: true, filesRemoved: removed })
}
