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
import { In } from "typeorm"
import { NextResponse } from "next/server"

/**
 * Everything the account holds, as one JSON file to download: the right to
 * take your data with you. Images and videos are listed by address; they
 * stay downloadable from there.
 */
export async function GET() {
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
    bookmarks: strip(bookmarks).map((b) => ({
      ...b,
      tags: b.tags.map((t) => t.name),
      collections: b.collections.map((c) => c.id),
    })),
    collections: strip(collections),
    tags: strip(tags),
    lists: strip(lists).map((l) => ({ ...l, items: items.filter((i) => i.listId === l.id).map(({ listId: _l, ...i }) => i) })),
    lenses: strip(lenses),
    wallPrograms: strip(wallPrograms),
  }

  const day = new Date().toISOString().slice(0, 10)
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="muninn-${account?.username ?? "export"}-${day}.json"`,
    },
  })
}
