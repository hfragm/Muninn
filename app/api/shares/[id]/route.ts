import { NextResponse } from "next/server"
import { getDB } from "@/lib/db"
import { BookmarkShareEntity } from "@/lib/entities/social.entity"
import { resolveNsfwView, type NsfwView } from "@/lib/nsfw"
import { currentUser, unauthorized } from "@/lib/session"
import { shareAccess, viewShare } from "@/lib/shares"

type Params = { params: Promise<{ id: string }> }
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 })

/**
 * One share, to its sender or recipient only (anyone else: 404). As for a
 * plume, `reveal=1` in the veiled view answers this one in clear: the person
 * asked to see it.
 */
export async function GET(request: Request, { params }: Params) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { id } = await params
  const access = await shareAccess(user.id, id)
  if (!access) return notFound()
  const { searchParams } = new URL(request.url)
  const view = await resolveNsfwView(user.id, searchParams)
  const out: NsfwView = view === "veil" && searchParams.get("reveal") === "1" ? "show" : view
  const share = await viewShare(user.id, access.share, out)
  return share ? NextResponse.json(share) : notFound()
}

/**
 * Take a share away: its sender unsends it, its recipient dismisses it. A
 * copy already kept stays, it belongs to the recipient.
 */
export async function DELETE(_request: Request, { params }: Params) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { id } = await params
  const access = await shareAccess(user.id, id)
  if (!access) return notFound()
  const db = await getDB()
  await db.getRepository(BookmarkShareEntity).delete({ id })
  return NextResponse.json({ success: true })
}
