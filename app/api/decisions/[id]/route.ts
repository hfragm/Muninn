import { decisionFor } from "@/lib/moderation"
import { currentUser, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/** A moderation decision about my content or account: what, why, and whether I may still contest it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const { id } = await params
  const decision = await decisionFor(me.id, id)
  if (!decision) return NextResponse.json({ error: "Introuvable." }, { status: 404 })
  return NextResponse.json(decision)
}
