import { moderationLog, moderationQueue } from "@/lib/moderation"
import { currentUser, forbidden, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

/**
 * Administrators only. The open cases (reports and appeals grouped by
 * target, with a preview: sensitive content veiled until /reveal), or with
 * `?view=log` the journal of decisions.
 */
export async function GET(request: Request) {
  const me = await currentUser()
  if (!me) return unauthorized()
  if (me.role !== "admin") return forbidden()
  const view = new URL(request.url).searchParams.get("view")
  if (view === "log") return NextResponse.json(await moderationLog())
  return NextResponse.json(await moderationQueue())
}
