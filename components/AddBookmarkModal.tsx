"use client"

import { AnimatePresence, motion } from "framer-motion"
import { ArrowRight, FileUp, FolderOpen, ListChecks, Loader2, Play, Plus, X } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"
import { SensitiveSwitch } from "@/components/SensitiveSwitch"
import { TagBadge } from "./TagBadge"
import { useToast } from "./Toaster"
import { cn } from "@/lib/utils"
import { useDialog } from "@/lib/use-dialog"
import { ItemIcon } from "@/components/ItemIcon"
import { ListIcon, type List } from "./ListLook"
import {
  classifyFile,
  formatBytes,
  titleFromFileName,
  uploadImageFile,
  uploadPoster,
  uploadVideoFile,
  type PickedKind,
} from "@/lib/browser-upload"
import { atLimit, isLimitRefusal, LimitReached, MANAGE_PATH, type Billing } from "@/lib/billing-client"

interface Tag { id: string; name: string; color: string }
/** A video file found on the page (fetch-meta's `videos`), with its poster when the page names one. */
interface PageVideo { url: string; poster: string | null }
interface Collection { id: string; name: string; icon?: string | null }

interface AddBookmarkModalProps {
  open: boolean
  onClose: () => void
  onCreated: () => void
  /**
   * Bookmark that was on screen when capture started. Stored as provenance so
   * the graph can show the trail you actually followed, not just shared tags.
   */
  sourceBookmarkId?: string | null
}

export function AddBookmarkModal({ open, onClose, onCreated, sourceBookmarkId }: AddBookmarkModalProps) {
  const [url, setUrl] = useState("")
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [image, setImage] = useState("")
  /** Every image found on the page, as origin URLs. Nothing downloaded yet. */
  const [candidates, setCandidates] = useState<string[]>([])
  /** Video files found on the page, listed with the images, copied only when kept. */
  const [videos, setVideos] = useState<PageVideo[]>([])
  /** Which candidates (images or videos, by address) the user kept. One bookmark per entry. */
  const [chosen, setChosen] = useState<string[]>([])
  const [type, setType] = useState("link")
  const [favicon, setFavicon] = useState("")
  const [tagInput, setTagInput] = useState("")
  const [selectedTags, setSelectedTags] = useState<Tag[]>([])
  const [allTags, setAllTags] = useState<Tag[]>([])
  const [allCollections, setAllCollections] = useState<Collection[]>([])
  const [selectedCollections, setSelectedCollections] = useState<Collection[]>([])
  /** Lists (À acheter, À lire…) the new plumes go into, as in the phone app. */
  const [allLists, setAllLists] = useState<List[]>([])
  const [listIds, setListIds] = useState<string[]>([])
  /** « Sensible »: these plumes marked sensitive on their own. */
  const [sensitive, setSensitive] = useState(false)
  const [addingToLists, setAddingToLists] = useState(false)
  const [fetching, setFetching] = useState(false)
  const [saving, setSaving] = useState(false)
  /** What saving is busy with, when it takes a while (copying a video, several plumes). */
  const [savingStep, setSavingStep] = useState<string | null>(null)
  const [analysis, setAnalysis] = useState<unknown>(null)
  /** The link was a video file, copied by the server: its /media/… path. */
  const [video, setVideo] = useState("")
  /** The plume that already holds this link (the server answered 409). */
  const [duplicateOf, setDuplicateOf] = useState<string | null>(null)
  /** The free plan is full (the server answered 402, or said so on opening): why, in its words. */
  const [limit, setLimit] = useState<string | null>(null)
  /**
   * A photo or a video from this computer, chosen or dropped. It replaces the
   * link: sent on save, then saved like a fetched image.
   */
  const [file, setFile] = useState<{ file: File; kind: PickedKind; preview: string } | null>(null)
  const [dragging, setDragging] = useState(false)
  /** Fraction of the video sent so far, while it is being sent. */
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const fetchingRef = useRef(false)
  const lastFetchedRef = useRef("")
  const toast = useToast()

  useEffect(() => {
    if (open) {
      fetch("/api/tags?manage=1").then((r) => r.json()).then(setAllTags).catch(() => {})
      fetch("/api/collections?manage=1").then((r) => r.json()).then(setAllCollections).catch(() => {})
      // Only lists this account may add to: its own, and those shared to edit.
      fetch("/api/lists")
        .then((r) => (r.ok ? r.json() : []))
        .then((d: List[]) => setAllLists(Array.isArray(d) ? d.filter((l) => l.role !== "read") : []))
        .catch(() => {})
      // Said before typing anything: past the free plan's limit, nothing can be added.
      fetch("/api/billing")
        .then((r) => (r.ok ? r.json() : null))
        .then((b: Billing | null) => setLimit(atLimit(b) ? `Tu as atteint les ${b!.limit} plumes de la formule gratuite : tes plumes restent consultables, mais tu ne peux plus en ajouter.` : null))
        .catch(() => {})
    }
  }, [open])

  const reset = useCallback(() => {
    setUrl(""); setTitle(""); setDescription(""); setImage("")
    setCandidates([]); setVideos([]); setChosen([])
    setType("link"); setFavicon(""); setTagInput("")
    setSelectedTags([]); setSelectedCollections([]); setListIds([])
    setSensitive(false)
    setAnalysis(null)
    setVideo("")
    setDuplicateOf(null)
    setFile(null)
    setDragging(false)
    setUploadProgress(null)
    lastFetchedRef.current = ""
  }, [])

  // The preview's object URL lives as long as the file is chosen.
  useEffect(() => {
    if (!file) return
    return () => URL.revokeObjectURL(file.preview)
  }, [file])

  /** Take a file from the picker or a drop, or say plainly why not. */
  function pickFile(f: File | null | undefined) {
    if (!f) return
    const kind = classifyFile(f)
    if ("error" in kind) {
      toast.error(kind.error)
      return
    }
    setFile({ file: f, kind: kind.kind, preview: URL.createObjectURL(f) })
    // A file replaces the link and whatever was read from it.
    setUrl(""); setImage(""); setCandidates([]); setVideos([]); setChosen([]); setFavicon(""); setAnalysis(null); setVideo("")
    setDuplicateOf(null)
    lastFetchedRef.current = ""
    setType(kind.kind)
    setTitle((t) => t || titleFromFileName(f.name))
  }

  function clearFile() {
    setFile(null)
    setType("link")
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  useEffect(() => { if (!open) reset() }, [open, reset])

  // Escape closes it, Tab stays inside, and focus goes back to what opened it.
  // Escape alone used to be handled: Tab walked out into the page behind the scrim.
  const dialogRef = useDialog(open, onClose)

  async function fetchMeta() {
    if (!url) return
    // The Fetch button blurs this input on mousedown, so onBlur fires and then
    // onClick fires. `fetching` state hasn't re-rendered by then, so guard on a
    // ref — otherwise every click downloads and uploads the page twice.
    if (fetchingRef.current) return
    if (url === lastFetchedRef.current) return
    fetchingRef.current = true
    setFetching(true)
    try {
      const res = await fetch("/api/fetch-meta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setTitle(data.title ?? "")
      setDescription(data.description ?? "")
      setImage(data.image ?? "")
      const found: string[] = Array.isArray(data.candidates) ? data.candidates : []
      setCandidates(found)
      setVideos(
        Array.isArray(data.videos)
          ? data.videos.filter((v: PageVideo) => typeof v?.url === "string" && !found.includes(v.url))
          : []
      )
      // Preselect the page's own pick, which fetchMeta already stored.
      setChosen(data.image ? [data.image] : found.slice(0, 1))
      setFavicon(data.favicon ?? "")
      setType(data.type ?? "link")
      // Carries the dominant colour + perceptual hash computed server-side while
      // the image bytes were in hand; recomputing later means re-downloading.
      setAnalysis(data.analysis ?? null)
      setVideo(data.video ?? "")
      if (data.notice) toast.info(data.notice)
      lastFetchedRef.current = url
      if (data.video && !data.image) {
        // A video link, copied by the server, which can't decode it: the
        // poster is cut here from that copy, like for a file sent from here.
        const poster = await uploadPoster(data.video)
        if (poster && lastFetchedRef.current === url) {
          setImage(poster.image)
          setChosen([poster.image])
          setAnalysis(poster.analysis)
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impossible de récupérer les métadonnées")
    } finally {
      fetchingRef.current = false
      setFetching(false)
    }
  }

  async function handleAddTag() {
    if (!tagInput.trim()) return
    const name = tagInput.trim()
    const existing = allTags.find((t) => t.name === name)
    if (existing) {
      if (!selectedTags.find((t) => t.id === existing.id)) setSelectedTags([...selectedTags, existing])
    } else {
      const res = await fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      })
      const tag = await res.json()
      setAllTags((prev) => [...prev, tag])
      setSelectedTags((prev) => [...prev, tag])
    }
    setTagInput("")
  }

  function toggleCollection(col: Collection) {
    setSelectedCollections((prev) =>
      prev.find((c) => c.id === col.id)
        ? prev.filter((c) => c.id !== col.id)
        : [...prev, col]
    )
  }

  /**
   * Put plumes into the chosen lists. Returns how many lists refused; the
   * plumes themselves are saved either way.
   */
  async function addToLists(bookmarkIds: string[]): Promise<number> {
    if (!listIds.length || !bookmarkIds.length) return 0
    const results = await Promise.all(
      listIds.map((id) =>
        fetch(`/api/lists/${id}/items`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookmarkIds }),
        }).then((r) => r.ok).catch(() => false)
      )
    )
    return results.filter((ok) => !ok).length
  }

  /** The link is already a plume: put that one in the chosen lists instead. */
  async function addDuplicateToLists() {
    if (!duplicateOf) return
    setAddingToLists(true)
    const refused = await addToLists([duplicateOf])
    setAddingToLists(false)
    if (refused) toast.error("Impossible de l'ajouter à certaines listes")
    else {
      toast.success(listIds.length > 1 ? `Ajoutée aux ${listIds.length} listes` : "Ajoutée à la liste")
      onCreated()
      onClose()
    }
  }

  /**
   * Save one bookmark per chosen image.
   *
   * Candidates are origin URLs that were never downloaded, so each one is
   * persisted here — at the moment it is actually kept, not when the page was
   * scraped. The first bookmark is the parent of the rest, so several images
   * taken from one page read as one capture in the graph.
   */
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) { toast.error("Le titre est obligatoire"); return }

    if (file) return saveFile(file)

    const images: (string | null)[] = chosen.length > 0 ? chosen : [image || null]
    setSaving(true)

    try {
      let firstId: string | null = null
      let failed = 0
      const createdIds: string[] = []

      for (const [i, candidate] of images.entries()) {
        const pageVideo = candidate ? videos.find((v) => v.url === candidate) : undefined
        if (pageVideo) {
          setSavingStep(images.length > 1 ? `Vidéo ${i + 1} / ${images.length}…` : "Copie de la vidéo…")
          const kept = await keepPageVideo(pageVideo)
          if (!kept) {
            failed++
            continue
          }
          const res: Response = await fetch("/api/bookmarks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              url: url || null,
              title: title.trim(),
              description: description || null,
              image: kept.image,
              video: kept.video,
              // Not copied (too large, too slow): the plume stays a link, with the poster.
              type: kept.video ? "video" : type === "video" ? "link" : type,
              favicon: favicon || null,
              tagIds: selectedTags.map((t) => t.id),
              collectionIds: selectedCollections.map((c) => c.id),
              nsfw: sensitive,
              analysis: kept.analysis,
              sourceBookmarkId: firstId ?? sourceBookmarkId ?? null,
            }),
          })
          if (res.status === 409 && !firstId) {
            const d = await res.json().catch(() => null)
            if (typeof d?.bookmarkId === "string") {
              setDuplicateOf(d.bookmarkId)
              return
            }
          }
          await refuseOnLimit(res)
          if (!res.ok) throw new Error("Échec de l'enregistrement")
          const createdId: string | null = (await res.json())?.id ?? null
          if (createdId) createdIds.push(createdId)
          if (!firstId) firstId = createdId
          continue
        }
        if (images.length > 1) setSavingStep(`${i + 1} / ${images.length}…`)
        let storedImage = candidate
        let storedAnalysis: unknown = i === 0 ? analysis : null

        // Already ours (the default pick) — otherwise fetch and store it now.
        if (candidate && !candidate.startsWith("/uploads/") && candidate !== image) {
          try {
            const r = await fetch("/api/fetch-meta/image", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ url: candidate, referer: url || undefined }),
            })
            const d = await r.json()
            if (!r.ok) throw new Error(d.error)
            storedImage = d.image
            storedAnalysis = d.analysis
          } catch {
            failed++
            continue
          }
        }

        // Annotated: firstId is assigned from this response and also read in the
        // body above, which leaves TS unable to infer the type on its own.
        const res: Response = await fetch("/api/bookmarks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: url || null,
            title: title.trim(),
            description: description || null,
            image: storedImage || null,
            // Only the first plume carries the video; a link has one.
            video: i === 0 ? video || null : null,
            type,
            favicon: favicon || null,
            tagIds: selectedTags.map((t) => t.id),
            collectionIds: selectedCollections.map((c) => c.id),
            nsfw: sensitive,
            analysis: storedAnalysis,
            sourceBookmarkId: firstId ?? sourceBookmarkId ?? null,
          }),
        })
        if (res.status === 409 && !firstId) {
          // The same link is already in this account: nothing was created.
          // Point at it rather than make a second card.
          const d = await res.json().catch(() => null)
          if (typeof d?.bookmarkId === "string") {
            setDuplicateOf(d.bookmarkId)
            return
          }
        }
        await refuseOnLimit(res)
        if (!res.ok) throw new Error("Échec de l'enregistrement")
        const createdId: string | null = (await res.json())?.id ?? null
        if (createdId) createdIds.push(createdId)
        if (!firstId) firstId = createdId
      }

      const saved = images.length - failed
      if (saved === 0) throw new Error("Aucun média n'a pu être enregistré")
      toast.success(
        saved > 1 ? `${saved} plumes enregistrées` : "Plume enregistrée"
      )
      if (failed > 0) toast.error(`${failed} média(s) inaccessible(s), ignoré(s)`)
      if ((await addToLists(createdIds)) > 0) toast.error("Plume enregistrée, mais pas ajoutée à toutes les listes")

      onCreated()
      onClose()
    } catch (err) {
      if (err instanceof LimitReached) setLimit(err.message)
      else toast.error(err instanceof Error ? err.message : "Impossible d'enregistrer la plume")
    } finally {
      setSaving(false)
      setSavingStep(null)
    }
  }

  /**
   * A video chosen among those of the page: copied by the server, as a direct
   * video link is (same 2 GB limit, same long request), and its poster — the
   * page's own when it names one, else a frame cut here from our copy.
   * When the copy is refused (too large, too slow, not a video), the server's
   * notice is shown and the plume is kept as a link with the poster.
   * Null when the address itself is refused.
   */
  async function keepPageVideo(v: PageVideo): Promise<{ video: string | null; image: string | null; analysis: unknown } | null> {
    let copied: { video: string | null; notice: string | null }
    try {
      const r = await fetch("/api/fetch-meta/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: v.url, referer: url || undefined }),
      })
      const d = await r.json().catch(() => ({}))
      if (isLimitRefusal(r.status, d)) throw new LimitReached(d.error)
      if (!r.ok) throw new Error(d.error)
      copied = { video: typeof d.video === "string" ? d.video : null, notice: typeof d.notice === "string" ? d.notice : null }
    } catch (err) {
      if (err instanceof LimitReached) throw err
      return null
    }
    if (copied.notice) toast.info(copied.notice)
    let poster: { image: string; analysis: unknown } | null = null
    if (v.poster) {
      try {
        const r = await fetch("/api/fetch-meta/image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: v.poster, referer: url || undefined }),
        })
        const d = await r.json()
        if (r.ok && typeof d.image === "string") poster = { image: d.image, analysis: d.analysis }
      } catch {
        // falls back to a frame below
      }
    }
    if (!poster && copied.video) poster = await uploadPoster(copied.video)
    return { video: copied.video, image: poster?.image ?? null, analysis: poster?.analysis ?? null }
  }

  /**
   * A file from this computer: send it, then save one plume. A video gets a
   * poster cut from its own frames here; if the browser can't decode it the
   * video is kept anyway, without one.
   */
  async function saveFile({ file: f, kind, preview }: NonNullable<typeof file>) {
    setSaving(true)
    try {
      let stored: { image: string | null; analysis: unknown; video: string | null }
      if (kind === "image") {
        const s = await uploadImageFile(f, f.name)
        stored = { image: s.image, analysis: s.analysis, video: null }
      } else {
        setUploadProgress(0)
        const [poster, video] = await Promise.all([uploadPoster(preview), uploadVideoFile(f, setUploadProgress)])
        stored = { image: poster?.image ?? null, analysis: poster?.analysis ?? null, video }
      }
      const res = await fetch("/api/bookmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: null,
          title: title.trim(),
          description: description || null,
          image: stored.image,
          video: stored.video,
          type,
          tagIds: selectedTags.map((t) => t.id),
          collectionIds: selectedCollections.map((c) => c.id),
          nsfw: sensitive,
          analysis: stored.analysis,
          sourceBookmarkId: sourceBookmarkId ?? null,
        }),
      })
      await refuseOnLimit(res)
      if (!res.ok) throw new Error("Échec de l'enregistrement")
      const createdId: string | null = (await res.json())?.id ?? null
      toast.success("Plume enregistrée")
      if (createdId && (await addToLists([createdId])) > 0) toast.error("Plume enregistrée, mais pas ajoutée à toutes les listes")
      onCreated()
      onClose()
    } catch (err) {
      if (err instanceof LimitReached) setLimit(err.message)
      else toast.error(err instanceof Error ? err.message : "Impossible d'enregistrer la plume")
    } finally {
      setSaving(false)
      setUploadProgress(null)
    }
  }

  function toggleCandidate(src: string) {
    setChosen((prev) => (prev.includes(src) ? prev.filter((c) => c !== src) : [...prev, src]))
  }

  /** Enough images to fill a few rows: the window grows wider on a large screen. */
  const manyMedia = candidates.length + videos.length > 10
  /** Everything offered: the page's videos first, then its images. */
  const media = [...videos.map((v) => v.url), ...candidates]

  const suggestions = allTags.filter(
    (t) => tagInput && t.name.toLowerCase().includes(tagInput.toLowerCase()) && !selectedTags.find((s) => s.id === t.id)
  )

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[85] bg-muninn-ink/20 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: "spring", damping: 28, stiffness: 300 }}
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-bookmark-title"
            className={cn(
              // Never taller than the screen: the fields scroll inside, the
              // Annuler / Enregistrer row stays put. A page with many images
              // widens the window on a large screen rather than lengthening it.
              // Above the phone's tab bar (z-80), which otherwise covers its footer.
              "fixed bottom-0 left-0 right-0 z-[90] mx-auto flex max-h-[calc(100dvh-1rem)] max-w-lg flex-col rounded-t-[26px] bg-muninn-paper p-6 pb-4 shadow-2xl sm:bottom-auto sm:top-1/2 sm:max-h-[calc(100dvh-2rem)] sm:-translate-y-1/2 sm:rounded-[26px]",
              manyMedia && "md:max-w-2xl lg:max-w-4xl"
            )}
          >
            <div className="mb-4 flex shrink-0 items-center justify-between">
              <h2 id="add-bookmark-title" className="text-base font-semibold text-muninn-ink">Nouvelle plume</h2>
              <button onClick={onClose} aria-label="Fermer" className="raised-sm flex h-9 w-9 items-center justify-center rounded-full">
                <X className="h-4 w-4 text-muninn-ink/60" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-1 flex-col"
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes("Files")) return
                e.preventDefault()
                e.dataTransfer.dropEffect = "copy"
                setDragging(true)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
              }}
              onDrop={(e) => {
                if (!e.dataTransfer.files.length) return
                e.preventDefault()
                setDragging(false)
                pickFile(e.dataTransfer.files[0])
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/mp4,video/quicktime,video/webm,video/3gpp,.mov,.mp4,.webm,.3gp"
                className="hidden"
                aria-hidden
                tabIndex={-1}
                data-testid="add-file-input"
                onChange={(e) => pickFile(e.target.files?.[0])}
              />
              {/* The fields scroll; the footer below them does not. */}
              <div className="-mx-6 min-h-0 flex-1 space-y-3 overflow-y-auto px-6 pb-3">
              {file ? (
                <div className="inset flex items-center gap-3 rounded-[18px] p-2">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-muninn-muted">
                    {file.kind === "video" ? (
                      <video src={file.preview} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={file.preview} alt="" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-muninn-ink">{file.file.name}</p>
                    <p className="text-xs text-muninn-sub">
                      {file.kind === "video" ? "Vidéo" : "Photo"} · {formatBytes(file.file.size)}
                    </p>
                    {uploadProgress !== null && (
                      <div className="mt-1.5" role="progressbar" aria-label="Envoi de la vidéo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(uploadProgress * 100)}>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muninn-ink/10">
                          <div className="h-full rounded-full bg-muninn-teal transition-[width]" style={{ width: `${Math.round(uploadProgress * 100)}%` }} />
                        </div>
                        <p className="mt-0.5 text-[10px] text-muninn-sub">Envoi… {Math.round(uploadProgress * 100)} %</p>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={clearFile}
                    disabled={saving}
                    aria-label="Retirer le fichier"
                    className="raised-sm flex h-8 w-8 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
                  >
                    <X className="h-3.5 w-3.5 text-muninn-ink/60" />
                  </button>
                </div>
              ) : (
              <>
              <div className="flex gap-2">
                <input
                  type="url"
                  placeholder="https://…"
                  data-autofocus
                  value={url}
                  onChange={(e) => { setUrl(e.target.value); setDuplicateOf(null) }}
                  onBlur={fetchMeta}
                  className="inset min-w-0 flex-1 rounded-2xl px-4 py-2.5 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
                />
                <button
                  type="button"
                  onClick={fetchMeta}
                  disabled={fetching || !url}
                  className="raised-sm h-10 shrink-0 rounded-full px-4 text-xs font-bold text-muninn-ink disabled:opacity-40"
                >
                  {fetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Recharger"}
                </button>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-2.5 text-xs font-semibold transition-colors",
                  dragging
                    ? "border-muninn-teal bg-muninn-teal/10 text-muninn-teal"
                    : "border-muninn-ink/20 text-muninn-sub hover:border-muninn-teal/60 hover:text-muninn-teal"
                )}
              >
                <FileUp className="h-3.5 w-3.5" />
                {dragging ? "Dépose la photo ou la vidéo" : "Ou choisis / dépose une photo ou une vidéo"}
              </button>
              </>
              )}

              <input
                type="text"
                placeholder="Titre *"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="inset w-full rounded-2xl px-4 py-2.5 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
              />

              {video && (
                <div className="inset overflow-hidden rounded-[18px] p-2">
                  <video src={video} poster={image || undefined} controls muted playsInline preload="metadata" className="max-h-48 w-full rounded-xl bg-black" />
                  <p className="mt-1 text-[10px] text-muninn-ink/35">Vidéo copiée depuis le lien : elle reste lisible même si le lien disparaît.</p>
                </div>
              )}

              {/*
                Media chooser: the page's videos, then its images. Candidates are
                still origin URLs at this point, so the thumbnails hotlink; only
                what you keep gets downloaded and stored, on save.
              */}
              {media.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="text-xs font-medium text-muninn-ink/60">
                      {videos.length > 0 ? "Médias de la page" : "Images de la page"}
                      <span className="ml-1 font-normal text-muninn-ink/35">
                        {chosen.length} / {media.length} retenu{videos.length > 0 ? "" : "e"}{chosen.length > 1 ? "s" : ""}
                      </span>
                    </p>
                    {media.length > 1 && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setChosen(media)}
                          className="text-[10px] text-muninn-ink/40 hover:text-muninn-teal"
                        >
                          Tout
                        </button>
                        <button
                          type="button"
                          onClick={() => setChosen([])}
                          className="text-[10px] text-muninn-ink/40 hover:text-muninn-coral"
                        >
                          Aucune
                        </button>
                      </div>
                    )}
                  </div>

                  <div
                    className={cn(
                      "inset grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto rounded-[18px] p-2 sm:grid-cols-5",
                      manyMedia && "md:grid-cols-6 lg:max-h-72 lg:grid-cols-8"
                    )}
                  >
                    {videos.map((v) => {
                      const on = chosen.includes(v.url)
                      const rank = chosen.indexOf(v.url) + 1
                      return (
                        <button
                          key={v.url}
                          type="button"
                          onClick={() => toggleCandidate(v.url)}
                          title={v.url}
                          aria-pressed={on}
                          aria-label="Vidéo"
                          data-video={v.url}
                          className={cn(
                            "group relative aspect-square overflow-hidden rounded-md border-2 bg-muninn-ink/80 transition-all",
                            on ? "border-muninn-teal" : "border-transparent opacity-60 hover:opacity-100"
                          )}
                        >
                          {v.poster && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={v.poster}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover"
                              /* No poster to show: the dark tile and its badge stay. */
                              onError={(e) => { e.currentTarget.remove() }}
                            />
                          )}
                          {/* The same badge as a video plume's card. */}
                          <span
                            aria-hidden
                            className="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm"
                          >
                            <Play className="ml-0.5 h-4 w-4 fill-current" />
                          </span>
                          {on && (
                            <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-muninn-teal text-[9px] font-bold text-white">
                              {rank}
                            </span>
                          )}
                        </button>
                      )
                    })}
                    {candidates.map((src) => {
                      const on = chosen.includes(src)
                      const rank = chosen.indexOf(src) + 1
                      return (
                        <button
                          key={src}
                          type="button"
                          onClick={() => toggleCandidate(src)}
                          title={src}
                          aria-pressed={on}
                          className={cn(
                            "group relative aspect-square overflow-hidden rounded-md border-2 transition-all",
                            on ? "border-muninn-teal" : "border-transparent opacity-60 hover:opacity-100"
                          )}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={src}
                            alt=""
                            loading="lazy"
                            className="h-full w-full bg-muninn-muted object-cover"
                            /* A candidate that 404s shouldn't leave a broken tile. */
                            onError={(e) => { e.currentTarget.closest("button")?.remove() }}
                          />
                          {on && (
                            <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-muninn-teal text-[9px] font-bold text-white">
                              {rank}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                  <p className="mt-1 text-[10px] text-muninn-ink/35">
                    {videos.length > 0
                      ? "Plusieurs médias = une plume par média, avec les mêmes tags et collections. Une vidéo choisie est copiée ici (2 Go au plus)."
                      : "Plusieurs images = une plume par image, avec les mêmes tags et collections."}
                  </p>
                </div>
              )}

              <textarea
                placeholder="Notes…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                className="inset w-full rounded-2xl px-4 py-2.5 resize-none text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
              />

              {/* Tags */}
              <div>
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
                    {suggestions.length > 0 && (
                      <div className="raised absolute left-0 right-0 top-full z-10 mt-2 overflow-hidden rounded-[18px] py-1">
                        {suggestions.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => { setSelectedTags([...selectedTags, t]); setTagInput("") }}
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
                    className="rounded-lg bg-muninn-muted px-3 py-2 text-xs font-medium text-muninn-ink"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                {selectedTags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {selectedTags.map((t) => (
                      <TagBadge
                        key={t.id}
                        name={t.name}
                        color={t.color}
                        onRemove={() => setSelectedTags(selectedTags.filter((s) => s.id !== t.id))}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* « Sensible », and the suggestion for a known adult site. */}
              <SensitiveSwitch value={sensitive} onChange={setSensitive} url={url} />

              {/* Collections */}
              {allCollections.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muninn-ink/50">
                    <FolderOpen className="h-3.5 w-3.5" /> Collections
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {allCollections.map((col) => {
                      const selected = !!selectedCollections.find((c) => c.id === col.id)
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

              {/* Lists */}
              {allLists.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muninn-ink/50">
                    <ListChecks className="h-3.5 w-3.5" /> Listes
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {allLists.map((list) => {
                      const selected = listIds.includes(list.id)
                      return (
                        <button
                          key={list.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setListIds((l) => (l.includes(list.id) ? l.filter((x) => x !== list.id) : [...l, list.id]))}
                          className={cn(
                            "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
                            selected
                              ? "border-muninn-teal bg-muninn-teal/15 text-muninn-teal"
                              : "border-transparent raised-sm text-muninn-ink/60 hover:text-muninn-ink"
                          )}
                        >
                          <ListIcon icon={list.icon} name={list.name} tone={list.color} size={13} />
                          {list.name}
                          {list.owner ? <span className="text-muninn-sub">· @{list.owner.username}</span> : null}
                          {selected && <X className="ml-0.5 h-3 w-3" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              </div>

              <div className="-mx-6 shrink-0 space-y-3 border-t border-muninn-ink/5 px-6 pt-3">
              {limit && (
                <div role="alert" className="inset flex flex-wrap items-center gap-3 rounded-[18px] px-4 py-3">
                  <p className="min-w-0 flex-1 text-sm font-semibold text-muninn-coral">
                    Limite de la formule gratuite
                    <span className="block text-xs font-normal text-muninn-sub">{limit}</span>
                  </p>
                  <Link
                    href={MANAGE_PATH}
                    onClick={onClose}
                    className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-muninn-teal px-4 text-xs font-bold text-white"
                  >
                    Passer à Muninn Cloud <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}

              {duplicateOf && (
                <div role="alert" className="inset flex items-center gap-3 rounded-[18px] px-4 py-3">
                  <p className="min-w-0 flex-1 text-sm font-semibold text-muninn-ink">
                    Déjà dans ta collection
                    <span className="block text-xs font-normal text-muninn-sub">Ce lien y est déjà : rien n&apos;a été ajouté.</span>
                  </p>
                  {listIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void addDuplicateToLists()}
                      disabled={addingToLists}
                      className="raised-sm flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-ink disabled:opacity-50"
                    >
                      {addingToLists ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListChecks className="h-3.5 w-3.5" />}
                      {listIds.length > 1 ? "L'ajouter aux listes" : "L'ajouter à la liste"}
                    </button>
                  )}
                  <Link
                    href={`/bookmark/${duplicateOf}`}
                    onClick={onClose}
                    className="raised-sm flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-teal"
                  >
                    Voir la plume <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                {savingStep && <p role="status" className="mr-auto truncate text-xs text-muninn-sub">{savingStep}</p>}
                <button type="button" onClick={onClose} className="raised-sm h-10 rounded-full px-4 text-sm font-bold text-muninn-sub hover:text-muninn-ink">
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving || !!limit}
                  className="flex h-10 items-center gap-1.5 rounded-full bg-muninn-teal px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Enregistrer
                </button>
              </div>
              </div>
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

/** A 402 from the server: the free plan is full. Thrown so the save stops and says so in place. */
async function refuseOnLimit(res: Response): Promise<void> {
  if (res.status !== 402) return
  const d = await res.clone().json().catch(() => null)
  if (isLimitRefusal(res.status, d)) throw new LimitReached(d.error)
}
