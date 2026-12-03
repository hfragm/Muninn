import { NextResponse } from "next/server"
import { getDB } from "@/lib/db"

export const dynamic = "force-dynamic"

/**
 * For the container's HEALTHCHECK: 200 when the database answers, 503 when
 * not. Public (see proxy.ts) and says nothing beyond up or down.
 */
export async function GET() {
  try {
    const db = await getDB()
    await db.query("SELECT 1")
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
