"use client"

import { LoadError } from "@/components/LoadError"
import { PageHero } from "@/components/PaperHero"
import { TagBadge } from "@/components/TagBadge"
import { fetchJson } from "@/lib/fetch-json"
import { useNsfw } from "@/lib/nsfw-context"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowRight, Calendar, ExternalLink, Loader2, Shuffle } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"

interface Tag { id: string; name: string; color: string }
interface Bookmark {
  id: string; url?: string | null; title: string; description?: string | null
  image?: string | null; favicon?: string | null; createdAt: string; tags: Tag[]
}

export default function DiscoverPage() {
  const [bookmark, setBookmark] = useState<Bookmark | null>(null)
  const [onThisDay, setOnThisDay] = useState<Bookmark[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [key, setKey] = useState(0)
  // The clock read once, as HeroAsides does: Date.now() during render gave the
  // same plume a different age from one render to the next.
  const [now] = useState(() => Date.now())
  const { nsfwParam, isVeiled, ready: nsfwReady } = useNsfw()

  const load = useCallback(
    async (excludeId?: string) => {
      if (!nsfwReady) return
      setLoading(true)
      setFailed(false)
      const params = new URLSearchParams({ nsfw: nsfwParam })
      if (excludeId) params.set("exclude", excludeId)
      // A failed request used to throw before setLoading(false): the spinner turned for ever.
      try {
        const data = await fetchJson<{ bookmark: Bookmark | null; onThisDay?: Bookmark[] }>(
          `/api/bookmarks/discover?${params}`
        )
        setBookmark(data.bookmark)
        setOnThisDay(data.onThisDay ?? [])
        setKey((k) => k + 1)
      } catch {
        setFailed(true)
      } finally {
        setLoading(false)
      }
    },
    [nsfwParam, nsfwReady]
  )

  useEffect(() => { load() }, [load])

  const next = () => load(bookmark?.id)

  // /api/bookmarks/discover already applied the NSFW filter server-side.
  const visibleBookmark = bookmark

  const daysAgo = visibleBookmark
    ? Math.floor((now - new Date(visibleBookmark.createdAt).getTime()) / 86400000)
    : 0

  return (
    <div className="flex h-full flex-col overflow-hidden bg-muninn-paper">
      {/*
        Two panels: the image on the left, unobstructed, and the text on the
        right on plain paper.

        The previous layout laid the text over a full-bleed copy of the image and
        needed bg-muninn-ink/70 + backdrop-blur-sm to stay readable — which meant
        the image was only ever seen dimmed and out of focus. Splitting them lets
        the image be itself and the text keep real contrast, with no scrim at all.
      */}
      {/* Desktop: the page's hero above the two panels. */}
      <div className="hidden shrink-0 px-6 pt-6 md:block">
        <PageHero scene="dawn" kicker="Une plume au hasard" title="Découvrir" titleSize={68} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Image panel */}
        <div className="relative h-56 w-full shrink-0 overflow-hidden bg-muninn-muted md:h-auto md:w-1/2 lg:w-3/5">
          <AnimatePresence mode="wait">
            {visibleBookmark?.image && (
              <motion.div
                key={`bg-${key}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.6 }}
                className="absolute inset-0"
              >
                <Image
                  src={visibleBookmark.image}
                  alt=""
                  fill
                  className="object-cover"
                  style={isVeiled(visibleBookmark) ? { filter: "blur(32px)", transform: "scale(1.1)" } : undefined}
                  sizes="(min-width: 1024px) 60vw, (min-width: 768px) 50vw, 100vw"
                />
              </motion.div>
            )}
          </AnimatePresence>

          {!visibleBookmark?.image && (
            <div className="absolute inset-0 bg-gradient-to-br from-muninn-teal/20 via-muninn-paper to-muninn-orange/10" />
          )}
        </div>

        {/* Text panel */}
        <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto px-8 py-8">
          {loading ? (
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-muninn-ink/30" />
          ) : failed ? (
            <LoadError message="Impossible de charger une plume au hasard." onRetry={() => load(bookmark?.id)} />
          ) : visibleBookmark ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={`card-${key}`}
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 0.4, ease: "easeOut" }}
                className="max-w-xl"
              >
                <p className="mb-4 flex items-center gap-1.5 text-xs font-medium text-muninn-ink/50">
                  <Shuffle className="h-3.5 w-3.5" />
                  {daysAgo === 0 ? "Aujourd'hui" : daysAgo === 1 ? "Hier" : `Il y a ${daysAgo} jours`}
                </p>

                {visibleBookmark.favicon && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={visibleBookmark.favicon} alt="" className="mb-3 h-8 w-8 rounded-lg" />
                )}

                <h1 className="mb-3 font-display text-3xl font-bold leading-tight text-muninn-ink">
                  {isVeiled(visibleBookmark) ? "Contenu voilé" : visibleBookmark.title}
                </h1>

                {visibleBookmark.description && !isVeiled(visibleBookmark) && (
                  <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-muninn-ink/70">
                    {visibleBookmark.description}
                  </p>
                )}

                {visibleBookmark.tags.length > 0 && (
                  <div className="mb-6 flex flex-wrap gap-1.5">
                    {visibleBookmark.tags.map((t) => (
                      <TagBadge key={t.id} name={t.name} color={t.color} />
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  {visibleBookmark.url && (
                    <a
                      href={visibleBookmark.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="raised-sm flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-bold text-muninn-ink"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Ouvrir
                    </a>
                  )}
                  <Link
                    href={`/bookmark/${visibleBookmark.id}`}
                    className="raised-sm flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-bold text-muninn-ink"
                  >
                    Détails
                  </Link>
                  <button
                    onClick={next}
                    className="flex items-center gap-1.5 rounded-full bg-muninn-teal px-5 py-2 text-sm font-medium text-muninn-paper shadow-lg hover:bg-muninn-teal/90 transition-colors"
                  >
                    Suivant <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </motion.div>
            </AnimatePresence>
          ) : (
            <p className="text-muninn-ink/50">Aucune plume trouvée.</p>
          )}
        </div>
      </div>

      {/* On this day */}
      {onThisDay.length > 0 && (
        /*
          Unchanged in look, but the opacity had to be recomputed. It reads as
          light-on-dark, and it used to get most of that darkness from the
          ink/70 scrim it was compositing over. With the scrim gone the strip
          sits directly on paper, so it now carries the full weight itself.
        */
        <div className="border-t border-muninn-paper/10 bg-muninn-ink/85 px-6 py-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muninn-paper/50">
            <Calendar className="h-3.5 w-3.5" /> En ce jour, les années précédentes
          </p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {onThisDay.map((b) => (
              <Link
                key={b.id}
                href={`/bookmark/${b.id}`}
                className="flex min-w-[180px] items-center gap-2 rounded-lg bg-muninn-paper/10 px-3 py-2 text-xs text-muninn-paper/80 hover:bg-muninn-paper/20 transition-colors"
              >
                {b.favicon && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.favicon} alt="" className="h-4 w-4 flex-shrink-0 rounded" />
                )}
                <span className="line-clamp-2">{isVeiled(b) ? "Contenu voilé" : b.title}</span>
                <span className="ml-auto flex-shrink-0 text-muninn-paper/30">
                  {new Date(b.createdAt).getFullYear()}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
