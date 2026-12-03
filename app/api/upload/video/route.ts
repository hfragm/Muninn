import { currentUser, unauthorized } from "@/lib/session"
import { MAX_VIDEO_BYTES, NotAVideo, storeVideo, VideoTooLarge } from "@/lib/media"
import { plumeRefusal } from "@/lib/plan"
import { NextResponse } from "next/server"

/**
 * Store a video sent from the phone app.
 *
 * The body is the raw file (not multipart), streamed straight to disk. This
 * route is left out of proxy.ts's matcher on purpose: the proxy buffers every
 * body it sees in memory (10 MB by default), which a video would blow through.
 * Authentication happens here instead, through auth(), which reads the same
 * cookie or bearer token the proxy would.
 *
 * Returns `{ video }`, a /media/... path to send as `video` on POST /api/bookmarks.
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  // A video file only ever serves a new plume: past the free plan's limit,
  // refused before up to 2 GB are sent for nothing (lib/plan.ts).
  const refusal = await plumeRefusal(user)
  if (refusal) return NextResponse.json(refusal.body, { status: refusal.status })

  const declared = Number(request.headers.get("content-length") ?? "0")
  if (declared > MAX_VIDEO_BYTES) {
    return NextResponse.json({ error: "Vidéo trop lourde (2 Go maximum)" }, { status: 413 })
  }
  if (!request.body) return NextResponse.json({ error: "Envoi vide" }, { status: 400 })

  try {
    const video = await storeVideo(request.body)
    return NextResponse.json({ video }, { status: 201 })
  } catch (e) {
    if (e instanceof VideoTooLarge) return NextResponse.json({ error: "Vidéo trop lourde (2 Go maximum)" }, { status: 413 })
    if (e instanceof NotAVideo) return NextResponse.json({ error: "Ce fichier n'est pas une vidéo prise en charge" }, { status: 415 })
    console.error("[upload/video]", e)
    return NextResponse.json({ error: "Stockage impossible" }, { status: 500 })
  }
}
