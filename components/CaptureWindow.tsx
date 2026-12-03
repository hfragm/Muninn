"use client"

import { ArrowRight, Check, FolderOpen, Hash, ListChecks, Loader2, LogIn, Play, Plus, X } from "lucide-react"
import { useEffect, useState } from "react"
import { SensitiveSwitch } from "@/components/SensitiveSwitch"
import { PaperRaven } from "@/components/Logo"
import { ItemIcon } from "@/components/ItemIcon"
import { TagBadge } from "@/components/TagBadge"
import { ListIcon } from "@/components/ListLook"
import { readIncoming, parseIncoming, type Incoming } from "@/lib/capture-incoming"
import { cn } from "@/lib/utils"
import { uploadPoster } from "@/lib/browser-upload"
import { isLimitRefusal, MANAGE_PATH } from "@/lib/billing-client"

/**
 * The capture window: a small popup the bookmarklet opens on Muninn's own
 * origin, prefilled with what the browser read on the page (see
 * lib/capture-incoming.ts for how it arrives). Signed in by the usual session
 * cookie — nothing secret lives in the bookmarklet.
 *
 * Same choices as the « Nouvelle plume » window, in less room: title, images
 * to keep (one plume each), tags, collections, lists, and « Déjà dans ta
 * collection » when the link is already there. Saving closes the window.
 */

interface Context {
  collections: { id: string; name: string; icon: string | null }[]
  tags: { id: string; name: string; color: string }[]
  lists: { id: string; name: string; icon: string | null; color: string | null; owner: { username: string } | null }[]
  existing: { id: string; title: string } | null
}

const STORE = "muninn-capture"

/** The page's data: from the URL first, else kept from before a sign-in. */
function initialIncoming(): Incoming | null {
  const fromUrl = readIncoming(window.location)
  if (fromUrl) return fromUrl
  try {
    const kept = sessionStorage.getItem(STORE)
    return kept ? parseIncoming(JSON.parse(kept)) : null
  } catch {
    return null
  }
}

export default function CaptureWindow() {
  const [incoming] = useState<Incoming | null>(initialIncoming)
  const [ctx, setCtx] = useState<Context | "signin" | "error" | null>(null)
  const [title, setTitle] = useState(incoming?.title || (incoming ? new URL(incoming.url).hostname : ""))
  const [chosen, setChosen] = useState<string[]>(incoming?.images.slice(0, 1) ?? [])
  const [broken, setBroken] = useState<string[]>([])
  const [tagNames, setTagNames] = useState<string[]>([])
  const [tagInput, setTagInput] = useState("")
  const [collectionIds, setCollectionIds] = useState<string[]>([])
  const [listIds, setListIds] = useState<string[]>([])
  /** « Sensible »: every plume of this capture marked sensitive on its own. */
  const [sensitive, setSensitive] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [duplicateOf, setDuplicateOf] = useState<string | null>(null)
  /** The free plan is full: the server's 402, in its words. */
  const [limit, setLimit] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  /** Why a video was kept as a link only, said on the « done » screen. */
  const [doneNotices, setDoneNotices] = useState<string[]>([])

  // Keep the page's data across a sign-in (the window goes to /login and
  // back), and take it out of the address bar.
  useEffect(() => {
    if (!incoming) return
    try {
      sessionStorage.setItem(STORE, JSON.stringify(incoming))
    } catch {
      // Private mode: it lasts this page.
    }
    if (window.location.hash || window.location.search) history.replaceState(null, "", window.location.pathname)
  }, [incoming])

  useEffect(() => {
    if (!incoming) return
    fetch(`/api/capture?url=${encodeURIComponent(incoming.url)}`)
      .then(async (r) => {
        if (r.status === 401) return setCtx("signin")
        if (!r.ok) return setCtx("error")
        const data: Context = await r.json()
        setCtx(data)
        if (data.existing) setDuplicateOf(data.existing.id)
      })
      .catch(() => setCtx("error"))
  }, [incoming])

  const toggle = (set: React.Dispatch<React.SetStateAction<string[]>>, id: string) =>
    set((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  function addTag(name = tagInput) {
    const v = name.trim()
    if (v && !tagNames.includes(v)) setTagNames([...tagNames, v])
    setTagInput("")
  }

  async function save(addExistingToLists = false) {
    if (!incoming || saving) return
    if (!title.trim()) return setError("Le titre est obligatoire")
    setSaving(true)
    setError("")
    try {
      const res = await fetch("/api/capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: incoming.url,
          title: title.trim(),
          description: incoming.description || null,
          images: chosen.filter((c) => !broken.includes(c) && !(incoming.videos ?? []).some((v) => v.url === c)),
          videos: (incoming.videos ?? []).filter((v) => chosen.includes(v.url)),
          tags: tagInput.trim() ? [...tagNames, tagInput.trim()] : tagNames,
          collectionIds,
          listIds,
          addExistingToLists,
          nsfw: sensitive,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 409) {
        setDuplicateOf(data.bookmarkId ?? null)
        return
      }
      if (isLimitRefusal(res.status, data)) {
        setLimit(data.error)
        return
      }
      if (!res.ok) throw new Error(data.error ?? "Enregistrement impossible")
      const n = Array.isArray(data.bookmarks) ? data.bookmarks.length : 0
      // A copied video the page gave no poster for: a frame cut here from our
      // copy (same origin, so the canvas can be read), as for an upload.
      const bare = (Array.isArray(data.bookmarks) ? data.bookmarks : []).filter(
        (b: { id?: string; video?: string | null; image?: string | null }) => b.id && b.video && !b.image
      )
      for (const b of bare) {
        const poster = await uploadPoster(b.video)
        if (poster) {
          await fetch(`/api/bookmarks/${b.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ image: poster.image, analysis: poster.analysis }),
          }).catch(() => {})
        }
      }
      const notices: string[] = Array.isArray(data.videoNotices) ? data.videoNotices.filter((x: unknown) => typeof x === "string") : []
      setDoneNotices(notices)
      setDone(
        data.duplicate
          ? listIds.length > 1 ? "Ajoutée aux listes" : "Ajoutée à la liste"
          : n > 1 ? `${n} plumes enregistrées` : "Plume enregistrée"
      )
      try {
        sessionStorage.removeItem(STORE)
      } catch {}
      // Closes a window opened by the bookmarklet; a tab opened by hand stays, showing « done ».
      // Left open longer when a video could not be copied, for the reason to be read.
      setTimeout(() => window.close(), notices.length ? 6000 : 900)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible")
    } finally {
      setSaving(false)
    }
  }

  if (!incoming) {
    return (
      <Shell>
        <p className="text-sm text-muninn-ink">Rien à enregistrer.</p>
        <p className="mt-1 text-xs text-muninn-sub">
          Cette fenêtre s&apos;ouvre depuis le bouton « + Muninn » de ta barre de favoris, sur la page à garder.
        </p>
        <a href="/settings/capture" className="raised-sm mt-4 inline-flex h-9 self-start items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-teal">
          Installer le bouton <ArrowRight className="h-3.5 w-3.5" />
        </a>
      </Shell>
    )
  }

  const host = new URL(incoming.url).hostname.replace(/^www\./, "")

  if (done) {
    return (
      <Shell host={host}>
        <div role="status" className="flex flex-col items-center gap-3 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muninn-teal text-white">
            <Check className="h-6 w-6" />
          </span>
          <p className="text-base font-bold text-muninn-ink">{done}</p>
          {doneNotices.map((n) => (
            <p key={n} className="max-w-xs text-xs text-muninn-sub">{n}</p>
          ))}
          <button onClick={() => window.close()} className="raised-sm h-9 rounded-full px-4 text-xs font-bold text-muninn-sub">
            Fermer
          </button>
        </div>
      </Shell>
    )
  }

  if (ctx === "signin") {
    return (
      <Shell host={host}>
        <p className="text-sm font-semibold text-muninn-ink">Connecte-toi pour enregistrer cette page.</p>
        <p className="mt-1 text-xs text-muninn-sub">Ce qui a été lu sur la page est gardé : tu reviens ici juste après.</p>
        <a href="/login?next=/capture" className="mt-4 inline-flex h-10 self-start items-center gap-1.5 rounded-full bg-muninn-teal px-4 text-sm font-bold text-white">
          <LogIn className="h-4 w-4" /> Se connecter
        </a>
      </Shell>
    )
  }

  const pageVideos = incoming.videos ?? []
  const videoUrls = pageVideos.map((v) => v.url)
  const shownImages = incoming.images.filter((src) => !broken.includes(src) && !videoUrls.includes(src))
  /** Everything offered: the page's videos first, then its images. */
  const shownMedia = [...videoUrls, ...shownImages]
  const suggestions = ctx && typeof ctx === "object"
    ? ctx.tags.filter((t) => tagInput && t.name.toLowerCase().includes(tagInput.toLowerCase()) && !tagNames.includes(t.name)).slice(0, 6)
    : []

  return (
    <Shell host={host}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {/*
          The fields scroll; the footer below them does not. A footer laid over
          the page (position: fixed) hid the last chips as soon as an error made
          it taller.
        */}
        <div className="-mx-4 min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4">
          <label className="block">
            <span className="sr-only">Titre</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre *"
              required
              className="inset w-full rounded-2xl px-4 py-2.5 text-sm font-semibold text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
            />
          </label>
          <p className="truncate px-1 font-mono text-2xs text-muninn-sub" title={incoming.url}>{incoming.url}</p>

          {duplicateOf && (
            <div role="alert" className="inset rounded-[18px] px-4 py-3">
              <p className="text-sm font-semibold text-muninn-ink">Déjà dans ta collection</p>
              <p className="text-xs text-muninn-sub">
                {listIds.length ? "Ce lien y est déjà : tu peux l'ajouter aux listes choisies." : "Ce lien y est déjà. Choisis des listes plus bas pour l'y ajouter."}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {listIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void save(true)}
                    disabled={saving}
                    className="raised-sm flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muninn-ink disabled:opacity-50"
                  >
                    <ListChecks className="h-3.5 w-3.5" />
                    {listIds.length > 1 ? "L'ajouter aux listes" : "L'ajouter à la liste"}
                  </button>
                )}
                <a
                  href={`/bookmark/${duplicateOf}`}
                  target="_blank"
                  rel="noopener"
                  className="raised-sm flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muninn-teal"
                >
                  Voir la plume <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}

          {shownMedia.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center justify-between px-1">
                <p className="text-xs font-medium text-muninn-ink/60">
                  {pageVideos.length ? "Médias" : "Images"}
                  <span className="ml-1 font-normal text-muninn-ink/35">
                    {chosen.filter((c) => shownMedia.includes(c)).length} / {shownMedia.length}
                  </span>
                </p>
                {shownMedia.length > 1 && (
                  <div className="flex gap-3">
                    <button type="button" onClick={() => setChosen(shownMedia)} className="text-2xs text-muninn-ink/50 hover:text-muninn-teal">Tout</button>
                    <button type="button" onClick={() => setChosen([])} className="text-2xs text-muninn-ink/50 hover:text-muninn-coral">Aucune</button>
                  </div>
                )}
              </div>
              <div className="inset grid max-h-52 grid-cols-4 gap-1.5 overflow-y-auto rounded-[18px] p-2">
                {pageVideos.map((v) => {
                  const on = chosen.includes(v.url)
                  return (
                    <button
                      key={v.url}
                      type="button"
                      onClick={() => {
                        toggle(setChosen, v.url)
                        setError("")
                      }}
                      aria-pressed={on}
                      aria-label="Vidéo"
                      title={v.url}
                      className={cn(
                        "relative aspect-square overflow-hidden rounded-md border-2 bg-muninn-ink/80 transition-all",
                        on ? "border-muninn-teal" : "border-transparent opacity-60 hover:opacity-100"
                      )}
                    >
                      {v.poster && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={v.poster}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                          onError={(e) => { e.currentTarget.remove() }}
                        />
                      )}
                      {/* The same badge as a video plume's card. */}
                      <span aria-hidden className="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm">
                        <Play className="ml-0.5 h-4 w-4 fill-current" />
                      </span>
                      {on && (
                        <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-muninn-teal text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </button>
                  )
                })}
                {shownImages.map((src) => {
                  const on = chosen.includes(src)
                  return (
                    <button
                      key={src}
                      type="button"
                      onClick={() => {
                        toggle(setChosen, src)
                        setError("")
                      }}
                      aria-pressed={on}
                      aria-label={on ? "Retirer cette image" : "Garder cette image"}
                      title={src}
                      className={cn(
                        "relative aspect-square overflow-hidden rounded-md border-2 transition-all",
                        on ? "border-muninn-teal" : "border-transparent opacity-60 hover:opacity-100"
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={src}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-full w-full bg-muninn-muted object-cover"
                        onError={() => setBroken((b) => [...b, src])}
                      />
                      {on && (
                        <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-muninn-teal text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <p className="mt-1 px-1 text-2xs text-muninn-ink/40">
                {pageVideos.length
                  ? "Une plume par média coché, avec les mêmes tags, collections et listes. Une vidéo cochée est copiée dans ton Muninn (2 Go au plus)."
                  : "Une plume par image cochée, avec les mêmes tags, collections et listes."}
              </p>
            </div>
          )}

          {ctx === null && (
            <div className="flex items-center gap-2 px-1 text-xs text-muninn-sub">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Chargement de tes collections…
            </div>
          )}
          {ctx === "error" && <p className="px-1 text-xs text-muninn-coral">Impossible de joindre ton Muninn.</p>}

          {ctx && typeof ctx === "object" && (
            <>
              {/* Tags */}
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 px-1 text-xs font-medium text-muninn-ink/50">
                  <Hash className="h-3.5 w-3.5" /> Tags
                </p>
                <div className="relative flex gap-2">
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        addTag()
                      }
                    }}
                    placeholder="Ajouter un tag…"
                    aria-label="Ajouter un tag"
                    className="inset min-w-0 flex-1 rounded-2xl px-4 py-2 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
                  />
                  <button type="button" onClick={() => addTag()} aria-label="Ajouter le tag" className="raised-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
                    <Plus className="h-4 w-4 text-muninn-ink/60" />
                  </button>
                  {suggestions.length > 0 && (
                    <div className="raised absolute left-0 right-12 top-full z-10 mt-2 overflow-hidden rounded-[18px] py-1">
                      {suggestions.map((t) => (
                        <button key={t.id} type="button" onClick={() => addTag(t.name)} className="flex w-full items-center px-3 py-1.5 hover:bg-muninn-muted">
                          <TagBadge name={t.name} color={t.color} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {tagNames.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {tagNames.map((name) => (
                      <TagBadge
                        key={name}
                        name={name}
                        color={ctx.tags.find((t) => t.name === name)?.color ?? "teal"}
                        onRemove={() => setTagNames(tagNames.filter((n) => n !== name))}
                      />
                    ))}
                  </div>
                )}
              </div>

              <SensitiveSwitch value={sensitive} onChange={setSensitive} url={incoming.url} />

              {ctx.collections.length > 0 && (
                <Chips label="Collections" icon={<FolderOpen className="h-3.5 w-3.5" />}>
                  {ctx.collections.map((c) => (
                    <Chip key={c.id} on={collectionIds.includes(c.id)} onClick={() => toggle(setCollectionIds, c.id)}>
                      <ItemIcon icon={c.icon} fallback="📁" />
                      {c.name}
                    </Chip>
                  ))}
                </Chips>
              )}

              {ctx.lists.length > 0 && (
                <Chips label="Listes" icon={<ListChecks className="h-3.5 w-3.5" />}>
                  {ctx.lists.map((l) => (
                    <Chip key={l.id} on={listIds.includes(l.id)} onClick={() => toggle(setListIds, l.id)}>
                      <ListIcon icon={l.icon} name={l.name} tone={l.color} size={13} />
                      {l.name}
                      {l.owner && <span className="text-muninn-sub">· @{l.owner.username}</span>}
                    </Chip>
                  ))}
                </Chips>
              )}
            </>
          )}

        </div>

        {/* Always on screen, and the error with it: below the fold it went unseen. */}
        <div className="-mx-4 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-muninn-ink/5 px-4 py-3">
          {error && (
            <p role="alert" className="raised-sm mb-1 w-full rounded-2xl px-3 py-2 text-xs font-semibold text-muninn-coral">
              {error}
            </p>
          )}
          {limit && (
            <div role="alert" className="raised-sm mb-1 flex w-full flex-wrap items-center gap-2 rounded-2xl px-3 py-2">
              <p className="min-w-0 flex-1 text-xs font-semibold text-muninn-coral">{limit}</p>
              <a href={MANAGE_PATH} target="_blank" rel="noopener" className="shrink-0 rounded-full bg-muninn-teal px-3 py-1.5 text-xs font-bold text-white">
                Passer à Muninn Cloud
              </a>
            </div>
          )}
          <button type="button" onClick={() => window.close()} className="raised-sm h-10 rounded-full px-4 text-sm font-bold text-muninn-sub hover:text-muninn-ink">
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving || !ctx || typeof ctx !== "object" || !!duplicateOf || !!limit}
            className="flex h-10 items-center gap-1.5 rounded-full bg-muninn-teal px-5 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Enregistrer
          </button>
        </div>
      </form>
    </Shell>
  )
}

function Shell({ host, children }: { host?: string; children: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col bg-muninn-paper">
      <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col px-4 pt-4">
        <header className="mb-3 flex shrink-0 items-center gap-2.5">
          <PaperRaven size={30} />
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold leading-tight text-muninn-ink">Enregistrer dans Muninn</h1>
            {host && <p className="truncate text-2xs text-muninn-sub">depuis {host}</p>}
          </div>
          <button type="button" onClick={() => window.close()} aria-label="Fermer" className="raised-sm ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full">
            <X className="h-4 w-4 text-muninn-ink/60" />
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}

function Chips({ label, icon, children }: { label: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 px-1 text-xs font-medium text-muninn-ink/50">
        {icon} {label}
      </p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
        on ? "border-muninn-teal bg-muninn-teal/15 text-muninn-teal" : "border-transparent raised-sm text-muninn-ink/60 hover:text-muninn-ink"
      )}
    >
      {children}
      {on && <X className="h-3 w-3" />}
    </button>
  )
}
