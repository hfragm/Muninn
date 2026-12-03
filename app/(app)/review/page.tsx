"use client"

import { LoadError } from "@/components/LoadError"
import { useToast } from "@/components/Toaster"
import { fetchJson } from "@/lib/fetch-json"
import { useNsfw } from "@/lib/nsfw-context"
import { AnimatePresence, motion } from "framer-motion"
import { Check, Clock, ExternalLink, Loader2, Trash2 } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { PageHero } from "@/components/PaperHero"
import { PaperTitle } from "@/components/PaperTitle"

interface Tag { id: string; name: string; color: string }
interface Bookmark {
  id: string; url?: string | null; title: string; description?: string | null
  image?: string | null; favicon?: string | null; createdAt: string; tags: Tag[]
}

/**
 * The pruning ritual — the deliberate counterweight to a collection that only
 * ever grows. Five at a time, keep / snooze / drop, nothing else on screen.
 */
export default function ReviewPage() {
  const [items, setItems] = useState<Bookmark[]>([])
  const [totalStale, setTotalStale] = useState(0)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  // The clock read once, as HeroAsides does: Date.now() during render gave the
  // same plume a different age from one render to the next.
  const [now] = useState(() => Date.now())
  const { nsfwEnabled, ready: nsfwReady } = useNsfw()
  const toast = useToast()

  // No setLoading(true) here: `loading` starts true, and a reload should swap the
  // batch in place rather than flash a spinner.
  const load = useCallback(async () => {
    if (!nsfwReady) return
    // A failure used to end in « Rien à élaguer », as if the queue were empty:
    // an { error } body has no items, and a dropped connection only left a toast.
    try {
      const data = await fetchJson<{ items?: Bookmark[]; totalStale?: number }>(
        `/api/bookmarks/review?nsfw=${nsfwEnabled ? "1" : "0"}`
      )
      setItems(Array.isArray(data.items) ? data.items : [])
      setTotalStale(data.totalStale ?? 0)
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [nsfwEnabled, nsfwReady])

  useEffect(() => { load() }, [load])

  /**
   * Resolve one card and immediately pull its replacement, so the batch stays
   * full instead of draining to a "load more" button. `exclude` carries the ids
   * still on screen — the decided one no longer matches the query, but a request
   * still in flight could otherwise hand back a duplicate.
   */
  const resolveOne = useCallback(
    async (id: string, run: () => Promise<Response>, successMessage: string) => {
      setBusyId(id)
      try {
        const res = await run()
        if (!res.ok) throw new Error()

        const remaining = items.filter((b) => b.id !== id)
        setItems(remaining)
        setTotalStale((n) => Math.max(0, n - 1))
        toast.success(successMessage)

        const params = new URLSearchParams({
          nsfw: nsfwEnabled ? "1" : "0",
          limit: "1",
        })
        const keep = remaining.map((b) => b.id)
        if (keep.length > 0) params.set("exclude", keep.join(","))

        const next = await fetch(`/api/bookmarks/review?${params}`).then((r) =>
          r.ok ? r.json() : null
        )
        if (next) {
          setTotalStale(next.totalStale ?? 0)
          const incoming: Bookmark[] = Array.isArray(next.items) ? next.items : []
          if (incoming.length > 0) {
            setItems((prev) =>
              prev.some((b) => b.id === incoming[0].id) ? prev : [...prev, incoming[0]]
            )
          }
        }
      } catch {
        toast.error("Action échouée")
      } finally {
        setBusyId(null)
      }
    },
    [items, nsfwEnabled, toast]
  )

  const decide = (id: string, action: "keep" | "snooze") =>
    resolveOne(
      id,
      () =>
        fetch("/api/bookmarks/review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, action }),
        }),
      action === "keep" ? "Gardée" : "Reportée de 90 jours"
    )

  // Deleting is final: ask first, as the phone does.
  const drop = (id: string) => {
    if (!confirm("Supprimer cette plume ?\n\nElle sera supprimée définitivement.")) return
    // A 404 means it is already gone (deleted elsewhere): what was asked for.
    return resolveOne(
      id,
      () => fetch(`/api/bookmarks/${id}`, { method: "DELETE" }).then((r) => (r.status === 404 ? new Response(null, { status: 204 }) : r)),
      "Supprimée"
    )
  }

  return (
    <div className="h-full overflow-y-auto">
      {/* Desktop: the hero spans the page, the plumes to sort stay in their column below. */}
      <div className="hidden px-6 pt-6 md:block">
        <PageHero
          scene="forest"
          kicker="Ce que tu n'as jamais rouvert"
          title="Élagage"
          meta={totalStale > 0 ? `${totalStale} à trier` : undefined}
        />
      </div>
      <div className="mx-auto max-w-2xl p-6 md:pt-0">
        <div className="mb-2 flex items-center gap-2 md:hidden">
          <PaperTitle>Élagage</PaperTitle>
        </div>
        <p className="mb-6 text-sm text-muninn-ink/50">
          Sauvées il y a plus de 30 jours, jamais ouvertes depuis.{" "}
          {totalStale > 0 && (
            <span className="font-medium text-muninn-ink/70">
              {totalStale} en attente.
            </span>
          )}
        </p>

        {loading || !nsfwReady ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-5 w-5 animate-spin text-muninn-ink/30" />
          </div>
        ) : failed ? (
          <LoadError message="Impossible de charger les plumes à élaguer." onRetry={() => { setLoading(true); load() }} />
        ) : items.length === 0 ? (
          <div className="raised rounded-[28px] p-10 text-center">
            <Check className="mx-auto mb-3 h-8 w-8 text-muninn-green" />
            <p className="text-sm font-medium text-muninn-ink">Rien à élaguer.</p>
            <p className="mt-1 text-xs text-muninn-ink/50">
              Tout ce que tu as gardé a été ouvert au moins une fois.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <AnimatePresence initial={false}>
              {items.map((b) => {
                const ageDays = Math.floor((now - new Date(b.createdAt).getTime()) / 86400_000)
                return (
                  <motion.div
                    key={b.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -40, height: 0, marginBottom: 0 }}
                    transition={{ type: "spring", damping: 30, stiffness: 320 }}
                    className="raised overflow-hidden rounded-[24px]"
                  >
                    <div className="flex gap-3 p-3">
                      {b.image && (
                        <Link href={`/bookmark/${b.id}`} className="shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={b.image}
                            alt=""
                            className="h-20 w-20 rounded-lg object-cover"
                          />
                        </Link>
                      )}
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/bookmark/${b.id}`}
                          className="line-clamp-2 text-sm font-semibold text-muninn-ink hover:text-muninn-teal"
                        >
                          {b.title}
                        </Link>
                        {b.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-muninn-ink/50">
                            {b.description}
                          </p>
                        )}
                        <p className="mt-1.5 text-[10px] uppercase tracking-wider text-muninn-ink/30">
                          Il y a {ageDays} jours
                          {b.url && (
                            <>
                              {" · "}
                              <a
                                href={b.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 hover:text-muninn-teal"
                              >
                                ouvrir <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-2 px-3 pb-3">
                      <button
                        onClick={() => decide(b.id, "keep")}
                        disabled={busyId === b.id}
                        className="raised-sm flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-xs font-bold text-muninn-green disabled:opacity-40"
                      >
                        <Check className="h-3.5 w-3.5" /> Garder
                      </button>
                      <button
                        onClick={() => decide(b.id, "snooze")}
                        disabled={busyId === b.id}
                        className="raised-sm flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-xs font-bold text-muninn-sub hover:text-muninn-ink disabled:opacity-40"
                      >
                        <Clock className="h-3.5 w-3.5" /> Plus tard
                      </button>
                      <button
                        onClick={() => drop(b.id)}
                        disabled={busyId === b.id}
                        className="raised-sm flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-xs font-bold text-muninn-coral disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Jeter
                      </button>
                    </div>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  )
}
