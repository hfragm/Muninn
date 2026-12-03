import { getDB } from "@/lib/db"
import { UserEntity } from "@/lib/entities/user.entity"
import { currentUser, unauthorized } from "@/lib/session"
import { canSeeProfile, relationTo } from "@/lib/social"
import { hiddenBecause } from "@/lib/moderation"
import { NextResponse } from "next/server"

/**
 * Someone's profile, by handle. Never on the open web: the caller must be
 * signed in. A public profile is shown to every account, a friends-only one
 * to friends, a private one only to its owner.
 * A profile you may not see answers 404, like one that doesn't exist, so
 * handles can't be probed (blocked either way, suspended or banned too).
 * A profile a moderator hid shows its handle only to others.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ username: string }> }) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const { username } = await params
  const db = await getDB()
  const row = await db.getRepository(UserEntity).findOne({ where: { username: username.toLowerCase() } })
  const self = row?.id === me.id
  if (!row || !(await canSeeProfile(me.id, row))) {
    return NextResponse.json({ error: "Profil introuvable." }, { status: 404 })
  }
  // Hidden by a moderator: others see the handle only; the owner sees why.
  const masked = !self && !!row.profileModerationId
  return NextResponse.json({
    username: row.username,
    displayName: masked ? null : row.displayName ?? null,
    bio: masked ? null : row.bio ?? null,
    avatar: masked ? null : row.avatar ?? null,
    moderation: self ? await hiddenBecause(row.profileModerationId) : null,
    createdAt: row.createdAt,
    profileVisibility: self ? row.profileVisibility : undefined,
    self,
    // What the caller is to this account, for the friend button.
    ...(await relationTo(me.id, row.id)),
  })
}
