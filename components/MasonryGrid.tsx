"use client"

import { useLayoutEffect, useState, useSyncExternalStore } from "react"
import { BookmarkCard } from "./BookmarkCard"
import { EmptyState } from "./EmptyState"
import { PHOTO_MAX_HEIGHT, photoRatio } from "@/lib/card-shape"

interface Tag { id: string; name: string; color: string }
interface Bookmark {
  id: string
  url?: string | null
  title: string
  description?: string | null
  image?: string | null
  favicon?: string | null
  type: string
  createdAt: string
  tags: Tag[]
  imageWidth?: number | null
  imageHeight?: number | null
}

/**
 * Columns by window width, as the Tailwind classes this replaces
 * (columns-1, sm:columns-2, lg:columns-3, xl:columns-4). The window, not the
 * grid: the sidebar takes 240 px from 768 px up, and measuring the grid would
 * drop a column there.
 */
function columnsFor(width: number): number {
  if (width >= 1280) return 4
  if (width >= 1024) return 3
  if (width >= 640) return 2
  return 1
}

function subscribeResize(onChange: () => void) {
  window.addEventListener("resize", onChange)
  return () => window.removeEventListener("resize", onChange)
}

/** Gap between cards, in px (gap-4). */
const GAP = 16

/**
 * Expected height of a card, in px, for a column `width` px wide: its photo
 * box (the same one BookmarkCard reserves) and a rough text block. Only the
 * comparison between columns matters, so rough is enough.
 */
function expectedHeight(b: Bookmark, width: number): number {
  const inner = Math.max(width - 14, 1)
  let h = 14 + 48 // card padding, title and its mono line
  if (b.image) h += Math.min(inner / photoRatio(b.imageWidth, b.imageHeight), PHOTO_MAX_HEIGHT)
  if (b.title.length > inner / 8) h += 20 // a second line of title
  if (b.description) h += 36
  if (b.tags.length) h += 28
  return h
}

/**
 * Each card, in list order, goes to the column that is shortest so far.
 *
 * What matters is that this is prefix-stable: run over a longer list that
 * starts with the same cards, every one of them lands where it was. A page
 * appended by the infinite scroll only extends the columns downwards; nothing
 * already on screen moves. CSS `columns` balanced the whole flow instead, so
 * each new page moved most cards already shown — up to thousands of pixels.
 *
 * Expected heights, not measured ones: placement must not depend on when an
 * image happens to load. The recorded image sizes make the estimate close.
 */
function distribute(bookmarks: Bookmark[], columns: number, width: number): Bookmark[][] {
  const buckets: Bookmark[][] = Array.from({ length: columns }, () => [])
  const heights = new Array<number>(columns).fill(0)
  for (const b of bookmarks) {
    let shortest = 0
    for (let i = 1; i < columns; i++) if (heights[i] < heights[shortest] - 1) shortest = i
    buckets[shortest].push(b)
    heights[shortest] += expectedHeight(b, width) + GAP
  }
  return buckets
}

export function MasonryGrid({
  bookmarks,
  emptyTitle,
  emptyDescription,
}: {
  bookmarks: Bookmark[]
  /** Override the empty copy — "no bookmarks yet" is a lie when a filter is active. */
  emptyTitle?: string
  emptyDescription?: string
}) {
  // The server has no window: it says 4, the browser corrects before painting.
  const columns = useSyncExternalStore(subscribeResize, () => columnsFor(window.innerWidth), () => 4)
  // The column width, for the photo cap in the estimate. Read before paint
  // and on resize; a first guess until then.
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    if (!el) return
    const read = () => setWidth(el.clientWidth)
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])

  if (bookmarks.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />

  const columnWidth = width ? (width - GAP * (columns - 1)) / columns : 240
  // Measured once laid out: rounded so a sub-pixel resize does not re-place every card.
  const buckets = distribute(bookmarks, columns, Math.round(columnWidth / 8) * 8)

  return (
    <div ref={setEl} className="flex items-start gap-4">
      {buckets.map((bucket, i) => (
        <div key={i} className="flex min-w-0 flex-1 flex-col gap-4">
          {bucket.map((b) => (
            <BookmarkCard key={b.id} bookmark={b} />
          ))}
        </div>
      ))}
    </div>
  )
}

