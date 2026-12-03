"use client"

import { BookmarkCard } from "@/components/BookmarkCard"
import { CollectionSheet, type Visibility } from "@/components/CollectionSheet"
import { EmptyState } from "@/components/EmptyState"
import { RecentFolderCard } from "@/components/HeroAsides"
import { GlassFolder } from "@/components/GlassFolder"
import { ItemIcon } from "@/components/ItemIcon"
import { LoadError } from "@/components/LoadError"
import { PageHero } from "@/components/PaperHero"
import { PaperTitle, SECTION_TITLE } from "@/components/PaperTitle"
import { ReorderSheet } from "@/components/ReorderSheet"
import { fetchJson } from "@/lib/fetch-json"
import { useNsfw } from "@/lib/nsfw-context"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowUpDown, Loader2, Plus, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"

interface Collection {
  id: string
  name: string
  icon?: string | null
  nsfw?: boolean
  visibility?: Visibility
  bookmarkCount?: number
  coverImage?: string | null
  previewImages?: string[]
  previewNsfw?: boolean[]
  coverNsfw?: boolean
  lastAddedAt?: string | null
}
interface Bookmark {
  id: string; url?: string | null; title: string; description?: string | null
  image?: string | null; favicon?: string | null; type: string; createdAt: string
  tags: { id: string; name: string; color: string }[]
}

/** The phone's dot colours, in the same order, for folders without an icon. */
const DOTS = ["ciel", "corail", "prune", "teal", "fuchsia", "soleil"].map((c) => `var(--color-muninn-${c})`)

/**
 * Collections as clear-glass folders, as in the phone app
 * (mobile/src/app/(tabs)/collections.tsx). Clicking a folder lists its plumes
 * below; the pencil, a right-click or a long press edits it; the raised « + »
 * creates one. Creating and editing share one sheet, the phone's.
 */
export default function CollectionsPage() {
  /** null while loading; "error" when the request failed — no longer read as « no collections ». */
  const [collections, setCollections] = useState<Collection[] | null | "error">(null)
  const [active, setActive] = useState<string | null>(null)
  /** The plumes of the open folder, tagged with its id so a stale list is never shown under another folder. */
  const [loaded, setLoaded] = useState<{ id: string; list: Bookmark[] | "error" } | null>(null)
  /** Bumped by « Réessayer » on the open folder's plumes. */
  const [folderRetry, setFolderRetry] = useState(0)
  /** undefined = sheet closed, null = creating, a collection = editing it. */
  const [editing, setEditing] = useState<Collection | null | undefined>(undefined)
  /** Bumped after a create, edit or delete to refetch the folders. */
  const [version, setVersion] = useState(0)
  const [ordering, setOrdering] = useState(false)
  const { mode, nsfwParam, ready: nsfwReady } = useNsfw()
  const veilMode = mode === "veiled"
  /** The open folder's plumes sit under the whole grid: bring them into view when a folder opens. */
  const openRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!active) return
    const t = setTimeout(() => openRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60)
    return () => clearTimeout(t)
  }, [active])

  useEffect(() => {
    if (!nsfwReady) return
    let cancelled = false
    fetchJson<Collection[]>(`/api/collections?nsfw=${nsfwParam}`)
      .then((data) => {
        if (!cancelled) setCollections(Array.isArray(data) ? data : [])
      })
      .catch(() => {
        if (!cancelled) setCollections((c) => (Array.isArray(c) ? c : "error"))
      })
    return () => {
      cancelled = true
    }
  }, [nsfwReady, nsfwParam, version])

  useEffect(() => {
    if (!active || !nsfwReady) return
    let cancelled = false
    fetchJson<Bookmark[]>(`/api/bookmarks?collection=${active}&nsfw=${nsfwParam}`)
      .then((data) => {
        if (!cancelled) setLoaded({ id: active, list: Array.isArray(data) ? data : [] })
      })
      .catch(() => {
        // Used to store [], which drew « Collection vide » over a folder that has plumes.
        if (!cancelled) setLoaded({ id: active, list: "error" })
      })
    return () => {
      cancelled = true
    }
  }, [active, nsfwParam, nsfwReady, folderRetry])

  if (!collections) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muninn-ink/30" />
      </div>
    )
  }
  if (collections === "error") {
    return (
      <LoadError
        className="h-full"
        message="Impossible de charger tes collections."
        onRetry={() => { setCollections(null); setVersion((v) => v + 1) }}
      />
    )
  }

  // A collection that left the list (deleted, or hidden by the NSFW mode) shows nothing below.
  const open = collections.find((c) => c.id === active) ?? null
  const bookmarks = loaded && loaded.id === active ? loaded.list : null
  const openVeiled = !!open && veilMode && !!open.nsfw

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-6">
        <PageHero
          scene="ocean"
          kicker="Tes dossiers de verre"
          title="Collections"
          titleSize={72}
          aside={collections.length ? <RecentFolderCard collections={collections} onOpen={setActive} /> : undefined}
          meta={`${collections.length} collection${collections.length > 1 ? "s" : ""}`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setEditing(null)}
              aria-label="Nouvelle collection"
              title="Nouvelle collection"
              className="raised-sm flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full text-muninn-ink transition-transform hover:scale-105 active:scale-95"
            >
              <Plus className="h-5 w-5" strokeWidth={2.2} />
            </button>
            {collections.length > 1 ? (
              <button
                type="button"
                onClick={() => setOrdering(true)}
                className="raised-sm inline-flex h-[46px] items-center gap-1.5 rounded-full px-4 text-[12.5px] font-bold text-muninn-ink transition-transform active:scale-[0.94]"
              >
                <ArrowUpDown className="h-[15px] w-[15px]" strokeWidth={2.3} />
                Réorganiser
              </button>
            ) : null}
          </div>
        </PageHero>

        {/* Phones: the title centred on the page, as on Listes: the + alone on the right, the same room kept free on the left. */}
        <div className="mb-2 flex flex-col items-center md:hidden">
          <div className="relative flex w-full items-center justify-center px-[54px]">
            <PaperTitle>Collections</PaperTitle>
            <button
              type="button"
              onClick={() => setEditing(null)}
              aria-label="Nouvelle collection"
              title="Nouvelle collection"
              className="raised-sm absolute right-0 flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full text-muninn-ink transition-transform hover:scale-105 active:scale-95"
            >
              <Plus className="h-5 w-5" strokeWidth={2.2} />
            </button>
          </div>
          <p className="mt-1.5 text-center font-mono text-[11px] tracking-[0.4px] text-muninn-sub">
            {collections.length} COLLECTION{collections.length > 1 ? "S" : ""}
          </p>
          {collections.length > 1 ? (
            <button
              type="button"
              onClick={() => setOrdering(true)}
              className="raised-sm mt-3 inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-bold text-muninn-ink transition-transform active:scale-[0.94]"
            >
              <ArrowUpDown className="h-[15px] w-[15px]" strokeWidth={2.3} />
              Réorganiser
            </button>
          ) : null}
        </div>

        {collections.length === 0 ? (
          <p className="mt-4 text-sm text-muninn-ink/50">Aucune collection pour l&apos;instant.</p>
        ) : null}

        <div className="grid grid-cols-2 gap-x-5 gap-y-8 pb-8 pt-[18px] sm:grid-cols-3 md:gap-x-7 lg:grid-cols-4 2xl:grid-cols-5">
          {collections.map((c, i) => (
            <GlassFolder
              key={c.id}
              collection={c}
              dot={DOTS[i % DOTS.length]}
              active={active === c.id}
              controls="open-collection"
              veiled={veilMode && !!c.nsfw}
              veilMode={veilMode}
              onOpen={() => setActive(active === c.id ? null : c.id)}
              onEdit={() => setEditing(c)}
            />
          ))}
        </div>

        <AnimatePresence mode="wait">
          {open && (
            <motion.section ref={openRef} id="open-collection" key={open.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="scroll-mt-6" aria-label={openVeiled ? "Collection voilée" : open.name}>
              <div className="mb-4 flex items-center gap-3">
                <PaperTitle as="h2" size={SECTION_TITLE} className="flex-1">{openVeiled ? "Collection voilée" : open.name}</PaperTitle>
                <button
                  type="button"
                  onClick={() => setActive(null)}
                  aria-label="Fermer la collection"
                  className="raised-sm flex h-9 w-9 items-center justify-center rounded-full text-muninn-sub hover:text-muninn-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {bookmarks === null ? (
                <div className="flex h-32 items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-muninn-ink/30" />
                </div>
              ) : bookmarks === "error" ? (
                <LoadError
                  message="Impossible de charger les plumes de cette collection."
                  onRetry={() => { setLoaded(null); setFolderRetry((n) => n + 1) }}
                />
              ) : bookmarks.length === 0 ? (
                <EmptyState title="Collection vide" description="Ajoute des plumes à cette collection." />
              ) : (
                <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4">
                  {bookmarks.map((b) => (
                    <div key={b.id} className="mb-4 break-inside-avoid">
                      <BookmarkCard bookmark={b} />
                    </div>
                  ))}
                </div>
              )}
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      {ordering ? (
        <ReorderSheet
          title="Ordre des collections"
          endpoint="/api/collections/order"
          items={collections.map((c) => ({ id: c.id, name: c.name, icon: <ItemIcon icon={c.icon ?? "📁"} className="h-5 w-5 text-xl text-muninn-ink" /> }))}
          onClose={() => setOrdering(false)}
          onSaved={() => setVersion((v) => v + 1)}
        />
      ) : null}

      <CollectionSheet
        editing={editing}
        onClose={() => setEditing(undefined)}
        onSaved={() => setVersion((v) => v + 1)}
        onDeleted={(id) => {
          if (active === id) setActive(null)
          setVersion((v) => v + 1)
        }}
      />
    </div>
  )
}
