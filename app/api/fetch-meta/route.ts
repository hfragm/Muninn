import { currentUser, unauthorized } from "@/lib/session"
import { fetchMeta } from "@/lib/fetch-meta"
import { BlockedUrlError } from "@/lib/safe-fetch"
import { NextResponse } from "next/server"

export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { url } = await request.json()
  if (!url) return NextResponse.json({ error: "URL required" }, { status: 400 })

  try {
    const meta = await fetchMeta(url)
    return NextResponse.json(meta)
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to fetch"
    return NextResponse.json({ error: msg }, { status: err instanceof BlockedUrlError ? 400 : 422 })
  }
}
