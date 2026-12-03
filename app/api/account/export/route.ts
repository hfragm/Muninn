import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { LensEntity } from "@/lib/entities/lens.entity"
import { ListEntity, ListItemEntity } from "@/lib/entities/list.entity"
import { TagEntity } from "@/lib/entities/tag.entity"
import { UserEntity } from "@/lib/entities/user.entity"
import { WallProgramEntity } from "@/lib/entities/wall-program.entity"
import { currentUser, unauthorized } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { hiddenBookmarkIds, listSensitiveSites, resolveNsfwView } from "@/lib/nsfw"
import { In } from "typeorm"
import { NextResponse } from "next/server"

/**
 * Everything the account holds, as one JSON file to download: the right to
 * take your data with you. Images and videos are listed by address; they
 * stay downloadable from there.
 *
 * Sensitive content follows the account's view like every other route
 * (lib/nsfw.ts): in clear only when it is shown (« Visible », within the
 * unlock window when the account has one), otherwise left out (the
 * plumes, the NSFW tags and collections) and counted in `nsfwOmitted`, so
 * the file says what it does not hold. A download from a session left open
 * is not a way around the gate.
 */
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const db = await getDB()
  const mine = { where: { userId: user.id } }

  const [account, bookmarks, collections, tags, lists, lenses, wallPrograms, settings] = await Promise.all([
    db.getRepository(UserEntity).findOne({ where: { id: user.id } }),
    db.getRepository(BookmarkEntity).find({ ...mine, relations: { tags: true, collections: true }, order: { createdAt: "ASC" } }),
    db.getRepository(CollectionEntity).find(mine),
    db.getRepository(TagEntity).find(mine),
    db.getRepository(ListEntity).find(mine),
    db.getRepository(LensEntity).find(mine),
    db.getRepository(WallProgramEntity).find(mine),
    getSettings(user.id),
  ])
  // The stored setting decides (a download link carries no ?nsfw); not
  // shown, the sensitive rows stay out of the file.
  const shown = (await resolveNsfwView(user.id, new URL(request.url).searchParams)) === "show"
  const hidden = shown ? new Set<string>() : await hiddenBookmarkIds(user.id)
  const keptBookmarks = bookmarks.filter((b) => !hidden.has(b.id))
  const keptTags = shown ? tags : tags.filter((t) => !t.nsfw)
  const keptCollections = shown ? collections : collections.filter((c) => !c.nsfw)
  const secretTags = new Set(tags.filter((t) => !shown && t.nsfw).map((t) => t.name))
  const secretCollections = new Set(collections.filter((c) => !shown && c.nsfw).map((c) => c.id))
  const unnamed = (r: { includeTags?: string[]; excludeTags?: string[]; includeCollections?: string[]; excludeCollections?: string[] }) => ({
    ...(r.includeTags ? { includeTags: r.includeTags.filter((n) => !secretTags.has(n)) } : {}),
    ...(r.excludeTags ? { excludeTags: r.excludeTags.filter((n) => !secretTags.has(n)) } : {}),
    ...(r.includeCollections ? { includeCollections: r.includeCollections.filter((id) => !secretCollections.has(id)) } : {}),
    ...(r.excludeCollections ? { excludeCollections: r.excludeCollections.filter((id) => !secretCollections.has(id)) } : {}),
  })
  const items = lists.length ? await db.getRepository(ListItemEntity).find({ where: { listId: In(lists.map((l) => l.id)) } }) : []

  const strip = <T extends { userId?: string | null }>(rows: T[]) => rows.map(({ userId: _owner, ...rest }) => rest)
  const payload = {
    format: "muninn-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    account: account && {
      email: account.email,
      username: account.username,
      displayName: account.displayName ?? null,
      bio: account.bio ?? null,
      avatar: account.avatar ?? null,
      profileVisibility: account.profileVisibility,
      createdAt: account.createdAt,
    },
    settings: { nsfwEnabled: settings.nsfwEnabled, activeLensId: settings.activeLensId, wallCollectionId: settings.wallCollectionId },
    nsfwOmitted: shown
      ? null
      : {
          bookmarks: bookmarks.length - keptBookmarks.length,
          tags: tags.length - keptTags.length,
          collections: collections.length - keptCollections.length,
          sites: (await listSensitiveSites(user.id)).length,
          note: "Contenu sensible masqué : passe en « Visible » pour l'inclure dans l'export.",
        },
    bookmarks: strip(keptBookmarks).map((b) => ({
      ...b,
      tags: b.tags.filter((t) => shown || !t.nsfw).map((t) => t.name),
      collections: b.collections.filter((c) => shown || !c.nsfw).map((c) => c.id),
    })),
    collections: strip(keptCollections),
    tags: strip(keptTags),
    lists: strip(lists).map((l) => ({ ...l, items: items.filter((i) => i.listId === l.id && !hidden.has(i.bookmarkId)).map(({ listId: _l, ...i }) => i) })),
    // Lenses and wall programmes name tags and collections: a sensitive one
    // left out of the file is left out of their rules too.
    lenses: strip(lenses).map((l) => ({ ...l, ...unnamed(l) })),
    wallPrograms: strip(wallPrograms).map((w) => ({ ...w, ...unnamed(w) })),
    // The sensitive sites name what is private as surely as a tag does.
    nsfwSites: shown ? await listSensitiveSites(user.id) : [],
  }

  const day = new Date().toISOString().slice(0, 10)
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="muninn-${account?.username ?? "export"}-${day}.json"`,
    },
  })
}
