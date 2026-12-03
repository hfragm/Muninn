import { NextResponse } from "next/server"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { CollectionEntity, type Collection } from "@/lib/entities/collection.entity"
import { BookmarkShareEntity } from "@/lib/entities/social.entity"
import { TagEntity } from "@/lib/entities/tag.entity"
import { resolveNsfwView, sensitiveIds } from "@/lib/nsfw"
import { plumeRefusal } from "@/lib/plan"
import { currentUser, unauthorized } from "@/lib/session"
import { shareAccess } from "@/lib/shares"
import { nextColor } from "@/lib/utils"

const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 })

/**
 * « Garder »: the recipient makes the shared plume their own,
 * `{ collectionId? }` to file it in one of their collections.
 *
 * A copy, independent from then on: the original's public face (title,
 * address, description, image or video, type, favicon, colour analysis),
 * nothing its owner keeps to themselves. The image and video are the same
 * stored files, not duplicates: files are content-addressed and shared, and
 * the storage sweep and account deletion keep any file a plume still points
 * at (lib/storage-refs.ts reads bookmarks.image and .video of every account),
 * so the copy's picture survives the original, and its owner's account.
 *
 * A sensitive original stays sensitive: the copy carries the recipient's own
 * NSFW tag (« NSFW », made if they have none), or it would land in clear in
 * a library whose filter cannot know it. Hidden from the recipient (their
 * view is « hide »), it cannot be kept: they cannot see it.
 *
 * The same link already in their library answers 409 with its id, as
 * POST /api/bookmarks does. Keeping twice returns the first copy.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { id } = await params
  const access = await shareAccess(user.id, id)
  if (!access || access.role !== "recipient") return notFound()
  const { share } = access

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)
  const original = share.bookmarkId ? await repo.findOne({ where: { id: share.bookmarkId } }) : null
  if (!original) return NextResponse.json({ error: "Plume indisponible : son auteur l'a supprimée." }, { status: 410 })
  const sensitive = (await sensitiveIds([original.id])).has(original.id)
  if (sensitive && (await resolveNsfwView(user.id, new URL(request.url).searchParams)) === "hide") return notFound()

  if (share.keptBookmarkId && (await repo.existsBy({ id: share.keptBookmarkId, userId: user.id }))) {
    return NextResponse.json({ bookmarkId: share.keptBookmarkId, already: true })
  }
  if (original.url) {
    const existing = await repo.findOne({ where: { userId: user.id, url: original.url }, select: { id: true }, order: { createdAt: "ASC" } })
    if (existing) return NextResponse.json({ error: "Déjà dans ta collection.", bookmarkId: existing.id }, { status: 409 })
  }

  // A kept plume is a new plume: past the free plan's limit, refused (lib/plan.ts).
  const refusal = await plumeRefusal(user)
  if (refusal) return NextResponse.json(refusal.body, { status: refusal.status })

  const body = await request.json().catch(() => ({}))
  let collections: Collection[] = []
  if (body?.collectionId != null) {
    const col = typeof body.collectionId === "string" && /^[0-9a-f-]{36}$/i.test(body.collectionId)
      ? await db.getRepository(CollectionEntity).findOne({ where: { id: body.collectionId, userId: user.id } })
      : null
    if (!col) return NextResponse.json({ error: "Collection introuvable." }, { status: 400 })
    collections = [col]
  }
  const tags = sensitive ? [await nsfwTagOf(user.id)] : []

  const copy = await repo.save(
    repo.create({
      userId: user.id,
      url: original.url ?? null,
      title: original.title,
      description: original.description ?? null,
      image: original.image ?? null,
      video: original.video ?? null,
      type: original.type,
      favicon: original.favicon ?? null,
      dominantColor: original.dominantColor ?? null,
      colorHue: original.colorHue ?? null,
      colorSat: original.colorSat ?? null,
      colorLight: original.colorLight ?? null,
      colorHues: original.colorHues ?? null,
      phash: original.phash ?? null,
      imageWidth: original.imageWidth ?? null,
      imageHeight: original.imageHeight ?? null,
      tags,
      collections,
    })
  )
  await db.getRepository(BookmarkShareEntity).update({ id: share.id }, { keptBookmarkId: copy.id })
  return NextResponse.json({ bookmarkId: copy.id }, { status: 201 })
}

/**
 * The account's NSFW tag: one already flagged (« NSFW » first), else a new
 * flagged one. A tag the person named « NSFW » but left unflagged is not
 * flagged behind their back (it would hide their other plumes): the new
 * tag takes another name.
 */
async function nsfwTagOf(userId: string) {
  const db = await getDB()
  const repo = db.getRepository(TagEntity)
  const flagged = await repo.find({ where: { userId, nsfw: true } })
  const pick = flagged.find((t) => t.name === "NSFW") ?? flagged[0]
  if (pick) return pick
  const name = (await repo.existsBy({ userId, name: "NSFW" })) ? "NSFW (partages)" : "NSFW"
  const colors = (await repo.find({ where: { userId }, select: { color: true } })).map((t) => t.color)
  return repo.save(repo.create({ userId, name, color: nextColor(colors), nsfw: true }))
}
