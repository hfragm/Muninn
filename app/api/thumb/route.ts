import { NextResponse } from "next/server"
import { currentUser, unauthorized } from "@/lib/session"
import { getThumb, thumbSource } from "@/lib/thumbs"

/**
 * GET /api/thumb?src=<stored image>&w=<width>: a grid thumbnail, as webp (see
 * lib/thumbs.ts). Signed in only: making one costs a decode, and the grid that
 * asks for them is behind the sign-in anyway.
 *
 * It shows nothing the original does not: only our own stored files, which
 * are already served to whoever holds their address. A veiled plume never
 * comes here — its card draws /api/veil, and the veiled JSON does not carry
 * the original's address to ask with.
 */
const HEADERS = {
  // As /uploads (next.config.ts): bytes that came from other sites, inert if opened as a page.
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  "X-Content-Type-Options": "nosniff",
  "Content-Type": "image/webp",
}

export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const params = new URL(request.url).searchParams
  const src = params.get("src") ?? ""
  const width = Number(params.get("w"))
  const source = await thumbSource(src)
  if (!source || !Number.isInteger(width)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const thumb = await getThumb(source, width)
  if (!thumb) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return new NextResponse(new Uint8Array(thumb.bytes), {
    headers: {
      ...HEADERS,
      // Private: it answers a signed-in request. A content-addressed source
      // never changes under its name, so the browser keeps it for good.
      "Cache-Control": thumb.immutable ? "private, max-age=31536000, immutable" : "private, max-age=86400",
    },
  })
}
