import { currentUser, unauthorized } from "@/lib/session"
import { persistAndAnalyzeImage } from "@/lib/fetch-meta"
import { assertPublicUrl, isSafeFetchError } from "@/lib/safe-fetch"
import { isStoredImage } from "@/lib/storage"
import { NextResponse } from "next/server"

/**
 * Store one image chosen from the candidate list, and fingerprint it.
 *
 * /api/fetch-meta returns candidates as their original remote URLs without
 * downloading any of them — a gallery page can carry dozens, and storing them
 * all to populate a chooser would cost far more than it saves. This is the
 * second half: it runs once per image the user actually keeps.
 */
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { url, referer } = await request.json()
  if (typeof url !== "string" || !url) {
    return NextResponse.json({ error: "url required" }, { status: 400 })
  }

  // This fetches a URL of the caller's choosing, so restrict the scheme. The
  // caller is authenticated and single-user, but there's no reason to let a
  // typo turn into a file:// read.
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return NextResponse.json({ error: "url is not valid" }, { status: 400 })
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return NextResponse.json({ error: `refusing ${parsed.protocol} URL` }, { status: 400 })
  }

  // Say why an internal address is refused, instead of a vague « inaccessible ».
  if (!(await isStoredImage(url))) {
    try {
      await assertPublicUrl(parsed)
    } catch (err) {
      if (isSafeFetchError(err)) return NextResponse.json({ error: err.message }, { status: 400 })
      throw err
    }
  }

  const { url: stored, analysis } = await persistAndAnalyzeImage(
    url,
    typeof referer === "string" ? referer : undefined
  )

  // A returned URL identical to the input means the download or upload failed
  // and we'd be storing a hotlink. Say so instead of pretending it worked.
  if (stored === url && !url.startsWith("/uploads/")) {
    return NextResponse.json(
      { error: "Image inaccessible : elle n'a pas pu être téléchargée", image: url },
      { status: 422 }
    )
  }

  return NextResponse.json({ image: stored, analysis })
}
