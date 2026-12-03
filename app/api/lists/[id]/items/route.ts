import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { ListItemEntity } from "@/lib/entities/list.entity"
import { canEdit, listAccess } from "@/lib/social"
import { excludeNsfw, resolveNsfwView, sensitiveIds, veilBookmarks } from "@/lib/nsfw"
import { In } from "typeorm"
import { NextResponse } from "next/server"
import { notifyListActivity } from "@/lib/notifications"

/**
 * A list's entries: each bookmark (with tags and collections) plus `done`,
 * `doneAt` and `addedAt`. To-do first, newest added first; then done, most
 * recently done first. Hidden NSFW bookmarks are left out.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const { searchParams } = new URL(request.url)
  const db = await getDB()
  const access = await listAccess(user.id, id)
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const qb = db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .innerJoin("ListItem", "li", "li.bookmarkId = b.id AND li.listId = :listId", { listId: id })
    .addSelect(["li.done", "li.doneAt", "li.createdAt"])
    .leftJoinAndSelect("b.tags", "tag")
    .leftJoinAndSelect("b.collections", "col")
  const view = await resolveNsfwView(user.id, searchParams)
  if (view === "hide") excludeNsfw(qb, "b", user.id)

  // Raw rows carry the entry's state; there is one per tag/collection join, so
  // index them by bookmark id.
  const { entities, raw } = await qb.getRawAndEntities()
  const state = new Map<string, { done: boolean; doneAt: Date | null; addedAt: Date }>()
  for (const r of raw) state.set(r.b_id, { done: r.li_done, doneAt: r.li_doneAt, addedAt: r.li_createdAt })

  // Someone else's plume in a shared list: no tags or collections (theirs,
  // private), but a « nsfw » flag so the phone can still veil it.
  const sensitive = await sensitiveIds(entities.map((b) => b.id), user.id)
  const items = entities
    .map((b) => {
      const mine = b.userId === user.id
      const { userId: _owner, ...rest } = b
      return {
        ...rest,
        ...(mine ? {} : { tags: [], collections: [], notes: null, latitude: null, longitude: null, place: null, readOnly: true }),
        nsfw: sensitive.has(b.id),
        ...state.get(b.id)!,
      }
    })
    .sort((a, z) =>
      a.done !== z.done
        ? Number(a.done) - Number(z.done)
        : a.done
          ? new Date(z.doneAt ?? 0).getTime() - new Date(a.doneAt ?? 0).getTime()
          : new Date(z.addedAt).getTime() - new Date(a.addedAt).getTime()
    )
  return NextResponse.json(await veilBookmarks(items, view, user.id))
}

/** Add bookmarks: `{ bookmarkIds: [...] }`. Ones already in the list are left as they are. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const { bookmarkIds } = await request.json()
  if (!Array.isArray(bookmarkIds) || !bookmarkIds.every((b) => typeof b === "string")) {
    return NextResponse.json({ error: "bookmarkIds required" }, { status: 400 })
  }
  const db = await getDB()
  const access = await listAccess(user.id, id)
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!canEdit(access.role)) return NextResponse.json({ error: "Cette liste t'est partagée en lecture seule." }, { status: 403 })

  // Only real bookmarks, so an entry never points at nothing.
  const existing = await db.getRepository(BookmarkEntity).find({ where: { id: In(bookmarkIds), userId: user.id }, select: { id: true } })
  if (existing.length) {
    const result = await db
      .createQueryBuilder()
      .insert()
      .into(ListItemEntity)
      .values(existing.map((b) => ({ listId: id, bookmarkId: b.id, addedById: user.id })))
      .orIgnore()
      .execute()
    // ON CONFLICT DO NOTHING returns only the rows it inserted: the ones
    // already in the list are not news.
    const inserted = Array.isArray(result.raw) ? result.raw.length : existing.length
    await notifyListActivity(id, user.id, "added", inserted)
  }
  return NextResponse.json({ added: existing.length }, { status: 201 })
}

/**
 * Take entries out of the list; the bookmarks themselves are kept.
 *   `?done=1`: every entry already done.
 *   `{ bookmarkIds: [...] }`: those entries (the selection, « Tout sélectionner »).
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id } = await params
  const doneOnly = new URL(request.url).searchParams.get("done") === "1"
  const body = doneOnly ? null : await request.json().catch(() => null)
  const ids: string[] | null = Array.isArray(body?.bookmarkIds) ? body.bookmarkIds.filter((b: unknown) => typeof b === "string") : null
  if (!doneOnly && !ids) {
    return NextResponse.json({ error: "?done=1 or { bookmarkIds }" }, { status: 400 })
  }
  const db = await getDB()
  const access = await listAccess(user.id, id)
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!canEdit(access.role)) return NextResponse.json({ error: "Cette liste t'est partagée en lecture seule." }, { status: 403 })
  const repo = db.getRepository(ListItemEntity)
  const result = doneOnly
    ? await repo.delete({ listId: id, done: true })
    : ids!.length
      ? await repo.delete({ listId: id, bookmarkId: In(ids!) })
      : { affected: 0 }
  return NextResponse.json({ removed: result.affected ?? 0 })
}
