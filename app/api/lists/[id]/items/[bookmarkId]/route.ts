import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { ListItemEntity } from "@/lib/entities/list.entity"
import { canEdit, listAccess } from "@/lib/social"
import { NextResponse } from "next/server"
import { notifyListActivity } from "@/lib/notifications"

type Params = { params: Promise<{ id: string; bookmarkId: string }> }

/** Check or uncheck an entry: `{ done: boolean }`. Checking stamps the date. */
export async function PATCH(request: Request, { params }: Params) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id, bookmarkId } = await params
  const { done } = await request.json()
  if (typeof done !== "boolean") return NextResponse.json({ error: "done must be a boolean" }, { status: 400 })

  const db = await getDB()
  const access = await listAccess(user.id, id)
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!canEdit(access.role)) return NextResponse.json({ error: "Cette liste t'est partagée en lecture seule." }, { status: 403 })
  const repo = db.getRepository(ListItemEntity)
  const item = await repo.findOne({ where: { listId: id, bookmarkId } })
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const checking = done && !item.done
  item.done = done
  item.doneAt = done ? new Date() : null
  await repo.save(item)
  if (checking) await notifyListActivity(id, user.id, "checked")
  return NextResponse.json(item)
}

/** Take a bookmark out of the list. The bookmark itself is kept. */
export async function DELETE(_request: Request, { params }: Params) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { id, bookmarkId } = await params
  const db = await getDB()
  const access = await listAccess(user.id, id)
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!canEdit(access.role)) return NextResponse.json({ error: "Cette liste t'est partagée en lecture seule." }, { status: 403 })
  await db.getRepository(ListItemEntity).delete({ listId: id, bookmarkId })
  return NextResponse.json({ success: true })
}
