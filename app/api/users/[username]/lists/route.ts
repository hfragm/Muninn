import { getDB } from "@/lib/db"
import { ListEntity } from "@/lib/entities/list.entity"
import { UserEntity } from "@/lib/entities/user.entity"
import { listCounts } from "@/lib/lists"
import { currentUser, unauthorized } from "@/lib/session"
import { areFriends, canSeeProfile } from "@/lib/social"
import { In } from "typeorm"
import { NextResponse } from "next/server"

/**
 * The lists someone shows on their profile to the caller: public ones, and
 * friends-only ones when the caller is a friend. Read only; open one through
 * /api/lists/<id>/items. Hidden sensitive entries are never counted.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ username: string }> }) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const { username } = await params
  const db = await getDB()
  const owner = await db.getRepository(UserEntity).findOne({ where: { username: username.toLowerCase() } })
  if (!owner || !(await canSeeProfile(me.id, owner))) return NextResponse.json({ error: "Profil introuvable." }, { status: 404 })

  const self = owner.id === me.id
  const levels = self ? ["public", "friends", "private"] : (await areFriends(me.id, owner.id)) ? ["public", "friends"] : ["public"]
  const lists = await db.getRepository(ListEntity).find({ where: { userId: owner.id, visibility: In(levels) }, order: { position: "ASC", createdAt: "ASC" } })
  const counts = await listCounts(db, lists.map((l) => l.id), false, me.id)
  return NextResponse.json(
    lists
      // Hidden by a moderator: off others' view of the profile; marked on the owner's.
      .filter((l) => (self ? l.visibility !== "private" : !l.moderationId))
      .map((l) => ({ id: l.id, name: l.name, icon: l.icon ?? null, doneLabel: l.doneLabel, visibility: l.visibility, hidden: self && !!l.moderationId, todo: counts.get(l.id)?.todo ?? 0, doneCount: counts.get(l.id)?.done ?? 0 }))
  )
}
