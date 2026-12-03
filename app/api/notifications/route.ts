import { NextResponse } from "next/server"
import { currentUser, unauthorized } from "@/lib/session"
import { listNotifications, markRead, unreadCount } from "@/lib/notifications"

/**
 * The account's notifications, newest first, with the unread count:
 * `{ items, unread }`. `?count=1` answers the count alone (the bell's badge,
 * polled), `{ unread }`. Both carry the NSFW view like any read of plumes
 * (`?nsfw=`): a notification about a sensitive plume is counted and listed
 * only as the reader may see it (lib/notifications.ts).
 */
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const { searchParams } = new URL(request.url)
  const unread = await unreadCount(user.id, searchParams)
  if (searchParams.get("count") === "1") return NextResponse.json({ unread })
  return NextResponse.json({ items: await listNotifications(user.id, searchParams), unread })
}

/** Mark read: `{ ids: [...] }` for those, `{ all: true }` for every one. Answers the new unread count. */
export async function PATCH(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const body = await request.json().catch(() => ({}))
  if (body?.all === true) await markRead(user.id, "all")
  else if (Array.isArray(body?.ids) && body.ids.every((x: unknown) => typeof x === "string")) await markRead(user.id, body.ids)
  else return NextResponse.json({ error: "{ ids } ou { all: true }" }, { status: 400 })
  return NextResponse.json({ unread: await unreadCount(user.id, new URL(request.url).searchParams) })
}
