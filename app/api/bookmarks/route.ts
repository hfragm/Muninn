import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { TagEntity } from "@/lib/entities/tag.entity"
import { hammingDistance, parseAnalysis } from "@/lib/image-analysis"
import { mediaPath } from "@/lib/media"
import { applyLens, resolveLens } from "@/lib/lenses"
import { parseIcon } from "@/lib/icons"
import { parsePlace } from "@/lib/place"
import { excludeNsfw, resolveNsfwView, veilBookmarks } from "@/lib/nsfw"
import { plumeRefusal } from "@/lib/plan"
import { In, type DataSource } from "typeorm"
import { NextResponse } from "next/server"

/** Only accept a provenance parent that actually exists, so the column never dangles. */
async function resolveSource(db: DataSource, userId: string, id: unknown): Promise<string | null> {
  if (typeof id !== "string" || !id) return null
  const exists = await db.getRepository(BookmarkEntity).existsBy({ id, userId })
  return exists ? id : null
}

/** Below this saturation a colour reads as grey and its hue is noise (same as the hue filter's default). */
const GREY_SATURATION = 12

/** Bits of dHash difference still considered a visual match. 64 bits total. */
const SIMILAR_MAX_DISTANCE = 22

async function findSimilar(db: DataSource, userId: string, id: string, limit: number, includeNsfw: boolean) {
  const repo = db.getRepository(BookmarkEntity)
  const target = await repo.findOne({ where: { id, userId }, select: { id: true, phash: true } })
  if (!target?.phash) return []

  const candidates = await repo
    .createQueryBuilder("b")
    .select(["b.id", "b.phash"])
    .where("b.userId = :userId AND b.phash IS NOT NULL AND b.id != :id", { userId, id })
    .getMany()

  const ranked = candidates
    .map((c) => ({ id: c.id, distance: hammingDistance(target.phash!, c.phash!) }))
    .filter((c): c is { id: string; distance: number } => c.distance !== null)
    .filter((c) => c.distance <= SIMILAR_MAX_DISTANCE)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)

  if (ranked.length === 0) return []

  const qb = repo
    .createQueryBuilder("b")
    .leftJoinAndSelect("b.tags", "tag")
    .leftJoinAndSelect("b.collections", "col")
    .where("b.id IN (:...ids)", { ids: ranked.map((r) => r.id) })
    .andWhere("b.userId = :userId", { userId })

  if (!includeNsfw) excludeNsfw(qb, "b")

  const rows = await qb.getMany()
  const distanceById = new Map(ranked.map((r) => [r.id, r.distance]))

  // Re-impose the ranking; SQL returned them in arbitrary order.
  return rows
    .map((b) => ({ ...b, similarity: distanceById.get(b.id) ?? 64 }))
    .sort((a, b) => a.similarity - b.similarity)
}

export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { searchParams } = new URL(request.url)
  const q = searchParams.get("q") ?? ""
  const tag = searchParams.get("tag") ?? ""
  const type = searchParams.get("type") ?? ""
  const collectionId = searchParams.get("collection") ?? ""
  const hasImage = searchParams.get("hasImage") === "true"
  const maxLimit = hasImage ? 500 : 100
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "24"), maxLimit)
  const offset = parseInt(searchParams.get("offset") ?? "0")

  // Colour navigation
  const hueParam = searchParams.get("hue")
  const hue = hueParam === null ? null : Number(hueParam)
  const hueRange = Math.min(180, Math.max(1, Number(searchParams.get("hueRange") ?? "25")))
  const minSat = Number(searchParams.get("minSat") ?? "12")
  const similarTo = searchParams.get("similar") ?? ""

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)

  // "Visually similar" is a different query shape: rank the whole collection by
  // Hamming distance rather than filter+paginate. Hashes are 16 bytes each, so
  // scanning them all is cheap and keeps the maths out of SQL.
  // Sensitive plumes: left out, veiled (redacted here, see lib/nsfw.ts) or shown.
  const view = await resolveNsfwView(user.id, searchParams)

  if (similarTo) {
    return NextResponse.json(await veilBookmarks(await findSimilar(db, user.id, similarTo, limit, view !== "hide"), view))
  }

  const qb = repo
    .createQueryBuilder("b")
    .leftJoinAndSelect("b.tags", "tag")
    .leftJoinAndSelect("b.collections", "col")
    .where("b.userId = :userId", { userId: user.id })

  if (q) {
    // Tags and collections count too: searching « voyage » found nothing
    // among fifty plumes tagged voyage. Subqueries, so the tags and
    // collections loaded with each plume stay complete.
    qb.andWhere(
      `(b.title ILIKE :q OR b.description ILIKE :q OR b.notes ILIKE :q OR b.url ILIKE :q
        OR EXISTS (SELECT 1 FROM bookmark_tags bt JOIN tags t ON t.id = bt."tagsId" WHERE bt."bookmarksId" = b.id AND t.name ILIKE :q)
        OR EXISTS (SELECT 1 FROM bookmark_collections bc JOIN collections c ON c.id = bc."collectionsId" WHERE bc."bookmarksId" = b.id AND c.name ILIKE :q))`,
      { q: `%${q}%` }
    )
  }
  if (tag) {
    qb.andWhere("tag.name = :tag", { tag })
  }
  if (type) {
    qb.andWhere("b.type = :type", { type })
  }
  if (collectionId) {
    qb.andWhere("col.id = :collectionId", { collectionId })
  }
  if (hasImage) {
    qb.andWhere("b.image IS NOT NULL AND b.image != ''")
  }
  if (hue !== null && Number.isFinite(hue)) {
    // Hue is circular, so a window around 350° has to wrap past 0.
    const lo = ((hue - hueRange) % 360 + 360) % 360
    const hi = ((hue + hueRange) % 360 + 360) % 360
    const within = (col: string) =>
      lo <= hi ? `${col} BETWEEN :lo AND :hi` : `(${col} >= :lo OR ${col} <= :hi)`
    // Any of the image's colours matches: the red bag on a white table, the
    // orange fox under a blue sky. Those hues are colourful by construction.
    // Not yet re-analysed (colorHues null): its single main hue, greys out.
    qb.andWhere(
      `(CASE WHEN b.colorHues IS NOT NULL
          THEN EXISTS (SELECT 1 FROM unnest(b.colorHues) AS h WHERE ${within("h")})
          ELSE (${within("b.colorHue")}) AND b.colorSat >= :minSat END)`,
      { lo, hi, minSat }
    )
  }
  // A veiled plume shows nothing of its text, so a search must not reach it
  // either: listed as a match for « name », it would tell that a sensitive
  // plume contains that word.
  if (view === "hide" || (view === "veil" && q)) {
    excludeNsfw(qb, "b")
  }

  // Lenses compose with the NSFW gate rather than replacing it: a lens is a mood,
  // NSFW is a safety switch, and "switch to Work" must not be what protects you.
  const lens = await resolveLens(user.id, searchParams)
  if (lens) applyLens(qb, "b", lens)

  const effectiveSort = searchParams.get("sort") ?? lens?.sort ?? "createdAt"
  if (effectiveSort === "hue") {
    // The rainbow: real colours in spectrum order, then greys from light to
    // dark (their hue means nothing), then bookmarks with no analysed image.
    // Grouping is a selected column so TypeORM can order by it while it
    // paginates over the joined rows.
    qb.addSelect(
      `CASE WHEN b.colorHue IS NULL THEN 2 WHEN b.colorSat < ${GREY_SATURATION} THEN 1 ELSE 0 END`,
      "hue_group"
    )
      .orderBy("hue_group", "ASC")
      .addOrderBy("b.colorHue", "ASC")
      .addOrderBy("b.colorLight", "DESC")
      .addOrderBy("b.createdAt", "DESC")
  } else {
    qb.orderBy(
      effectiveSort === "title" ? "b.title" : "b.createdAt",
      effectiveSort === "title" ? "ASC" : "DESC"
    )
  }
  qb.skip(offset).take(limit)

  const bookmarks = await qb.getMany()
  return NextResponse.json(await veilBookmarks(bookmarks, view))
}

export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const body = await request.json()
  const { url, title, description, notes, image, type, favicon, tagIds, collectionIds, sourceBookmarkId } = body

  if (!title) return NextResponse.json({ error: "Title required" }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)

  const tags = tagIds?.length
    ? await db.getRepository(TagEntity).findBy({ id: In(tagIds), userId: user.id })
    : []
  const collections = collectionIds?.length
    ? await db.getRepository(CollectionEntity).findBy({ id: In(collectionIds), userId: user.id })
    : []

  // An absent link is NULL, never "": a note sent with url "" (or "  ") used to
  // be stored as an empty string, which is neither « no link » nor a link.
  // Spaces pasted around a link are dropped, so the same link reads the same.
  const normalisedUrl = typeof url === "string" && url.trim() ? url.trim() : null
  const sourceId = await resolveSource(db, user.id, sourceBookmarkId)

  /*
    The same link already in this account: say so, and where, instead of
    quietly making a second card. A warning, not a database rule — the owner
    chose not to forbid it in the schema, and two accounts keep the same link.

    Compared exactly once trimmed: http/https, a trailing slash or a query
    string can be different pages, so they are not merged here.

    One exception: the images taken from one page in a single capture are
    saved as several plumes with the same link, each pointing at the first
    (sourceBookmarkId). A plume whose source already carries this link belongs
    to that capture and is not a duplicate.
  */
  if (normalisedUrl) {
    const existing = await repo.findOne({
      where: { userId: user.id, url: normalisedUrl },
      select: { id: true },
      order: { createdAt: "ASC" },
    })
    const sameCapture =
      !!existing && !!sourceId && (await repo.existsBy({ id: sourceId, userId: user.id, url: normalisedUrl }))
    if (existing && !sameCapture) {
      return NextResponse.json(
        { error: "Déjà dans ta collection.", bookmarkId: existing.id },
        { status: 409 }
      )
    }
  }

  // Past the free plan's limit, nothing new (lib/plan.ts). After the
  // duplicate check: pointing at the plume already there costs nothing.
  const refusal = await plumeRefusal(user)
  if (refusal) return NextResponse.json(refusal.body, { status: refusal.status })

  const bookmark = repo.create({
    userId: user.id,
    url: normalisedUrl,
    title,
    description,
    notes: typeof notes === "string" ? notes : null,
    image,
    video: mediaPath(body.video),
    type: type ?? "link",
    favicon,
    tags,
    collections,
    // Provenance: which bookmark was open when this one was captured.
    sourceBookmarkId: sourceId,
    // Marked « Sensible » from the add form or the capture (lib/nsfw.ts).
    nsfw: body.nsfw === true,
    ...(parseAnalysis(body.analysis) ?? {}),
    ...(parsePlace(body) ?? {}),
    icon: parseIcon(body.icon) ?? null,
  })
  await repo.save(bookmark)

  return NextResponse.json(bookmark, { status: 201 })
}
