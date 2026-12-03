import { currentUser, unauthorized } from "@/lib/session"
import { copyLinkedVideo } from "@/lib/fetch-meta"
import { plumeRefusal } from "@/lib/plan"
import { assertPublicUrl, isSafeFetchError } from "@/lib/safe-fetch"
import { NextResponse } from "next/server"

/**
 * Copy one video chosen among those found on a page.
 *
 * /api/fetch-meta lists a page's video files (`videos`) without downloading
 * any; this is the second half, run once per video the person keeps, as
 * /api/fetch-meta/image is for images. The copy is the one a direct video
 * link gets: safeFetch, the 2 GB limit, a ten-minute deadline.
 *
 * Body: `{ url, referer? }` (referer: the page, which some hosts require).
 * Answers `{ video: "/media/…", notice: null }`, or `{ video: null, notice }`
 * when the file could not be copied (too large, too slow, not a video): the
 * plume is then saved as a link and the notice shown. 400 for an address that
 * is not public http(s).
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  // Copied only for a new plume: past the free plan's limit, not copied (lib/plan.ts).
  const refusal = await plumeRefusal(user)
  if (refusal) return NextResponse.json(refusal.body, { status: refusal.status })

  const { url, referer } = await request.json().catch(() => ({}))
  if (typeof url !== "string" || !url) return NextResponse.json({ error: "url required" }, { status: 400 })

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return NextResponse.json({ error: "url is not valid" }, { status: 400 })
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return NextResponse.json({ error: `refusing ${parsed.protocol} URL` }, { status: 400 })
  }
  // Said plainly before anything is dialled; safeFetch checks again at each hop.
  try {
    await assertPublicUrl(parsed)
  } catch (err) {
    if (isSafeFetchError(err)) return NextResponse.json({ error: err.message }, { status: 400 })
    throw err
  }

  const page = typeof referer === "string" && /^https?:\/\//i.test(referer) ? referer : undefined
  return NextResponse.json(await copyLinkedVideo(parsed, page))
}
