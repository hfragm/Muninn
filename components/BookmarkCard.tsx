"use client"

import { motion } from "framer-motion"
import { EyeOff, ExternalLink, Play } from "lucide-react"
import { useNsfw, useReveal } from "@/lib/nsfw-context"
import Link from "next/link"
import { TagBadge } from "./TagBadge"
import { ItemIcon } from "@/components/ItemIcon"
import { shortDate } from "@/lib/dates"
import { useVideoTurn } from "@/lib/video-autoplay"
import { CardVideo } from "./CardVideo"
import { useState } from "react"
import { canThumb, thumbSrcSet, thumbUrl } from "@/lib/thumb-url"
import { PHOTO_MAX_HEIGHT, photoRatio } from "@/lib/card-shape"

interface Tag { id: string; name: string; color: string; nsfw?: boolean }
interface Bookmark {
  id: string
  url?: string | null
  title: string
  description?: string | null
  image?: string | null
  video?: string | null
  favicon?: string | null
  icon?: string | null
  type: string
  createdAt: string
  tags: Tag[]
  collections?: { id: string; nsfw?: boolean }[]
  /** Sensitive, told by the server when the tags that make it so aren't sent. */
  nsfw?: boolean
  /** Redacted by the server in « Voilé »: a placeholder, the real plume is fetched on reveal. */
  veiled?: boolean
  /** Feeds the hover hairline — the one place chrome borrows colour from content. */
  dominantColor?: string | null
  /** Size of `image`, recorded when it was saved: the photo's box is reserved from it. */
  imageWidth?: number | null
  imageHeight?: number | null
}

/**
 * How wide a card's photo is drawn, for the browser to pick a thumbnail from
 * the srcset: the grid's columns (1, then 2 from 640 px, 3 from 1024, 4 from
 * 1280) across what the 240 px sidebar (from 768 px) and the page's 24 px
 * padding leave. Slightly generous: a thumbnail a little too big costs a few
 * kilobytes, one too small looks soft.
 */
const GRID_SIZES =
  "(min-width: 1280px) calc((100vw - 300px) / 4), (min-width: 1024px) calc((100vw - 300px) / 3), (min-width: 768px) calc((100vw - 300px) / 2), (min-width: 640px) calc((100vw - 60px) / 2), calc(100vw - 48px)"

/**
 * What a veiled card draws. The server's placeholder already carries the
 * blurred stand-in (/api/veil?id=…). A plume this tab veils on its own — a tag
 * just marked sensitive, a page that sent it in clear — would otherwise load
 * its real picture under a CSS blur, readable in the network panel and shown
 * sharp for the instant before the style applies: it gets the stand-in too.
 */
function veiledSrc(b: Bookmark): string {
  return b.veiled && b.image ? b.image : `/api/veil?id=${encodeURIComponent(b.id)}`
}

/** French labels for the stored types, as in the app (mobile/src/lib/labels.ts). */
const TYPE_LABEL: Record<string, string> = { link: "Lien", article: "Article", image: "Image", note: "Note", video: "Vidéo" }

/** « exemple.fr · 7 nov », the card's mono line, as in the app. */
function metaLine(b: Bookmark) {
  let host = ""
  try {
    host = b.url ? new URL(b.url).hostname.replace(/^www\./, "") : ""
  } catch {
    host = ""
  }
  const date = shortDate(b.createdAt)
  return [host, date].filter(Boolean).join(" · ")
}

export function BookmarkCard({ bookmark: given }: { bookmark: Bookmark }) {
  const { isVeiled } = useNsfw()
  // « Voilé », as in the app: the image blurred, the title hidden, and a hold
  // to see. The server sends a veiled plume as a placeholder, so holding
  // fetches it in clear; letting go forgets it.
  const { plume: clear, reveal } = useReveal<Bookmark>(given.id)
  const sealed = isVeiled(given)
  const bookmark = clear ?? given
  const veiled = sealed && !clear
  // The pointer is captured while held: the clear plume can be taller than its
  // placeholder, and the card moving under a still finger must not count as
  // letting go.
  const hold = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      reveal(true)
    },
    onPointerUp: () => reveal(false),
    onPointerCancel: () => reveal(false),
    onLostPointerCapture: () => reveal(false),
  }

  // A video plays here, silent and in turn with the others on screen
  // (lib/video-autoplay). Never for a sensitive plume in « Voilé », even
  // while held open: the veil is the rule, the hold a peek at the photo.
  const { key: turn, ref: turnRef, state: turnState } = useVideoTurn(!!bookmark.image && !!bookmark.video && !sealed)
  const [videoShown, setVideoShown] = useState(false)

  // The photo at the size the card draws it (app/api/thumb), not the original
  // of several megabytes. Never for a veiled card: it draws the server's
  // blurred stand-in, and nothing sharper may load. An image the thumbnailer
  // refuses (still on its original site, or unreadable) falls back to itself.
  const [rawFor, setRawFor] = useState<string | null>(null)
  const thumb = !veiled && rawFor !== bookmark.image && canThumb(bookmark.image)

  // Following the outbound link counts as reading it. Fire-and-forget: this must
  // never delay or block opening the target.
  const markOpened = () => {
    fetch(`/api/bookmarks/${bookmark.id}/open`, { method: "POST", keepalive: true }).catch(() => {})
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.18 }}
      style={{ "--card-accent": bookmark.dominantColor ?? "transparent" } as React.CSSProperties}
      // The redesign's card: raised, a 24 px radius, the photo inset with its own radius.
      className="card-accent-bleed group relative rounded-[24px] p-[7px] raised"
    >
      {bookmark.image && (
        <Link
          ref={turnRef}
          href={`/bookmark/${bookmark.id}`}
          className="relative block w-full overflow-hidden rounded-[18px] bg-muninn-muted"
          // The box has its size before a byte of the picture arrives: the
          // picture's own shape (recorded when it was saved), capped at 20rem
          // high as before (w-full: capped, the box keeps the column's width and
          // crops, rather than narrowing). Without it the card was a strip of text that grew
          // when the image decoded, and pushed every card under it.
          style={{ aspectRatio: photoRatio(given.imageWidth, given.imageHeight), maxHeight: PHOTO_MAX_HEIGHT }}
        >
          {/*
            Natural aspect ratio, capped. A fixed height makes every column the
            same and defeats the point of a masonry layout — and at 26rem it made
            the whole grid read as oversized.
          */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={veiled ? veiledSrc(bookmark) : thumb ? thumbUrl(bookmark.image!, 640) : bookmark.image}
            srcSet={thumb ? thumbSrcSet(bookmark.image!) : undefined}
            sizes={thumb ? GRID_SIZES : undefined}
            onError={thumb ? () => setRawFor(bookmark.image ?? null) : undefined}
            alt={veiled ? "Contenu voilé" : bookmark.title}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            style={veiled ? { filter: "blur(24px)", transform: "scale(1.15)" } : undefined}
          />
          {bookmark.video && turnState !== "idle" ? (
            <CardVideo src={bookmark.video} turn={turn} state={turnState} onShown={setVideoShown} />
          ) : null}
          {sealed ? (
            <button
              type="button"
              {...hold}
              onClick={(e) => e.preventDefault()}
              className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 select-none items-center gap-1.5 whitespace-nowrap rounded-full bg-black/55 px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <EyeOff className="h-3.5 w-3.5" />
              Maintenir pour voir
            </button>
          ) : null}
          {/* The type as a clear-glass pill on the photo. */}
          <span className="glass absolute left-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-2xs font-bold text-white">{TYPE_LABEL[bookmark.type] ?? bookmark.type}</span>
          {/* The ▶ fades while the video itself plays, and comes back with the poster. */}
          {bookmark.video && !veiled && (
            <span
              aria-label="Vidéo"
              className={`absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-opacity duration-300 ${videoShown ? "opacity-0" : "opacity-100"}`}
            >
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            </span>
          )}
        </Link>
      )}
      <div className="px-2 pb-2 pt-2.5">
        <div className="flex items-start gap-2">
          {/* The plume's own icon, else its site's favicon. */}
          {veiled ? null : bookmark.icon ? (
            <ItemIcon icon={bookmark.icon} className="mt-0.5 text-base text-muninn-ink" />
          ) : bookmark.favicon ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bookmark.favicon} alt="" className="mt-0.5 h-4 w-4 flex-shrink-0 rounded" />
          ) : null}
          <Link href={`/bookmark/${bookmark.id}`} className="flex-1 min-w-0">
            <h3 className={`line-clamp-2 text-sm font-bold hover:text-muninn-teal ${veiled ? "text-muninn-ink/45" : "text-muninn-ink"}`}>
              {veiled ? "Contenu voilé" : bookmark.title}
            </h3>
            {veiled ? null : <p className="mt-0.5 truncate font-mono text-2xs text-muninn-sub">{metaLine(bookmark)}</p>}
          </Link>
          {bookmark.url && (
            <a
              href={bookmark.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={markOpened}
              className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <ExternalLink className="h-3.5 w-3.5 text-muninn-ink/40 hover:text-muninn-teal" />
            </a>
          )}
        </div>
        {bookmark.description && !veiled && (
          <p className="mt-1.5 line-clamp-2 text-xs text-muninn-sub">{bookmark.description}</p>
        )}
        {bookmark.tags.length > 0 && !veiled && (
          <div className="mt-2 flex flex-wrap gap-1">
            {bookmark.tags.slice(0, 4).map((tag) => (
              <TagBadge key={tag.id} name={tag.name} color={tag.color} />
            ))}
          </div>
        )}
      </div>
    </motion.div>
  )
}
