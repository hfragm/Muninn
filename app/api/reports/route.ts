import { submitReport } from "@/lib/moderation"
import { currentUser, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/**
 * Report something I see: `{ targetType: "share" | "profile" | "list",
 * targetId, reason, details? }`. A profile may be given by handle. Only what
 * the caller really sees can be reported (404 otherwise); once per target
 * (sending again updates it); limited per hour (429). See lib/moderation.ts.
 */
export async function POST(request: Request) {
  const me = await currentUser()
  if (!me) return unauthorized()
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 })
  const { status, body: answer } = await submitReport(me.id, body)
  return NextResponse.json(answer, { status })
}
