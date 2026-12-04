"use client"

import { LoadError } from "@/components/LoadError"
import { NotesEditor } from "@/components/NotesEditor"
import { SnapshotTimeline } from "@/components/SnapshotTimeline"
import { TagBadge } from "@/components/TagBadge"
import { useToast } from "@/components/Toaster"
import { fetchRevealed, LOCKED, useNsfw } from "@/lib/nsfw-context"
import { cn } from "@/lib/utils"
import { useDialog } from "@/lib/use-dialog"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Eye, EyeOff, ExternalLink, FolderOpen, Loader2, Pencil, Plus, RefreshCw, Send, Sparkles, Tag, Trash2, X } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { PlumeLists } from "@/components/PlumeLists"
import { ItemIcon } from "@/components/ItemIcon"
import { ShareDialog } from "@/components/ShareDialog"
import { SensitiveSwitch } from "@/components/SensitiveSwitch"

interface Tag { id: string; name: string; color: string }
interface Collection { id: string; name: string; icon?: string | null }
interface Bookmark {
  id: string; url?: string | null; title: string; description?: string | null
  image?: string | null; video?: string | null; favicon?: string | null; icon?: string | null; type: string; createdAt: string
  tags: Tag[]; collections?: Collection[]
  dominantColor?: string | null
  colorHue?: number | null
  notes?: string | null
  /** Someone else's plume, met in a shared list. */
  readOnly?: boolean
  /** Marked sensitive on its own (« Sensible »). */
  nsfw?: boolean
  /** The friend it was kept from, out of « Reçues ». */
  keptFrom?: { username: string; displayName: string | null } | null
}
/** As Bookmark, plus the dHash Hamming distance to the bookmark being viewed (0–64). */
interface SimilarBookmark extends Bookmark { similarity: number }

export default function BookmarkPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [bookmark, setBookmark] = useState<Bookmark | null>(null)
  // « Voilé »: a sensitive plume arrives as the server's placeholder and opens
  // blurred. Unveiling fetches it in clear (reveal=1) and keeps the placeholder
  // here, so « Revoiler » drops the clear copy and puts it back.
  const [veiledCopy, setVeiledCopy] = useState<Bookmark | null>(null)
  const unveiled = veiledCopy !== null
  const [unveiling, setUnveiling] = useState(false)
  /** An image « Récupérer » found, to send with the next save; null when none. */
  const [fetchedImage, setFetchedImage] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  /** The request failed (not a 404): « Plume introuvable » would be a lie. */
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [allCollections, setAllCollections] = useState<Collection[]>([])
  const [editCollections, setEditCollections] = useState<Collection[]>([])
  const [allTags, setAllTags] = useState<Tag[]>([])
  const [editTags, setEditTags] = useState<Tag[]>([])
  const [tagInput, setTagInput] = useState("")
  const [saving, setSaving] = useState(false)
  const [fetching, setFetching] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [sharing, setSharing] = useState(false)
  // Above the early returns, as every hook. The confirmation sits at the very
  // bottom of the page: without moving focus there, the keyboard stayed in the
  // header with « Supprimer » some forty Tab stops away.
  const confirmRef = useDialog(confirmDelete, () => setConfirmDelete(false))
  const [similar, setSimilar] = useState<SimilarBookmark[]>([])
  const { nsfwParam, isVeiled, mode, ensureUnlocked, ready: nsfwReady } = useNsfw()
  const toast = useToast()

  useEffect(() => {
    if (!nsfwReady) return
    // Carries the filter: without it a hidden bookmark stays reachable by URL.
    fetch(`/api/bookmarks/${id}?nsfw=${nsfwParam}`)
      .then((r) => {
        if (r.ok) return r.json()
        if (r.status === 404) return null
        throw new Error(`HTTP ${r.status}`)
      })
      .then((b) => {
        setFailed(false)
        // A fresh fetch replaces whatever was unveiled.
        setVeiledCopy(null)
        if (!b || b.error) { setBookmark(null); return }
        setBookmark(b)
        setFetchedImage(null)
        setTitle(b.title)
        setDescription(b.description ?? "")
        setEditCollections(b.collections ?? [])
        setEditTags(b.tags ?? [])
      })
      .catch(() => { setBookmark(null); setFailed(true) })
      .finally(() => setLoading(false))

    // Feeds the heat score behind the review queue. Fire-and-forget.
    fetch(`/api/bookmarks/${id}/open`, { method: "POST" }).catch(() => {})
  }, [id, nsfwParam, nsfwReady, reloadKey])

  // Visually similar images, ranked by perceptual-hash distance.
  useEffect(() => {
    if (!nsfwReady) return
    fetch(`/api/bookmarks?similar=${id}&limit=6&nsfw=${nsfwParam}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => { if (Array.isArray(data)) setSimilar(data) })
      .catch(() => {})
  }, [id, nsfwParam, nsfwReady])

  useEffect(() => {
    if (editing) {
      fetch("/api/collections?manage=1").then((r) => r.json()).then(setAllCollections).catch(() => {})
      fetch("/api/tags?manage=1").then((r) => r.json()).then(setAllTags).catch(() => {})
    }
  }, [editing])

  function fill(b: Bookmark) {
    setBookmark(b)
    setFetchedImage(null)
    setTitle(b.title)
    setDescription(b.description ?? "")
    setEditCollections(b.collections ?? [])
    setEditTags(b.tags ?? [])
  }

  async function unveil() {
    if (!bookmark || unveiling) return
    setUnveiling(true)
    let clear = await fetchRevealed<Bookmark>(id)
    // With a code: asked once, then the plume again.
    if (clear === LOCKED) clear = (await ensureUnlocked()) ? await fetchRevealed<Bookmark>(id) : null
    setUnveiling(false)
    if (!clear || clear === LOCKED) {
      toast.error("Impossible d'afficher ce contenu")
      return
    }
    setVeiledCopy(bookmark)
    fill(clear)
  }

  function reveil() {
    if (!veiledCopy) return
    setEditing(false)
    fill(veiledCopy)
    setVeiledCopy(null)
  }

  function toggleCollection(col: Collection) {
    setEditCollections((prev) =>
      prev.find((c) => c.id === col.id) ? prev.filter((c) => c.id !== col.id) : [...prev, col]
    )
  }

  async function handleAddTag() {
    const name = tagInput.trim()
    if (!name) return
    const existing = allTags.find((t) => t.name === name)
    if (existing) {
      if (!editTags.find((t) => t.id === existing.id)) setEditTags((p) => [...p, existing])
    } else {
      const res = await fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      })
      const tag = await res.json()
      setAllTags((p) => [...p, tag])
      setEditTags((p) => [...p, tag])
    }
    setTagInput("")
  }

  async function handleFetch() {
    if (!bookmark?.url) return
    setFetching(true)
    try {
      const res = await fetch("/api/fetch-meta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: bookmark.url }),
      })
      const meta = await res.json()
      if (meta.title) setTitle(meta.title)
      if (meta.description) setDescription(meta.description)
      if (meta.image) {
        setBookmark((b) => b ? { ...b, image: meta.image } : b)
        setFetchedImage(meta.image)
      }
      toast.success("Métadonnées récupérées")
    } catch {
      toast.error("Rechargement impossible")
    } finally {
      setFetching(false)
    }
  }

  async function handleSave() {
    if (!bookmark) return
    // The placeholder holds no real title or tags: never written back. The
    // form is only offered once unveiled; this is the last guard.
    if (isVeiled(bookmark) && !unveiled) return
    setSaving(true)
    try {
      // Only what this form edits. Spreading the page's copy re-sent every
      // field it holds (image, video, icon, place, nsfw…), and a veiled
      // placeholder's « Contenu voilé » with them. `notes` belongs to
      // NotesEditor, which holds the current value.
      const res = await fetch(`/api/bookmarks/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          ...(fetchedImage ? { image: fetchedImage } : {}),
          tagIds: editTags.map((t) => t.id),
          collectionIds: editCollections.map((c) => c.id),
        }),
      })
      if (!res.ok) throw new Error()
      const updated = await res.json()
      setBookmark(updated)
      setFetchedImage(null)
      setEditing(false)
      toast.success("Plume mise à jour")
    } catch {
      toast.error("Impossible d'enregistrer les modifications")
    } finally {
      setSaving(false)
    }
  }

  /**
   * « Sensible » on this plume alone. Marked while sensitive content is
   * hidden, it leaves the screen at once: staying on it would show what the
   * mode hides. Veiled, it comes back as the placeholder.
   */
  async function setSensitive(v: boolean) {
    if (!bookmark) return
    const res = await fetch(`/api/bookmarks/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nsfw: v }),
    }).catch(() => null)
    if (!res?.ok) {
      toast.error("Impossible de changer ce réglage")
      return
    }
    if (v && mode === "hidden") {
      toast.success("Plume marquée sensible : elle est maintenant masquée")
      router.replace("/")
      return
    }
    if (v && mode === "veiled") {
      setReloadKey((k) => k + 1)
      return
    }
    setBookmark((b) => (b ? { ...b, nsfw: v } : b))
  }

  async function handleDelete() {
    setDeleting(true)
    await fetch(`/api/bookmarks/${id}`, { method: "DELETE" })
    router.push("/")
  }

  const tagSuggestions = allTags.filter(
    (t) => tagInput && t.name.toLowerCase().includes(tagInput.toLowerCase()) && !editTags.find((s) => s.id === t.id)
  )

  if (loading) return (
    <div className="flex h-64 items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muninn-ink/30" />
    </div>
  )
  if (failed) return (
    <LoadError
      className="h-full"
      message="Impossible de charger cette plume."
      onRetry={() => { setFailed(false); setLoading(true); setReloadKey((k) => k + 1) }}
    />
  )
  if (!bookmark) return <div className="p-6 text-sm text-muninn-ink/50">Plume introuvable.</div>

  // The placeholder holds no title, tags or notes: nothing to edit until it is unveiled.
  const sealed = isVeiled(bookmark) && !unveiled

  return (
    <div className="h-full overflow-y-auto">
    <div className="mx-auto max-w-2xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-1.5 text-sm text-muninn-ink/50 hover:text-muninn-ink">
          <ArrowLeft className="h-4 w-4" /> Retour
        </Link>
        <div className="flex gap-2">
          {unveiled ? (
            <button
              onClick={reveil}
              className="raised-sm flex h-9 items-center gap-1 rounded-full px-4 text-xs font-bold text-muninn-ink"
            >
              <EyeOff className="h-3.5 w-3.5" /> Revoiler
            </button>
          ) : null}
          {/* Sharing needs nothing legible: the friend's own setting decides what they see. */}
          {bookmark.readOnly ? null : <button
            onClick={() => setSharing(true)}
            className="raised-sm flex h-9 items-center gap-1 rounded-full px-4 text-xs font-bold text-muninn-teal"
          >
            <Send className="h-3.5 w-3.5" /> Partager
          </button>}
          {sealed ? null : <button
            onClick={() => setEditing(!editing)}
            className="raised-sm flex h-9 items-center gap-1 rounded-full px-4 text-xs font-bold text-muninn-ink"
          >
            <Pencil className="h-3.5 w-3.5" /> {editing ? "Annuler" : "Modifier"}
          </button>}
          <button
            onClick={() => setConfirmDelete(true)}
            className="raised-sm flex h-9 items-center gap-1 rounded-full px-4 text-xs font-bold text-muninn-coral"
          >
            <Trash2 className="h-3.5 w-3.5" /> Supprimer
          </button>
        </div>
      </div>

      {bookmark.video ? (
        <div className="relative mb-6 w-full overflow-hidden rounded-xl bg-black">
          {/* The poster is the frame the phone picked when it sent the clip. */}
          <video
            src={bookmark.video}
            poster={bookmark.image ?? undefined}
            controls
            playsInline
            preload="metadata"
            className="max-h-[80vh] w-full"
          />
        </div>
      ) : bookmark.image && (
        <div className="relative mb-6 w-full overflow-hidden rounded-xl bg-muninn-muted">
          <Image
            src={bookmark.image}
            alt={sealed ? "Contenu voilé" : bookmark.title}
            width={0}
            height={0}
            sizes="100vw"
            className="h-auto w-full"
            style={{ width: "100%", height: "auto", ...(sealed ? { filter: "blur(32px)", transform: "scale(1.1)" } : {}) }}
          />
          {sealed ? (
            <button
              onClick={unveil}
              disabled={unveiling}
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/55 px-4 py-2 text-sm font-semibold text-white"
            >
              Afficher le contenu voilé
            </button>
          ) : null}
        </div>
      )}

      {editing ? (
        <div className="mb-4 space-y-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="inset w-full rounded-2xl px-4 py-2.5 text-xl font-bold text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Notes…"
            className="inset w-full rounded-2xl px-4 py-2.5 resize-none text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
          />

          {/* Tags */}
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muninn-ink/50">
              <Tag className="h-3.5 w-3.5" /> Tags
            </p>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  placeholder="Ajouter un tag…"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddTag() } }}
                  className="inset w-full rounded-2xl px-4 py-2.5 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
                />
                {tagSuggestions.length > 0 && (
                  <div className="raised absolute left-0 right-0 top-full z-10 mt-2 overflow-hidden rounded-[18px] py-1">
                    {tagSuggestions.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => { setEditTags((p) => [...p, t]); setTagInput("") }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-sm hover:bg-muninn-muted"
                      >
                        <TagBadge name={t.name} color={t.color} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleAddTag}
                aria-label="Ajouter le tag"
                className="raised-sm flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muninn-ink"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            {editTags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {editTags.map((t) => (
                  <TagBadge
                    key={t.id}
                    name={t.name}
                    color={t.color}
                    onRemove={() => setEditTags((p) => p.filter((s) => s.id !== t.id))}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Collections */}
          {allCollections.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muninn-ink/50">
                <FolderOpen className="h-3.5 w-3.5" /> Collections
              </p>
              <div className="flex flex-wrap gap-1.5">
                {allCollections.map((col) => {
                  const selected = !!editCollections.find((c) => c.id === col.id)
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => toggleCollection(col)}
                      className={cn(
                        "flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium",
                        selected
                          ? "border-muninn-teal bg-muninn-teal/15 text-muninn-teal"
                          : "border-transparent raised-sm text-muninn-ink/60 hover:text-muninn-ink"
                      )}
                    >
                      <span><ItemIcon icon={col.icon} fallback="📁" /></span>
                      {col.name}
                      {selected && <X className="ml-0.5 h-3 w-3" />}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <button onClick={() => setEditing(false)} className="raised-sm h-10 rounded-full px-4 text-sm font-bold text-muninn-sub hover:text-muninn-ink">
              Annuler
            </button>
            {bookmark.url && (
              <button
                onClick={handleFetch}
                disabled={fetching}
                className="raised-sm flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-bold text-muninn-ink disabled:opacity-40"
              >
                {fetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Recharger
              </button>
            )}
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex h-10 items-center gap-1.5 rounded-full bg-muninn-teal px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Enregistrer
            </button>
          </div>
        </div>
      ) : (
        <div className="mb-4">
          <div className="flex items-start gap-2">
            {bookmark.icon ? (
              <ItemIcon icon={bookmark.icon} className="mt-1 text-2xl text-muninn-ink" />
            ) : bookmark.favicon ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={bookmark.favicon} alt="" className="mt-1 h-5 w-5 rounded" />
            ) : null}
            <h1 className="text-2xl font-bold text-muninn-ink">{sealed ? "Contenu voilé" : bookmark.title}</h1>
          </div>
          {sealed && !bookmark.image ? (
            <button
              onClick={unveil}
              disabled={unveiling}
              className="raised-sm mt-3 flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-ink"
            >
              <Eye className="h-3.5 w-3.5" /> Afficher le contenu voilé
            </button>
          ) : null}
          {bookmark.description && (
            <p className="mt-3 text-sm leading-relaxed text-muninn-ink/70">{bookmark.description}</p>
          )}
        </div>
      )}

      {bookmark.url && (
        <a
          href={bookmark.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mb-4 flex items-center gap-1.5 text-sm text-muninn-teal hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          {bookmark.url}
        </a>
      )}

      {!editing && bookmark.tags.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {bookmark.tags.map((t) => <TagBadge key={t.id} name={t.name} color={t.color} />)}
        </div>
      )}

      {!editing && (bookmark.collections ?? []).length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {(bookmark.collections ?? []).map((col) => (
            <span key={col.id} className="raised-sm flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-muninn-ink/70">
              <span><ItemIcon icon={col.icon} fallback="📁" /></span>{col.name}
            </span>
          ))}
        </div>
      )}

      {!editing && !sealed && !bookmark.readOnly ? (
        <div className="mb-4">
          <SensitiveSwitch value={!!bookmark.nsfw} onChange={(v) => void setSensitive(v)} url={bookmark.url} />
        </div>
      ) : null}

      {bookmark.keptFrom ? (
        <p className="mb-2 text-xs text-muninn-sub">
          Gardée depuis une plume de{" "}
          <Link href={`/u/${bookmark.keptFrom.username}`} className="font-bold text-muninn-teal hover:underline">
            {bookmark.keptFrom.displayName || `@${bookmark.keptFrom.username}`}
          </Link>
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <p className="text-xs text-muninn-ink/30">
          Ajoutée le {new Date(bookmark.createdAt).toLocaleDateString("fr-FR", { year: "numeric", month: "long", day: "numeric" })}
        </p>
        {bookmark.dominantColor && bookmark.colorHue != null && (
          <Link
            href={`/?hue=${Math.round(bookmark.colorHue)}`}
            title={`Voir tout ce qui est ${bookmark.dominantColor}`}
            className="flex items-center gap-1.5 text-xs text-muninn-ink/30 hover:text-muninn-ink/60 transition-colors"
          >
            <span
              className="h-3 w-3 rounded-full border border-black/10"
              style={{ backgroundColor: bookmark.dominantColor }}
            />
            {bookmark.dominantColor}
          </Link>
        )}
      </div>

      {/* Lists: À acheter, À lire… tapped in or out, as on the phone. */}
      {sealed || bookmark.readOnly ? null : <PlumeLists bookmarkId={id} />}

      {/* Keyed on the copy shown, so unveiling loads the real notes instead of keeping the placeholder's empty ones. */}
      {sealed ? null : <NotesEditor key={unveiled ? "clear" : "plain"} bookmarkId={id} initial={bookmark.notes ?? ""} />}

      {sealed ? null : <SnapshotTimeline bookmarkId={id} hasUrl={!!bookmark.url} />}

      {similar.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">
            <Sparkles className="h-3.5 w-3.5" />
            Visuellement similaire
          </h2>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {similar.map((s) => (
              <Link
                key={s.id}
                href={`/bookmark/${s.id}`}
                title={`${s.title} (${64 - s.similarity}/64 bits communs)`}
                className="group relative aspect-square overflow-hidden rounded-lg bg-muninn-muted"
              >
                {s.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={s.image}
                    alt={isVeiled(s) ? "Contenu voilé" : s.title}
                    className="h-full w-full object-cover transition-transform group-hover:scale-110"
                    style={isVeiled(s) ? { filter: "blur(16px)" } : undefined}
                  />
                ) : (
                  <span className="flex h-full items-center justify-center text-[10px] text-muninn-ink/40">
                    {s.title.slice(0, 12)}
                  </span>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      <ShareDialog bookmarkId={id} open={sharing} onClose={() => setSharing(false)} />

      <AnimatePresence>
        {confirmDelete && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-muninn-ink/20 backdrop-blur-sm"
              onClick={() => setConfirmDelete(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              ref={confirmRef}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="confirm-delete-title"
              aria-describedby="confirm-delete-text"
              className="fixed left-1/2 top-1/2 z-50 w-80 -translate-x-1/2 -translate-y-1/2 rounded-[26px] bg-muninn-paper p-6 shadow-2xl"
            >
              <h3 id="confirm-delete-title" className="mb-2 font-semibold text-muninn-ink">Supprimer cette plume ?</h3>
              <p id="confirm-delete-text" className="mb-4 text-sm text-muninn-ink/60">Cette action est irréversible.</p>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setConfirmDelete(false)} className="raised-sm h-10 rounded-full px-4 text-sm font-bold text-muninn-sub hover:text-muninn-ink">Annuler</button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="flex h-10 items-center gap-1.5 rounded-full bg-muninn-coral px-4 text-sm font-bold text-white transition-transform active:scale-95"
                >
                  {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Supprimer
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
    </div>
  )
}
