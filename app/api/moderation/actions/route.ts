import { applyAction } from "@/lib/moderation"
import { currentUser, forbidden, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/**
 * A moderator's decision (administrators only): `{ targetType, targetId,
 * action: "hide" | "restore" | "warn" | "suspend" | "ban" | "reinstate" |
 * "dismiss", reason, days? }`. The written reasons are required: they are
 * sent to the author. Journaled; closes the open reports on the target.
 */
export async function POST(request: Request) {
  const me = await currentUser()
  if (!me) return unauthorized()
  if (me.role !== "admin") return forbidden()
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 })
  const { status, body: answer } = await applyAction(me, body)
  return NextResponse.json(answer, { status })
}
