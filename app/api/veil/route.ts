import { NextResponse } from "next/server"
import sharp from "sharp"
import { In } from "typeorm"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { ListItemEntity } from "@/lib/entities/list.entity"
import { loadImageBytes } from "@/lib/image-bytes"
import { currentUser, unauthorized } from "@/lib/session"
import { listAccess, sharedWith } from "@/lib/social"
import { receivedPlume } from "@/lib/shares"

/** Side, in pixels, of the veiled picture: no detail survives it. */
const SIDE = 16

/**
 * The NSFW veil, made on the server: GET /api/veil?src=<image of a plume>
 * returns that picture shrunk to 16 px and blurred. The phone draws this
 * instead of the image, so a veiled card never holds the real picture:
 * blurring on the phone failed whenever Android reused a sharp copy it had
 * cached (a plume seen unveiled once stayed sharp under the veil).
 *
 * `?id=<plume>` is what the server itself writes into a veiled plume (see
 * veilBookmarks in lib/nsfw.ts): the veiled JSON then carries no trace of the
 * original image address.
 *
 * Only the image of one of my plumes, of a plume in a list I can open, or of
 * a plume a friend shared with me, is served: the server never fetches an
 * arbitrary address.
 */
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const params = new URL(request.url).searchParams
  const id = params.get("id")
  if (id) return veiled(await imageOfPlume(user.id, id))
  const src = params.get("src")
  if (!src) return NextResponse.json({ error: "src or id required" }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)
  let allowed = (await repo.count({ where: { userId: user.id, image: src } })) > 0
  if (!allowed) {
    const lists = (await sharedWith(user.id)).map((s) => s.list.id)
    if (lists.length) {
      const items = await db.getRepository(ListItemEntity).find({ where: { listId: In(lists) }, select: { bookmarkId: true } })
      const ids = items.map((i) => i.bookmarkId)
      allowed = ids.length > 0 && (await repo.count({ where: { id: In(ids), image: src } })) > 0
    }
  }
  if (!allowed) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return veiled(src)
}

/** The image of plume `id`, if it is mine, sits in a list I can open, or was shared with me. */
async function imageOfPlume(userId: string, id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const db = await getDB()
  const b = await db.getRepository(BookmarkEntity).findOne({ where: { id }, select: { id: true, userId: true, image: true } })
  if (!b?.image) return null
  if (b.userId === userId) return b.image
  const entries = await db.getRepository(ListItemEntity).find({ where: { bookmarkId: id }, select: { listId: true } })
  for (const e of entries) if (await listAccess(userId, e.listId)) return b.image
  if (await receivedPlume(userId, id)) return b.image
  return null
}

async function veiled(src: string | null) {
  if (!src) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const bytes = await loadImageBytes(src)
  if (!bytes) return NextResponse.json({ error: "Unreadable" }, { status: 404 })
  try {
    const out = await sharp(bytes).rotate().resize(SIDE, SIDE, { fit: "inside" }).blur(0.6).jpeg({ quality: 70 }).toBuffer()
    return new NextResponse(new Uint8Array(out), {
      headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" },
    })
  } catch {
    return NextResponse.json({ error: "Unreadable" }, { status: 404 })
  }
}
