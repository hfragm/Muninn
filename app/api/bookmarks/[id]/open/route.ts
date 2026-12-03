import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { NextResponse } from "next/server"

/**
 * Record that the user actually looked at this bookmark. Feeds the heat score
 * behind the review queue — without it there is no way to tell a link you rely
 * on from one you saved and forgot.
 *
 * Fire-and-forget from the client: the response carries no useful payload and a
 * failure must never block navigation.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const db = await getDB()

  // Single atomic statement — two tabs opening the same card must not lose a count.
  const result = await db
    .createQueryBuilder()
    .update(BookmarkEntity)
    .set({
      openCount: () => '"openCount" + 1',
      lastOpenedAt: new Date(),
    })
    .where("id = :id AND \"userId\" = :userId", { id, userId: user.id })
    .execute()

  if (!result.affected) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ success: true })
}
