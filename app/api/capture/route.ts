import { getDB } from "@/lib/db"
import { BookmarkEntity, type Bookmark } from "@/lib/entities/bookmark.entity"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { TagEntity } from "@/lib/entities/tag.entity"
import { ListEntity, ListItemEntity } from "@/lib/entities/list.entity"
import { copyLinkedVideo, persistAndAnalyzeImage, persistImage } from "@/lib/fetch-meta"
import { assertPublicUrl, isSafeFetchError } from "@/lib/safe-fetch"
import { isStoredImage } from "@/lib/storage"
import { canEdit, listAccess, publicUser, sharedWith } from "@/lib/social"
import { notifyListActivity } from "@/lib/notifications"
import { resolveNsfwView, sensitiveIds, VEILED_TITLE } from "@/lib/nsfw"
import { nextColor } from "@/lib/utils"
import { storeImageBytes } from "@/lib/capture-image"
import { plumeRefusal } from "@/lib/plan"
import type { ImageAnalysis } from "@/lib/image-analysis"
import {
  captureCaller,
  httpUrl,
  MAX_BODY_BYTES,
  MAX_FILES,
  parsePayload,
  PayloadError,
  preflight,
  readBody,
  reply,
  type CapturePayload,
} from "@/lib/capture"
import { In, type DataSource } from "typeorm"
import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

/**
 * Save what a browser read on a page: the /capture window (bookmarklet) and
 * the browser extension.
 *
 * The point is that the server never reads the page. A shop behind Cloudflare
 * answers the server 403 and the browser 200, so the browser sends what it
 * saw — link, title, description, the images it found — and, for an image the
 * server cannot download, its bytes.
 *
 *   GET  ?url=…  what the capture window needs: collections, tags, the lists
 *                this account can add to, and the plume already holding that
 *                link, if any.
 *   POST         JSON, or multipart/form-data with a `payload` field (the same
 *                JSON) and one field per image file. One plume per image, the
 *                first the source of the others, as the « Nouvelle plume »
 *                window does. `videos` ({ url, poster?, posterFile? }): video
 *                files the browser played on the page, copied here by
 *                address (copyLinkedVideo: safeFetch, 2 GB, ten minutes) —
 *                never their bytes through this route — one video plume
 *                each, after the images. A video that cannot be copied stays
 *                a link plume with its poster; `videoNotices` says why. 409 + `bookmarkId` when the link is already a
 *                plume — or, with `addExistingToLists`, that plume goes into
 *                the chosen lists.
 *   OPTIONS      the extension's CORS preflight (see lib/capture.ts).
 *
 * Every lookup is filtered on the caller's account: a collection, tag or list
 * id that is not theirs to use is refused, never silently dropped, and a
 * duplicate is only ever looked for among their own plumes.
 */

/** Whether a host name (or IP literal) means anything to this server's resolver. */
async function resolves(hostname: string): Promise<boolean> {
  const host = hostname.replace(/^\[|\]$/g, "")
  if (isIP(host)) return true
  try {
    return (await lookup(host, { all: true })).length > 0
  } catch {
    return false
  }
}

export function OPTIONS(request: Request) {
  return preflight(request)
}

async function existingPlume(db: DataSource, userId: string, url: string) {
  return db.getRepository(BookmarkEntity).findOne({
    where: { userId, url },
    select: { id: true, title: true },
    order: { createdAt: "ASC" },
  })
}

/** Lists this account may add to: its own, and friends' shared to edit. */
async function editableLists(userId: string) {
  const db = await getDB()
  const [own, shared] = await Promise.all([
    db.getRepository(ListEntity).find({ where: { userId }, order: { position: "ASC", createdAt: "ASC" } }),
    sharedWith(userId),
  ])
  return [
    ...own.map((l) => ({ id: l.id, name: l.name, icon: l.icon ?? null, color: l.color ?? null, owner: null })),
    ...shared
      .filter((s) => canEdit(s.permission))
      .map((s) => ({ id: s.list.id, name: s.list.name, icon: s.list.icon ?? null, color: s.list.color ?? null, owner: publicUser(s.owner) })),
  ]
}

export async function GET(request: Request) {
  const caller = await captureCaller(request)
  if (!caller.ok) return caller.response
  const { user, origin } = caller

  const { searchParams } = new URL(request.url)
  const db = await getDB()
  // Pickers follow the account's NSFW setting, like the rest of the app: a
  // sensitive collection's name is not shown while sensitive content is hidden.
  const view = await resolveNsfwView(user.id, new URLSearchParams())
  const showNsfw = view === "show"
  const [collections, tags, lists] = await Promise.all([
    db.getRepository(CollectionEntity).find({
      where: showNsfw ? { userId: user.id } : { userId: user.id, nsfw: false },
      order: { position: "ASC", createdAt: "ASC" },
    }),
    db.getRepository(TagEntity).find({
      where: showNsfw ? { userId: user.id } : { userId: user.id, nsfw: false },
      order: { name: "ASC" },
    }),
    editableLists(user.id),
  ])

  const url = httpUrl(searchParams.get("url"))
  const found = url ? await existingPlume(db, user.id, url) : null
  // The duplicate is the caller's own plume; a sensitive one is named only when shown.
  const veiled = found && !showNsfw && (await sensitiveIds([found.id])).has(found.id)
  const existing = found ? { id: found.id, title: veiled ? VEILED_TITLE : found.title } : null

  return reply(origin, {
    collections: collections.map((c) => ({ id: c.id, name: c.name, icon: c.icon ?? null })),
    tags: tags.map((t) => ({ id: t.id, name: t.name, color: t.color })),
    lists,
    existing,
  })
}

/** Put plumes into lists already checked as editable. Returns how many entries were new. */
async function addToLists(db: DataSource, userId: string, listIds: string[], bookmarkIds: string[]): Promise<number> {
  let added = 0
  for (const listId of listIds) {
    const result = await db
      .createQueryBuilder()
      .insert()
      .into(ListItemEntity)
      .values(bookmarkIds.map((bookmarkId) => ({ listId, bookmarkId, addedById: userId })))
      .orIgnore()
      .execute()
    const inserted = Array.isArray(result.raw) ? result.raw.length : bookmarkIds.length
    added += inserted
    await notifyListActivity(listId, userId, "added", inserted)
  }
  return added
}

/** Read a JSON or multipart body into the payload and its files. */
async function readCapture(request: Request): Promise<{ payload: CapturePayload; files: Map<string, Buffer> }> {
  // Lower-cased for the test only: the multipart boundary is case-sensitive,
  // and a browser's (----WebKitFormBoundaryAbC…) no longer matches once folded.
  const contentType = request.headers.get("content-type") ?? ""
  const type = contentType.toLowerCase()
  const raw = await readBody(request, MAX_BODY_BYTES)
  const files = new Map<string, Buffer>()

  if (type.startsWith("multipart/form-data")) {
    let form: FormData
    try {
      form = await new Response(new Uint8Array(raw), { headers: { "content-type": contentType } }).formData()
    } catch {
      throw new PayloadError("Envoi illisible")
    }
    let json: unknown = null
    for (const [name, value] of form.entries()) {
      if (name === "payload") {
        if (typeof value !== "string") throw new PayloadError("payload : texte JSON attendu")
        try {
          json = JSON.parse(value)
        } catch {
          throw new PayloadError("payload : JSON illisible")
        }
      } else if (typeof value !== "string") {
        if (files.size >= MAX_FILES) throw new PayloadError(`Au plus ${MAX_FILES} fichiers par capture`)
        files.set(name, Buffer.from(await value.arrayBuffer()))
      }
    }
    return { payload: parsePayload(json, new Set(files.keys())), files }
  }

  if (raw.byteLength > 256 * 1024) throw new PayloadError("Envoi trop lourd", 413)
  let json: unknown
  try {
    json = JSON.parse(raw.toString("utf8"))
  } catch {
    throw new PayloadError("JSON illisible")
  }
  return { payload: parsePayload(json, new Set()), files }
}

export async function POST(request: Request) {
  const caller = await captureCaller(request)
  if (!caller.ok) return caller.response
  const { user, origin } = caller

  let payload: CapturePayload
  let files: Map<string, Buffer>
  try {
    ;({ payload, files } = await readCapture(request))
  } catch (err) {
    if (err instanceof PayloadError) return reply(origin, { error: err.message }, err.status)
    throw err
  }

  const db = await getDB()

  // Everything the caller names must be theirs to use, checked before anything is written.
  const [collections, knownTags] = await Promise.all([
    payload.collectionIds.length
      ? db.getRepository(CollectionEntity).findBy({ id: In(payload.collectionIds), userId: user.id })
      : [],
    payload.tagIds.length ? db.getRepository(TagEntity).findBy({ id: In(payload.tagIds), userId: user.id }) : [],
  ])
  if (collections.length !== payload.collectionIds.length) {
    return reply(origin, { error: "Collection introuvable dans ton compte" }, 400)
  }
  if (knownTags.length !== payload.tagIds.length) {
    return reply(origin, { error: "Tag introuvable dans ton compte" }, 400)
  }
  for (const listId of payload.listIds) {
    const access = await listAccess(user.id, listId)
    if (!access || !canEdit(access.role)) {
      return reply(origin, { error: "Liste introuvable ou en lecture seule" }, 400)
    }
  }

  // The same link already in this account: say which plume, or file it in the lists asked for.
  const existing = await existingPlume(db, user.id, payload.url)
  if (existing) {
    if (payload.addExistingToLists && payload.listIds.length) {
      const added = await addToLists(db, user.id, payload.listIds, [existing.id])
      return reply(origin, { duplicate: true, bookmarkId: existing.id, addedToLists: added })
    }
    return reply(origin, { error: "Déjà dans ta collection.", bookmarkId: existing.id }, 409)
  }

  // Past the free plan's limit, nothing new (lib/plan.ts): checked before
  // anything is downloaded. One plume per image and per video, at least one.
  const refusal = await plumeRefusal(user, Math.max(1, payload.images.length + payload.videos.length))
  if (refusal) return reply(origin, refusal.body, refusal.status)

  // Addresses the server would download: public ones only, said plainly
  // rather than quietly saving a plume without its picture. A name the server
  // cannot resolve at all is not refused: it will not be downloaded either,
  // and the plume keeps the address as the browser saw it.
  for (const image of payload.images) {
    if (!image.url || image.file || (await isStoredImage(image.url))) continue
    try {
      await assertPublicUrl(image.url)
    } catch (err) {
      if (!isSafeFetchError(err)) throw err
      if (await resolves(new URL(image.url).hostname)) return reply(origin, { error: `Image refusée : ${err.message}` }, 400)
    }
  }
  // A video is only ever kept as our copy: an internal address is refused, whatever it resolves to.
  for (const video of payload.videos) {
    for (const address of [video.url, video.posterFile ? null : video.poster]) {
      if (!address || (await isStoredImage(address))) continue
      try {
        await assertPublicUrl(address)
      } catch (err) {
        if (!isSafeFetchError(err)) throw err
        if (address === video.url || (await resolves(new URL(address).hostname))) {
          return reply(origin, { error: `Vidéo refusée : ${err.message}` }, 400)
        }
      }
    }
  }

  // Images: the bytes the browser sent first; otherwise the server downloads
  // the address; and when even that fails (the site refuses us), the plume
  // keeps the remote address so it still shows something.
  const stored: { image: string | null; analysis: ImageAnalysis | null; remote: boolean }[] = []
  for (const image of payload.images) {
    if (image.file) {
      const result = await storeImageBytes(files.get(image.file)!)
      if (result.ok) {
        stored.push({ image: result.image, analysis: result.analysis, remote: false })
        continue
      }
      if (!image.url) return reply(origin, { error: result.error }, result.status)
    }
    const { url, analysis } = await persistAndAnalyzeImage(image.url!, payload.url)
    stored.push({ image: url, analysis, remote: url === image.url && !(await isStoredImage(url)) })
  }
  if (stored.length === 0 && payload.videos.length === 0) stored.push({ image: null, analysis: null, remote: false })

  // Videos: the file copied by address, its poster from the bytes the browser
  // sent, else from its address. Not copied, the plume is a link with its poster.
  const videos: { video: string | null; image: string | null; analysis: ImageAnalysis | null }[] = []
  const videoNotices: string[] = []
  for (const v of payload.videos) {
    const copied = await copyLinkedVideo(v.url, payload.url)
    if (copied.notice && !videoNotices.includes(copied.notice)) videoNotices.push(copied.notice)
    let image: string | null = null
    let analysis: ImageAnalysis | null = null
    if (v.posterFile) {
      const result = await storeImageBytes(files.get(v.posterFile)!)
      if (result.ok) ({ image, analysis } = result)
    }
    if (!image && v.poster) {
      const persisted = await persistAndAnalyzeImage(v.poster, payload.url)
      if (persisted.url !== v.poster || (await isStoredImage(persisted.url))) ({ url: image, analysis } = persisted)
    }
    videos.push({ video: copied.video, image, analysis })
  }

  // Tags named by the extension: the account's own, created when missing.
  const tagRepo = db.getRepository(TagEntity)
  const tags = [...knownTags]
  if (payload.tags.length) {
    const colors = (await tagRepo.find({ where: { userId: user.id }, select: { color: true } })).map((t) => t.color)
    for (const name of payload.tags) {
      if (tags.some((t) => t.name === name)) continue
      let tag = await tagRepo.findOne({ where: { userId: user.id, name } })
      if (!tag) {
        const color = nextColor(colors)
        colors.push(color)
        tag = await tagRepo.save(tagRepo.create({ userId: user.id, name, color }))
      }
      tags.push(tag)
    }
  }

  // The site's icon, mirrored like fetchMeta does; Google's address if that fails.
  const host = new URL(payload.url).hostname
  const faviconSource = `https://www.google.com/s2/favicons?domain=${host}&sz=64`
  const favicon = await persistImage(faviconSource).catch(() => faviconSource)

  const repo = db.getRepository(BookmarkEntity)
  const created: { id: string; title: string; image: string | null; video: string | null }[] = []
  let firstId: string | null = null
  const plumes = [
    ...stored.map((s) => ({ image: s.image, analysis: s.analysis, video: null as string | null })),
    ...videos,
  ]
  for (const s of plumes) {
    const bookmark: Bookmark = repo.create({
      userId: user.id,
      url: payload.url,
      title: payload.title,
      description: payload.description,
      image: s.image,
      video: s.video,
      type: s.video ? "video" : "link",
      favicon,
      tags,
      collections,
      sourceBookmarkId: firstId,
      nsfw: payload.nsfw,
      ...(s.analysis ?? {}),
    })
    await repo.save(bookmark)
    firstId ??= bookmark.id
    created.push({ id: bookmark.id, title: bookmark.title, image: bookmark.image ?? null, video: bookmark.video ?? null })
  }

  const addedToLists = payload.listIds.length
    ? await addToLists(db, user.id, payload.listIds, created.map((c) => c.id))
    : 0

  return reply(
    origin,
    {
      bookmarkId: firstId,
      bookmarks: created,
      // Images left on the remote site, because neither the browser nor the server could fetch them.
      remoteImages: stored.filter((s) => s.remote).length,
      // Why a video was kept as a link only (too large, too slow, not a video).
      videoNotices,
      addedToLists,
    },
    201
  )
}
