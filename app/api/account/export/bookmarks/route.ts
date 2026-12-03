import { isAdult } from "@/lib/accounts"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { writeBookmarkFile, type WritableLink } from "@/lib/netscape"
import { excludeNsfw, hiddenBookmarkIds, resolveNsfwView } from "@/lib/nsfw"
import { currentUser, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/**
 * The account's plumes as a bookmark file (Netscape format, lib/netscape.ts),
 * for any browser or bookmark service to import: link, title, date added,
 * tags, notes, collections as folders.
 *
 * Sensitive plumes: `?sensitive=1` includes them, `?sensitive=0` leaves them
 * out, and without the parameter the file follows the current view: shown in
 * clear (« show ») includes them, hidden or veiled does not. A file is clear
 * text by nature, so the veiled view, which shows nothing legible, cannot be
 * kept in it: leaving them out is the safe side. Before the 18+ notice is
 * answered they are left out whatever is asked, as everywhere.
 *
 * Plumes without a web address (notes, photos and videos sent from the
 * phone) have nothing a browser could open: they are left out and counted.
 * The JSON export (/api/account/export) holds everything.
 *
 * `?summary=1` answers the counts instead of the file, for the screen that
 * offers the download.
 */
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { searchParams } = new URL(request.url)
  const adult = await isAdult(user.id)
  const asked = searchParams.get("sensitive")
  const followsView = (await resolveNsfwView(user.id, new URLSearchParams())) === "show"
  const includeSensitive = adult && (asked === "1" ? true : asked === "0" ? false : followsView)

  const db = await getDB()
  const qb = db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .leftJoinAndSelect("b.tags", "tag")
    .leftJoinAndSelect("b.collections", "col")
    .where("b.userId = :userId", { userId: user.id })
    .orderBy("b.createdAt", "ASC")
    .addOrderBy("b.id", "ASC")
  if (!includeSensitive) excludeNsfw(qb, "b")
  const bookmarks = await qb.getMany()

  const total = await db.getRepository(BookmarkEntity).countBy({ userId: user.id })
  const isWeb = (u: string | null | undefined) => !!u && /^https?:\/\//i.test(u.trim())
  const links = bookmarks.filter((b) => isWeb(b.url))

  if (searchParams.get("summary") === "1") {
    const sensitive = adult ? (await hiddenBookmarkIds(user.id)).size : null
    return NextResponse.json({
      total,
      exported: links.length,
      withoutLink: bookmarks.length - links.length,
      // Not counted for an account that has not answered the notice: it
      // would say that some exist.
      sensitive,
      includeSensitive,
      defaultIncludeSensitive: adult && followsView,
      adult,
    })
  }

  const collections = await db.getRepository(CollectionEntity).find({ where: { userId: user.id }, order: { position: "ASC", name: "ASC" } })
  const rank = new Map(collections.map((c, i) => [c.id, i]))
  const writable: WritableLink[] = links.map((b) => ({
    url: b.url!.trim(),
    title: b.title,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
    tags: [...b.tags].sort((x, y) => x.name.localeCompare(y.name, "fr")).map((t) => ({ name: t.name, nsfw: t.nsfw })),
    // The folder is the first collection in the grid's order.
    collections: [...b.collections]
      .sort((x, y) => (rank.get(x.id) ?? 0) - (rank.get(y.id) ?? 0))
      .map((c) => ({ name: c.name, nsfw: c.nsfw })),
    notes: b.notes ?? null,
    description: b.description ?? null,
  }))
  const html = writeBookmarkFile(
    writable,
    collections.map((c) => ({ name: c.name, nsfw: c.nsfw, createdAt: c.createdAt }))
  )
  const day = new Date().toISOString().slice(0, 10)
  return new NextResponse(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-disposition": `attachment; filename="muninn-plumes-${day}.html"`,
      "cache-control": "no-store",
      "x-muninn-exported": String(writable.length),
      "x-muninn-without-link": String(bookmarks.length - links.length),
    },
  })
}
