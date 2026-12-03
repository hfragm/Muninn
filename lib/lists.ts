import type { DataSource } from "typeorm"
import { BookmarkEntity } from "./entities/bookmark.entity"
import { ListItemEntity } from "./entities/list.entity"
import { excludeNsfw } from "./nsfw"

/**
 * Per-list counts of entries to do and done (shared lists included: their
 * entries may be other people's bookmarks), over the bookmarks the caller may
 * see: hidden NSFW bookmarks don't count, or a list would advertise entries
 * you can't open.
 */
export async function listCounts(db: DataSource, listIds: string[], includeNsfw: boolean, viewerId?: string) {
  if (!listIds.length) return new Map<string, { todo: number; done: number }>()
  const qb = db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .innerJoin("ListItem", "li", "li.bookmarkId = b.id")
    .where("li.listId IN (:...listIds)", { listIds })
    .select("li.listId", "listId")
    .addSelect("li.done", "done")
    .addSelect("COUNT(DISTINCT b.id)", "count")
    .groupBy("li.listId")
    .addGroupBy("li.done")
  if (!includeNsfw) excludeNsfw(qb, "b", viewerId)
  const rows = await qb.getRawMany<{ listId: string; done: boolean; count: string }>()
  const counts = new Map<string, { todo: number; done: number }>()
  for (const r of rows) {
    const c = counts.get(r.listId) ?? { todo: 0, done: 0 }
    if (r.done) c.done = Number(r.count)
    else c.todo = Number(r.count)
    counts.set(r.listId, c)
  }
  return counts
}

/** The lists a bookmark is in, with its done state in each. */
export async function membership(db: DataSource, bookmarkId: string) {
  const rows = await db.getRepository(ListItemEntity).find({ where: { bookmarkId } })
  return new Map(rows.map((r) => [r.listId, { done: r.done, doneAt: r.doneAt ?? null }]))
}
