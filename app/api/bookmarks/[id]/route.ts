import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { TagEntity } from "@/lib/entities/tag.entity"
import { parseAnalysis } from "@/lib/image-analysis"
import { mediaPath } from "@/lib/media"
import { parseIcon } from "@/lib/icons"
import { parsePlace } from "@/lib/place"
import { excludeNsfw, listSensitiveSites, PIN_REQUIRED, resolveNsfwView, revealedView, sensitiveIds, veilOne, type NsfwView } from "@/lib/nsfw"
import { mayLoosen } from "@/lib/nsfw-lock"
import { matchingSite } from "@/lib/nsfw-sites"
import { ListItemEntity } from "@/lib/entities/list.entity"
import { UserEntity } from "@/lib/entities/user.entity"
import { BookmarkShareEntity } from "@/lib/entities/social.entity"
import { listAccess, publicUser } from "@/lib/social"
import { forgetWallPlaylist } from "@/lib/wall"
import { In } from "typeorm"
import { NextResponse } from "next/server"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const { searchParams } = new URL(request.url)

  const db = await getDB()
  const qb = db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .leftJoinAndSelect("b.tags", "tag")
    .leftJoinAndSelect("b.collections", "col")
    .where("b.id = :id AND b.userId = :userId", { id, userId: user.id })

  // A direct link is still a leak: browser history and stale URLs survive the
  // filter being switched on. Hidden means 404, not "reachable if you know the id".
  const view = await resolveNsfwView(user.id, searchParams)
  if (view === "hide") excludeNsfw(qb, "b")
  // `reveal=1`: the person asked to see this one plume (a click or a hold on
  // its veil). Honoured only where the request may include sensitive plumes
  // at all; a veiled list stays veiled, this single answer is in clear. With
  // a code, only inside an open window (lib/nsfw-lock.ts).
  const out = await revealedView(user.id, searchParams, view)
  if (out === "locked") return NextResponse.json(PIN_REQUIRED, { status: 403 })

  const bookmark = await qb.getOne()
  if (bookmark) {
    const shown = await veilOne(bookmark, out)
    // In clear, the sensitive site that makes it sensitive, if any: the page
    // says why the plume is sensitive when its own switch is off.
    const site = out === "show" && bookmark.url ? matchingSite(bookmark.url, (await listSensitiveSites(user.id)).map((s) => s.domain)) : null
    return NextResponse.json({ ...shown, ...(site ? { nsfwSite: site } : {}), keptFrom: await keptFrom(user.id, bookmark.id) })
  }

  // Someone else's plume, met in a list shared with me or visible to me: read
  // only, and without what stays personal (their tags, collections, notes,
  // the place a photo was taken).
  const shared = await sharedBookmark(user.id, id, view)
  if (!shared) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json(await veilOne(shared, out, user.id))
}

/**
 * The friend this plume was kept from (« Garder » on a share), while that
 * share exists: it goes when the friendship ends, the copy stays.
 */
async function keptFrom(userId: string, id: string) {
  const db = await getDB()
  const share = await db.getRepository(BookmarkShareEntity).findOne({ where: { keptBookmarkId: id, recipientId: userId }, select: { senderId: true } })
  if (!share) return null
  const sender = await db.getRepository(UserEntity).findOne({ where: { id: share.senderId } })
  return sender ? publicUser(sender) : null
}

async function sharedBookmark(userId: string, id: string, view: NsfwView) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const db = await getDB()
  const entries = await db.getRepository(ListItemEntity).find({ where: { bookmarkId: id }, select: { listId: true } })
  let reachable = false
  for (const e of entries) if (await listAccess(userId, e.listId)) { reachable = true; break }
  if (!reachable) return null
  const qb = db.getRepository(BookmarkEntity).createQueryBuilder("b").where("b.id = :id", { id })
  if (view === "hide") excludeNsfw(qb, "b", userId)
  const b = await qb.getOne()
  if (!b) return null
  const owner = b.userId ? await db.getRepository(UserEntity).findOne({ where: { id: b.userId } }) : null
  return {
    id: b.id, title: b.title, url: b.url, description: b.description, image: b.image, video: b.video, type: b.type,
    favicon: b.favicon, icon: b.icon, dominantColor: b.dominantColor, createdAt: b.createdAt, updatedAt: b.updatedAt,
    tags: [], collections: [], notes: null,
    readOnly: true, owner: owner ? publicUser(owner) : null,
    nsfw: (await sensitiveIds([b.id], userId)).has(b.id),
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const body = await request.json()
  const { url, title, description, notes, image, type, favicon, tagIds, collectionIds } = body

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)
  const bookmark = await repo.findOne({ where: { id, userId: user.id }, relations: { tags: true, collections: true } })
  if (!bookmark) return NextResponse.json({ error: "Not found" }, { status: 404 })

  // A sensitive plume is edited only by someone who may see it: with a code,
  // inside an open window. Otherwise unmarking it, or taking its NSFW tag
  // off, would be a way around the code. Marking it is always allowed.
  const onlyMarks = Object.keys(body).every((k) => k === "nsfw") && body.nsfw === true
  if (!onlyMarks && !(await mayLoosen(user.id)) && (await sensitiveIds([id])).has(id)) {
    return NextResponse.json(PIN_REQUIRED, { status: 403 })
  }

  if (tagIds !== undefined) {
    bookmark.tags = tagIds.length
      ? await db.getRepository(TagEntity).findBy({ id: In(tagIds), userId: user.id })
      : []
  }
  if (collectionIds !== undefined) {
    bookmark.collections = collectionIds.length
      ? await db.getRepository(CollectionEntity).findBy({ id: In(collectionIds), userId: user.id })
      : []
  }

  // Field by field, and only when the key was sent (from dev 911cbf3).
  //
  // A blanket Object.assign wrote `undefined` over every field the caller left
  // out — NotesEditor sends nothing but `notes`. TypeORM skips undefined on
  // save, so the row survived, but the answer did not: the bookmark sent back
  // had no title or type and null url, description, image and favicon.
  // Non-nullable title and type keep their value when sent empty (a blank card,
  // or a 500 for null); the nullable ones are cleared by null or "".
  if (url !== undefined) bookmark.url = typeof url === "string" && url.trim() ? url.trim() : null
  if (typeof title === "string" && title.trim()) bookmark.title = title
  if (description !== undefined) bookmark.description = typeof description === "string" ? description : null
  if (image !== undefined) {
    const next = typeof image === "string" && image ? image : null
    // The colours, the fingerprint and the size describe the old image. Cleared, the plume
    // goes back in the colour analysis queue (colorHue IS NULL); kept, a new
    // image showed the old one's colours for ever, and one parked grey after a
    // failed analysis stayed out of the colour filter even with a good image.
    // An `analysis` sent with the new image (below) fills them right away.
    if (next !== bookmark.image) {
      Object.assign(bookmark, { colorHue: null, colorSat: null, colorLight: null, colorHues: null, dominantColor: null, phash: null, imageWidth: null, imageHeight: null })
      // The failed attempts were the old image's: the new one starts afresh.
      Object.assign(bookmark, { colorAttempts: null, colorAttemptedAt: null })
    }
    bookmark.image = next
  }
  if (typeof type === "string" && type) bookmark.type = type
  if (favicon !== undefined) bookmark.favicon = typeof favicon === "string" && favicon ? favicon : null
  if (body.video !== undefined) bookmark.video = mediaPath(body.video)
  if (body.icon !== undefined) {
    const icon = parseIcon(body.icon)
    if (icon !== undefined) bookmark.icon = icon
  }
  const place = parsePlace(body)
  if (place) Object.assign(bookmark, place)
  // Explicit: only assign when the key was sent, so a partial update can't null it.
  if (notes !== undefined) bookmark.notes = typeof notes === "string" ? notes : null
  // « Sensible », this plume alone (lib/nsfw.ts). Only a real boolean: a
  // missing or malformed value never unmarks it.
  if (typeof body.nsfw === "boolean") bookmark.nsfw = body.nsfw

  const analysis = parseAnalysis(body.analysis)
  if (analysis) Object.assign(bookmark, analysis)

  await repo.save(bookmark)
  // Its tags, collections or image may have changed: the wall must not keep it.
  forgetWallPlaylist(user.id)
  return NextResponse.json(bookmark)
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  // Nothing deleted means not found: an id that never existed, one already
  // deleted (another tab, the phone), or one from another account (the userId
  // filter matches nothing). « success » for those told the client a lie. A
  // malformed id would make Postgres throw: it cannot exist either.
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const db = await getDB()
  const result = await db.getRepository(BookmarkEntity).delete({ id, userId: user.id })
  if (!result.affected) return NextResponse.json({ error: "Not found" }, { status: 404 })
  forgetWallPlaylist(user.id)
  return NextResponse.json({ success: true })
}
