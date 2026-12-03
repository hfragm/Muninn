import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { ListEntity } from "@/lib/entities/list.entity"
import { listCounts, membership } from "@/lib/lists"
import { resolveIncludeNsfw } from "@/lib/nsfw"
import { ListShareEntity } from "@/lib/entities/social.entity"
import { publicUser, sharedWith } from "@/lib/social"
import { In } from "typeorm"
import { parseIcon } from "@/lib/icons"
import { parseTone } from "@/lib/list-tones"
import { NextResponse } from "next/server"

/**
 * Every list, in order, with how many entries are to do and done: mine,
 * then those friends share with me (`role` read or edit, `owner`).
 * `?bookmark=<id>` adds `contains` / `done` for that bookmark, so a screen can
 * show which lists it is in.
 */
export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { searchParams } = new URL(request.url)
  const db = await getDB()
  const [own, shared] = await Promise.all([
    db.getRepository(ListEntity).find({ where: { userId: user.id }, order: { position: "ASC", createdAt: "ASC" } }),
    sharedWith(user.id),
  ])
  const all = [...own, ...shared.map((s) => s.list)]
  const counts = await listCounts(db, all.map((l) => l.id), await resolveIncludeNsfw(user.id, searchParams), user.id)
  const bookmarkId = searchParams.get("bookmark")
  const member = bookmarkId ? await membership(db, bookmarkId) : null
  // How many friends each of my lists is open to, for the « partagée » badge.
  const shareRows = own.length ? await db.getRepository(ListShareEntity).find({ where: { listId: In(own.map((l) => l.id)) } }) : []

  const row = (l: (typeof all)[number], extra: Record<string, unknown>) => ({
    ...l,
    userId: undefined,
    todo: counts.get(l.id)?.todo ?? 0,
    doneCount: counts.get(l.id)?.done ?? 0,
    ...(member ? { contains: member.has(l.id), done: member.get(l.id)?.done ?? false } : {}),
    ...extra,
  })
  // My lists first, in my order, then the ones friends share with me.
  return NextResponse.json([
    ...own.map((l) => row(l, { role: "owner", owner: null, sharedWith: shareRows.filter((s) => s.listId === l.id).length })),
    ...shared.map((s) => row(s.list, { role: s.permission, owner: publicUser(s.owner), sharedWith: 0 })),
  ])
}

/** Create a list. `{ name, icon?, doneLabel? }`; it goes last. */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { name, icon, doneLabel, color } = await request.json()
  if (typeof name !== "string" || !name.trim()) return NextResponse.json({ error: "Name required" }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(ListEntity)
  const last = await repo.find({ where: { userId: user.id }, order: { position: "DESC" }, take: 1 })
  const list = await repo.save(
    repo.create({
      userId: user.id,
      name: name.trim().slice(0, 60),
      // Same icon sets as collections and plumes; anything else is dropped.
      icon: parseIcon(icon) ?? null,
      color: parseTone(color) ?? null,
      doneLabel: typeof doneLabel === "string" && doneLabel.trim() ? doneLabel.trim().slice(0, 30) : "Fait",
      position: (last[0]?.position ?? -1) + 1,
    })
  )
  return NextResponse.json({ ...list, todo: 0, doneCount: 0 }, { status: 201 })
}
