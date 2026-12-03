"use client"

import { AddBookmarkModal } from "@/components/AddBookmarkModal"
import { BookmarkSkeleton } from "@/components/Sidebar"
import { ColorFilter } from "@/components/ColorFilter"
import { LoadError } from "@/components/LoadError"
import { MasonryGrid } from "@/components/MasonryGrid"
import { SearchBar } from "@/components/SearchBar"
import { fetchJson } from "@/lib/fetch-json"
import { useNsfw } from "@/lib/nsfw-context"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2, X } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useCallback, useEffect, useRef, useState } from "react"
import { ItemIcon } from "@/components/ItemIcon"
import { PaperTitle } from "@/components/PaperTitle"
import { Segmented } from "@/components/Segmented"
import { CreateButtonFace } from "@/components/CreateButton"
import { PageHero } from "@/components/PaperHero"
import { MemoryCard } from "@/components/HeroAsides"

const PAGE_SIZE = 24
const SORTS = [
  { value: "createdAt", label: "Plus récentes" },
  { value: "title", label: "Titre A à Z" },
]
const TYPES = ["link", "article", "image", "note"] as const
const TYPE_LABEL: Record<string, string> = { link: "Lien", article: "Article", image: "Image", note: "Note" }
/** The redesign's chip: raised at rest, ink when chosen. */
const chip = (on: boolean) =>
  `flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-all ${on ? "bg-muninn-ink text-muninn-paper shadow-[0_6px_14px_rgba(30,27,58,0.25)]" : "raised-sm text-muninn-sub hover:text-muninn-ink"}`

interface Bookmark {
  id: string; url?: string | null; title: string; description?: string | null
  image?: string | null; favicon?: string | null; type: string; createdAt: string
  tags: { id: string; name: string; color: string }[]
}
interface Collection { id: string; name: string; icon?: string | null; veiled?: boolean }

function DashboardContent() {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  /** The last load failed: the grid says so instead of reading as an empty library. */
  const [failed, setFailed] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [q, setQ] = useState("")
  // Tag and collection come from the URL so the sidebar (a server-rendered
  // component that can't hold handlers) can drive them via links.
  const searchParams = useSearchParams()
  const router = useRouter()
  const tag = searchParams.get("tag") ?? ""
  const collection = searchParams.get("collection") ?? ""
  /*
    Sort and type live in the URL too (from dev 61cb678). As local state they
    reset on every navigation: open a plume, come back, and the grid was
    sorted and filtered differently from how you left it, and neither could be
    linked to or restored by the back button.

    The default sort is never written: no ?sort= means « let an active lens
    decide », which buildParams relies on. Unknown values fall back to the
    defaults. The search text stays local: it changes on every keystroke.
  */
  const urlType = searchParams.get("type") ?? ""
  const type = (TYPES as readonly string[]).includes(urlType) ? urlType : ""
  const urlSort = searchParams.get("sort") ?? ""
  const sort = SORTS.some((s) => s.value === urlSort) ? urlSort : "createdAt"
  /** The current URL with some params changed ("" or null removes one). */
  const hrefWith = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString())
      for (const [key, value] of Object.entries(changes)) {
        if (!value) next.delete(key)
        else next.set(key, value)
      }
      return next.size ? `/?${next}` : "/"
    },
    [searchParams]
  )
  const setType = (value: string) => router.replace(hrefWith({ type: value }), { scroll: false })
  const setSort = (value: string) => router.replace(hrefWith({ sort: value === "createdAt" ? null : value }), { scroll: false })
  const [allCollections, setAllCollections] = useState<Collection[]>([])
  const [modalOpen, setModalOpen] = useState(false)

  // ?add=1 is how the keyboard shortcut and the command palette open the capture
  // modal from anywhere in the app. The param is cleared once consumed so a back
  // navigation doesn't reopen it.
  useEffect(() => {
    if (searchParams.get("add") !== "1") return
    setModalOpen(true)
    const next = new URLSearchParams(searchParams.toString())
    next.delete("add")
    router.replace(next.size ? `/?${next}` : "/", { scroll: false })
  }, [searchParams, router])
  // Seeded from ?hue= so a bookmark's colour swatch can deep-link here.
  const urlHue = Number(searchParams.get("hue"))
  const [hue, setHue] = useState<number | null>(
    Number.isFinite(urlHue) && searchParams.get("hue") !== null ? urlHue : null
  )
  const [hueRange, setHueRange] = useState(25)
  const filtersActive = !!(q || type || tag || collection || hue !== null)
  const { nsfwParam, ready: nsfwReady } = useNsfw()
  // The plume count of the desktop hero.
  const [total, setTotal] = useState<number | null>(null)
  useEffect(() => {
    if (!nsfwReady) return
    let cancelled = false
    fetch(`/api/stats?nsfw=${nsfwParam}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && typeof d?.total === "number") setTotal(d.total)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [nsfwParam, nsfwReady])
  const offsetRef = useRef(0)
  const initialLoadingRef = useRef(true)
  const scrollRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!nsfwReady) return
    // Refetched when the filter flips: an NSFW collection must lose its chip too,
    // not just its contents.
    fetch(`/api/collections?nsfw=${nsfwParam}`).then((r) => r.json()).then((data) => {
      if (Array.isArray(data)) setAllCollections(data)
    }).catch(() => {})
  }, [nsfwParam, nsfwReady])

  const buildParams = useCallback((offset: number) => {
    const params = new URLSearchParams()
    if (q) params.set("q", q)
    if (type) params.set("type", type)
    if (tag) params.set("tag", tag)
    if (collection) params.set("collection", collection)
    // The default order is left unsaid, so an active lens can apply its own.
    if (sort !== "createdAt") params.set("sort", sort)
    params.set("nsfw", nsfwParam)
    if (hue !== null) {
      params.set("hue", String(hue))
      params.set("hueRange", String(hueRange))
    }
    params.set("limit", String(PAGE_SIZE))
    params.set("offset", String(offset))
    return params
  }, [q, type, tag, sort, collection, nsfwParam, hue, hueRange])

  // Only the latest request may fill the grid: an earlier one answering
  // late (or React running the effect twice in dev) made it flash.
  const [loadedOnce, setLoadedOnce] = useState(false)
  const requestRef = useRef(0)
  const load = useCallback(async () => {
    if (!nsfwReady) return
    const id = ++requestRef.current
    initialLoadingRef.current = true
    setLoading(true)
    offsetRef.current = 0
    const data = await fetchJson<Bookmark[]>(`/api/bookmarks?${buildParams(0)}`).catch(() => null)
    if (id !== requestRef.current) return
    const items: Bookmark[] = Array.isArray(data) ? data : []
    // A failure used to land here as [], drawing « Aucune plume pour l'instant ».
    setFailed(data === null)
    setBookmarks(items)
    setLoadedOnce(true)
    setHasMore(data !== null && items.length === PAGE_SIZE)
    offsetRef.current = items.length
    initialLoadingRef.current = false
    setLoading(false)
  }, [buildParams, nsfwReady])

  const loadMore = useCallback(async () => {
    if (loadingMore || initialLoadingRef.current || !nsfwReady) return
    setLoadingMore(true)
    try {
      const data = await fetchJson<Bookmark[]>(`/api/bookmarks?${buildParams(offsetRef.current)}`)
      const items: Bookmark[] = Array.isArray(data) ? data : []
      setBookmarks((prev) => [...prev, ...items])
      setHasMore(items.length === PAGE_SIZE)
      offsetRef.current += items.length
    } catch {
      // Stops the sentinel from retrying the same failing page on every scroll;
      // it used to throw before setLoadingMore(false) and lock the scroll for good.
      setHasMore(false)
    } finally {
      setLoadingMore(false)
    }
  }, [buildParams, loadingMore, nsfwReady])

  useEffect(() => { load() }, [load])

  // No client-side NSFW pass needed: /api/bookmarks already excludes hidden
  // bookmarks in SQL, so a page of PAGE_SIZE is PAGE_SIZE visible cards.

  // Infinite scroll
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel || !hasMore) return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) loadMore() },
      { rootMargin: "200px" }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [loadMore, hasMore])

  return (
    <>
      {/* Plain paper: no wash behind the grid. */}
      <div className="relative isolate h-full overflow-hidden bg-muninn-paper">
      <div ref={scrollRef} className="relative z-10 h-full overflow-y-auto p-6">
        {/* Desktop: the papercut title as the hero, a soft paper relief behind it. */}
        <PageHero
          title="Muninn"
          kicker="Ta mémoire visuelle"
          aside={<MemoryCard />}
          meta={total !== null ? `${total} plume${total > 1 ? "s" : ""} · ${allCollections.length} collection${allCollections.length > 1 ? "s" : ""}` : undefined}
        >
          <div className="flex max-w-xl items-center gap-2.5">
            <div className="min-w-0 flex-1">
              <SearchBar value={q} onChange={setQ} />
            </div>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Tri"
              className="inset h-11 rounded-full px-4 text-xs font-semibold text-muninn-ink focus:outline-none"
            >
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        </PageHero>

        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between md:hidden">
          <PaperTitle size={56}>Muninn</PaperTitle>
          <div className="flex items-center gap-2">
            <SearchBar value={q} onChange={setQ} />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="inset h-11 rounded-full px-4 text-xs font-semibold text-muninn-ink focus:outline-none"
            >
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        </div>

        {/* Desktop: the filters grouped in one recessed tray under the hero. */}
        <div className="md:inset md:mb-7 md:rounded-[30px] md:p-5">
        <div className="mb-4 flex flex-wrap items-center gap-2.5">
          {/* The kinds, as in the app: the raised piece alone, sliding to the chosen one. */}
          <Segmented
            track={false}
            fill={false}
            size="sm"
            label="Type de plume"
            value={type || (!collection && !tag ? "all" : null)}
            onChange={(k) => {
              // « Tout » clears the kind, tag and collection, and keeps the chosen order.
              if (k === "all") router.push(hrefWith({ type: null, tag: null, collection: null }), { scroll: false })
              else setType(type === k ? "" : k)
            }}
            options={[{ key: "all", label: "Tout" }, ...TYPES.map((t) => ({ key: t as string, label: TYPE_LABEL[t] }))]}
          />
          {tag && (
            <Link
              href={hrefWith({ tag: null })}
              className="flex h-9 items-center gap-1 rounded-full bg-muninn-teal/15 px-4 text-xs font-semibold text-muninn-teal hover:bg-muninn-teal/25 transition-colors"
            >
              #{tag}
              <X className="h-3 w-3" />
            </Link>
          )}
        </div>

        <div className="mb-3">
          <ColorFilter hue={hue} onHueChange={setHue} range={hueRange} onRangeChange={setHueRange} />
        </div>

        {allCollections.length > 0 && (
          <div className="mb-5 flex flex-wrap gap-2.5 md:mb-0">
            {allCollections.map((col) => (
              <Link
                key={col.id}
                href={hrefWith({ collection: collection === col.id ? null : col.id, tag: null })}
                className={chip(collection === col.id)}
              >
                {/* A sensitive collection in « Voilé »: the server already sent a placeholder name; its own icon stays off too. */}
                <span><ItemIcon icon={col.veiled ? "lucide:lock" : col.icon} fallback="📁" /></span>
                {col.name}
              </Link>
            ))}
          </div>
        )}
        </div>

        <AnimatePresence mode="wait">
          {/* The skeleton only before the first grid: later reloads keep the grid
              in place until the new one is there, instead of a grid, grey, grid flash. */}
          {(loading || !nsfwReady) && !loadedOnce ? (
            <div key="skeleton" className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="mb-4"><BookmarkSkeleton /></div>
              ))}
            </div>
          ) : failed ? (
            <LoadError key="error" message="Impossible de charger tes plumes." onRetry={load} />
          ) : (
            <motion.div key="grid" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <MasonryGrid
                bookmarks={bookmarks}
                emptyTitle={filtersActive ? "Aucun résultat" : undefined}
                emptyDescription={
                  hue !== null
                    ? "Aucune image dont la couleur dominante tombe dans cette teinte. Les images jamais analysées n'apparaissent dans aucun filtre couleur : utilise le bouton d'analyse au-dessus."
                    : filtersActive
                      ? "Aucun bookmark ne correspond à ces filtres."
                      : undefined
                }
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Infinite scroll sentinel */}
        <div ref={sentinelRef} className="h-4" />
        {loadingMore && (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muninn-ink/30" />
          </div>
        )}
      </div>
      </div>

      {/*
        Outside the scroll container on purpose.

        It used to sit inside it, which became a stacking context when the
        ambient backdrop was added — the button had no z-index and the content
        beside it had z-10, so it rendered behind the cards. A floating action
        button belongs to the viewport, not to the scrolling region.
      */}
      {/* The phone's + (style chosen in Réglages), desktop only: on a phone the bottom bar carries it. */}
      <motion.button
        onClick={() => setModalOpen(true)}
        whileHover={{ scale: 1.06, y: -2 }}
        whileTap={{ scale: 0.92 }}
        transition={{ type: "spring", stiffness: 420, damping: 18 }}
        aria-label="Nouvelle plume"
        title="Nouvelle plume (N)"
        className="fixed bottom-7 right-7 z-40 hidden rounded-full md:block"
      >
        <CreateButtonFace size={68} />
      </motion.button>

      <AddBookmarkModal open={modalOpen} onClose={() => setModalOpen(false)} onCreated={load} />
    </>
  )
}

/*
  useSearchParams() requires a Suspense boundary. Without one the client subtree
  never finishes hydrating and stays frozen on its server markup — which is how
  the sidebar ended up invisible. The page reads filters from the URL, so it
  needs the same treatment.
*/
export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="h-full overflow-y-auto p-6">
          <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="mb-4"><BookmarkSkeleton /></div>
            ))}
          </div>
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  )
}
