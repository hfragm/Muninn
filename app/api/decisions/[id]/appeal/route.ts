import { appeal } from "@/lib/moderation"
import { currentUser, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/** Contest a decision about my content: `{ message }`. Once per decision; the case goes back to the moderators. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const { status, body: answer } = await appeal(me.id, id, body?.message)
  return NextResponse.json(answer, { status })
}
