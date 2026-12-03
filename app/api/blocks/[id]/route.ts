import { unblock } from "@/lib/blocks"
import { currentUser, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/** Unblock the account `id`. Nothing that blocking ended comes back. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(await unblock(me.id, id))) return NextResponse.json({ error: "Introuvable." }, { status: 404 })
  return NextResponse.json({ blocked: false })
}
