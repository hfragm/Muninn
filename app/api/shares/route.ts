import { NextResponse } from "next/server"
import { getDB } from "@/lib/db"
import { BookmarkShareEntity } from "@/lib/entities/social.entity"
import { resolveNsfwView } from "@/lib/nsfw"
import { currentUser, unauthorized } from "@/lib/session"
import { viewShares } from "@/lib/shares"

/**
 * « Reçues »: the plumes friends shared with me, newest first
 * (`?box=sent`: the ones I shared). Each carries the original's public face
 * as it is now, or `available: false` once it was deleted, and follows my
 * NSFW view (`?nsfw=`): sensitive ones are left out when hidden, redacted
 * when veiled.
 */
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { searchParams } = new URL(request.url)
  const sent = searchParams.get("box") === "sent"
  const db = await getDB()
  const rows = await db.getRepository(BookmarkShareEntity).find({
    where: sent ? { senderId: user.id } : { recipientId: user.id },
    order: { createdAt: "DESC" },
    take: 200,
  })
  return NextResponse.json(await viewShares(user.id, rows, await resolveNsfwView(user.id, searchParams)))
}
