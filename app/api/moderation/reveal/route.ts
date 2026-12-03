import { isAdult } from "@/lib/accounts"
import { preview } from "@/lib/moderation"
import { currentUser, forbidden, unauthorized } from "@/lib/session"
import { NextResponse } from "next/server"

const TYPES = new Set(["share", "list", "profile", "account"])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A reported target in clear, for an administrator who chose to see it
 * (`?targetType=&targetId=`), after the warning on the moderation page.
 * Never part of the queue itself, so nothing sensitive reaches a screen
 * nobody asked for. The administrator must have confirmed being an adult.
 */
export async function GET(request: Request) {
  const me = await currentUser()
  if (!me) return unauthorized()
  if (me.role !== "admin") return forbidden()
  if (!(await isAdult(me.id))) return NextResponse.json({ error: "Confirme d'abord ta majorité (avertissement 18+)." }, { status: 403 })
  const params = new URL(request.url).searchParams
  const type = params.get("targetType") ?? ""
  const id = params.get("targetId") ?? ""
  if (!TYPES.has(type) || !UUID.test(id)) return NextResponse.json({ error: "Cible inconnue." }, { status: 400 })
  const answer = await preview(type as "share" | "list" | "profile" | "account", id, { reveal: true })
  return NextResponse.json(answer, { headers: { "Cache-Control": "private, no-store" } })
}
