import { In } from "typeorm"
import { getDB } from "./db"
import { BlockEntity } from "./entities/moderation.entity"
import { NotificationEntity } from "./entities/notification.entity"
import { FriendshipEntity } from "./entities/social.entity"
import { UserEntity } from "./entities/user.entity"
import { blockedEither, closeShares, publicUser } from "./social"

export { blockedEither }

/**
 * Blocking an account.
 *
 * Once A blocks B, in both directions: no friend request, no plume share,
 * no list share, no notification; neither sees the other's profile or lists
 * (canSeeProfile, listAccess in lib/social.ts answer as for something that
 * does not exist). A friendship or a pending request between them ends, as
 * with « Retirer »: closeShares closes what they shared. B is not told: to
 * B, A's profile simply reads as not visible.
 *
 * Unblocking lifts all that, but restores nothing: a friendship ended stays
 * ended.
 */

/** Whether `me` blocked `other` (and not the other way round). */
export async function hasBlocked(me: string, other: string): Promise<boolean> {
  const db = await getDB()
  return db.getRepository(BlockEntity).exists({ where: { blockerId: me, blockedId: other } })
}

/** Every account `userId` blocked or is blocked by. */
export async function blockedIds(userId: string): Promise<Set<string>> {
  const db = await getDB()
  const rows = await db.getRepository(BlockEntity).find({ where: [{ blockerId: userId }, { blockedId: userId }] })
  return new Set(rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId)))
}

/** Block `other`. Idempotent. */
export async function block(me: string, other: string): Promise<void> {
  const db = await getDB()
  await db
    .createQueryBuilder()
    .insert()
    .into(BlockEntity)
    .values({ blockerId: me, blockedId: other })
    .orIgnore()
    .execute()
  // A friendship or a request either way ends; its notifications go with it (foreign key).
  await db.getRepository(FriendshipEntity).delete({ requesterId: me, addresseeId: other })
  await db.getRepository(FriendshipEntity).delete({ requesterId: other, addresseeId: me })
  await closeShares(me, other)
  // Nothing either was told about the other stays in their notifications.
  await db.getRepository(NotificationEntity).delete({ userId: me, actorId: other })
  await db.getRepository(NotificationEntity).delete({ userId: other, actorId: me })
}

export async function unblock(me: string, other: string): Promise<boolean> {
  const db = await getDB()
  const result = await db.getRepository(BlockEntity).delete({ blockerId: me, blockedId: other })
  return !!result.affected
}

/** The accounts `me` blocked, newest first, as their public face. */
export async function myBlocks(me: string) {
  const db = await getDB()
  const rows = await db.getRepository(BlockEntity).find({ where: { blockerId: me }, order: { createdAt: "DESC" } })
  if (!rows.length) return []
  const people = new Map((await db.getRepository(UserEntity).find({ where: { id: In(rows.map((r) => r.blockedId)) } })).map((u) => [u.id, u]))
  return rows.flatMap((r) => {
    const u = people.get(r.blockedId)
    return u ? [{ ...publicUser(u), blockedAt: r.createdAt }] : []
  })
}
