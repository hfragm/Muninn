import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { fetchMeta } from "@/lib/fetch-meta"
import { isStoredImage } from "@/lib/storage"
import { NextResponse } from "next/server"

/** Network-bound work — a handful in flight keeps large libraries under the request timeout. */
const CONCURRENCY = 5

export async function POST() {
  const user = await currentUser()
  if (!user) return unauthorized()

  const db = await getDB()
  const repo = db.getRepository(BookmarkEntity)
  const bookmarks = await repo.find({ where: { userId: user.id }, relations: { tags: true, collections: true } })
  const queue = bookmarks.filter((b) => !!b.url)

  let updated = 0
  let failed = 0
  let cursor = 0

  async function worker() {
    while (cursor < queue.length) {
      const bookmark = queue[cursor++]
      try {
        const meta = await fetchMeta(bookmark.url!)
        // Never clear a good value with a failed extraction — a site that
        // temporarily stops serving og:image shouldn't wipe the stored copy.
        //
        // Nor replace an image we already hold (from dev 0e8469f). A page can
        // give several plumes, one per image picked at capture, all with the
        // same link: re-reading the page gave each of them the same og:image,
        // and the pictures chosen by hand were gone. An image in our storage is
        // either that og:image already or one chosen on purpose; only a missing
        // image, or one still hotlinked from the site, is filled in.
        if (meta.image && meta.image !== bookmark.image && !(await isStoredImage(bookmark.image))) {
          bookmark.image = meta.image
          // The colours belonged to the old image: take the new one's, or
          // queue it for the colour analysis.
          Object.assign(bookmark, {
            colorHue: null, colorSat: null, colorLight: null, colorHues: null, dominantColor: null, phash: null,
            imageWidth: null, imageHeight: null,
            colorAttempts: null, colorAttemptedAt: null,
            ...(meta.analysis ?? {}),
          })
        }
        if (meta.favicon) bookmark.favicon = meta.favicon
        // Only overwrite title/description if user left them as the raw URL
        if (!bookmark.title || bookmark.title === bookmark.url) bookmark.title = meta.title
        if (!bookmark.description) bookmark.description = meta.description
        await repo.save(bookmark)
        updated++
      } catch {
        failed++
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker))

  return NextResponse.json({ updated, failed, total: queue.length })
}
