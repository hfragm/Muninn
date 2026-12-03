"use client"

import { Check, ExternalLink, EyeOff, Eye, Flag, Heart, Inbox, Loader2, Send, ShieldAlert, X } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useCallback, useEffect, useState } from "react"
import { Avatar } from "@/components/Avatar"
import { EmptyState } from "@/components/EmptyState"
import { LoadError } from "@/components/LoadError"
import { PageHero } from "@/components/PaperHero"
import { ReportDialog } from "@/components/ReportDialog"
import { PaperTitle } from "@/components/PaperTitle"
import { Segmented } from "@/components/Segmented"
import { useToast } from "@/components/Toaster"
import { shortDate } from "@/lib/dates"
import { fetchJson } from "@/lib/fetch-json"
import { useNsfw } from "@/lib/nsfw-context"
import { cn } from "@/lib/utils"

interface Person { id: string; username: string; displayName: string | null; avatar: string | null }
interface Share {
  id: string
  box: "received" | "sent"
  createdAt: string
  from: Person
  to: Person
  message: string | null
  reaction: "heart" | "thanks" | null
  keptBookmarkId: string | null
  available: boolean
  nsfw: boolean
  veiled: boolean
  /** Sent by me and hidden from the recipient by a moderation decision. */
  moderationId?: string | null
  plume: { id: string; title: string; url: string | null; description: string | null; image: string | null; video: string | null; type: string; favicon: string | null } | null
}
interface Collection { id: string; name: string }

type Box = "received" | "sent"
const TYPE_LABEL: Record<string, string> = { link: "Lien", article: "Article", image: "Image", note: "Note", video: "Vidéo" }
const who = (p: Person) => p.displayName || `@${p.username}`
function domain(url: string | null) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : ""
  } catch {
    return ""
  }
}

/**
 * « Reçues »: the plumes friends shared with you, live (an edit by their
 * owner shows here, a deletion reads « Plume indisponible »), and, under
 * « Envoyées », the ones you shared. Keep one to make it yours, answer with
 * a heart or a thanks. Sensitive plumes follow your NSFW mode, decided on
 * the server: hidden ones are not sent at all, veiled ones arrive as
 * placeholders and are fetched in clear only when you ask.
 */
export default function ReceivedPage() {
  // useSearchParams needs a boundary (see the Next docs on it).
  return (
    <Suspense fallback={<div className="p-6"><div className="raised h-32 animate-pulse rounded-[24px]" /></div>}>
      <Received />
    </Suspense>
  )
}

function Received() {
  const params = useSearchParams()
  const router = useRouter()
  const box: Box = params.get("box") === "sent" ? "sent" : "received"
  const { nsfwParam, ready } = useNsfw()
  const [data, setData] = useState<{ box: Box; items: Share[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [collections, setCollections] = useState<Collection[]>([])
  const items = data?.box === box ? data.items : null

  const load = useCallback(() => {
    if (!ready) return
    fetchJson<Share[]>(`/api/shares?box=${box}&nsfw=${nsfwParam}`)
      .then((d) => { setData({ box, items: d }); setFailed(false) })
      .catch(() => setFailed(true))
  }, [box, nsfwParam, ready])
  useEffect(load, [load])

  // Names only, never the veiled ones: a picker of « Collection voilée » would file a plume where nobody can read.
  useEffect(() => {
    if (!ready || box !== "received") return
    fetchJson<Collection[]>(`/api/collections?nsfw=${nsfwParam === "veil" ? "0" : nsfwParam}`).then(setCollections).catch(() => {})
  }, [box, nsfwParam, ready])

  // A notification opens /received#share-<id>: bring that one into view, once it is drawn.
  useEffect(() => {
    if (!items) return
    const id = window.location.hash.slice(1)
    if (id) document.getElementById(id)?.scrollIntoView({ block: "center", behavior: "smooth" })
  }, [items])

  const replace = (s: Share) => setData((d) => d && { ...d, items: d.items.map((x) => (x.id === s.id ? s : x)) })
  const remove = (id: string) => setData((d) => d && { ...d, items: d.items.filter((x) => x.id !== id) })

  const tabs = (
    <Segmented
      size="sm"
      fill={false}
      label="Partages"
      value={box}
      onChange={(v) => router.replace(v === "sent" ? "/received?box=sent" : "/received")}
      options={[
        { key: "received", label: "Reçues", icon: <Inbox className="h-3.5 w-3.5" /> },
        { key: "sent", label: "Envoyées", icon: <Send className="h-3.5 w-3.5" /> },
      ]}
    />
  )

  return (
    <div className="h-full overflow-y-auto">
      <div className="hidden px-6 pt-6 md:block">
        <PageHero
          kicker="Les plumes de tes amis"
          title="Reçues"
          meta={items ? `${items.length} ${box === "sent" ? "envoyée" : "reçue"}${items.length > 1 ? "s" : ""}` : undefined}
        >
          {tabs}
        </PageHero>
      </div>
      <div className="mx-auto max-w-2xl space-y-4 p-6 md:pt-0">
        <div className="space-y-3 md:hidden">
          <PaperTitle>Reçues</PaperTitle>
          {tabs}
        </div>

        {!items && failed ? (
          <LoadError message="Impossible de charger les plumes partagées." onRetry={() => { setFailed(false); load() }} />
        ) : !items ? (
          <div className="raised h-40 animate-pulse rounded-[24px]" />
        ) : items.length === 0 ? (
          box === "sent" ? (
            <EmptyState title="Rien d'envoyé" description="Ouvre une de tes plumes et choisis « Partager » pour l'envoyer à des amis." />
          ) : (
            <EmptyState title="Rien de reçu pour l'instant" description="Les plumes que tes amis te partagent arrivent ici." />
          )
        ) : (
          items.map((s) => <ShareCard key={s.id} share={s} collections={collections} onChange={replace} onRemove={remove} />)
        )}
      </div>
    </div>
  )
}

function ShareCard({
  share,
  collections,
  onChange,
  onRemove,
}: {
  share: Share
  collections: Collection[]
  onChange: (s: Share) => void
  onRemove: (id: string) => void
}) {
  const toast = useToast()
  const { nsfwParam, ensureUnlocked } = useNsfw()
  // A veiled share fetched in clear on request; it lives only in this card's state.
  const [clear, setClear] = useState<Share | null>(null)
  const [revealing, setRevealing] = useState(false)
  const [keeping, setKeeping] = useState(false)
  const [collectionId, setCollectionId] = useState("")
  const [busy, setBusy] = useState(false)
  const [reporting, setReporting] = useState(false)
  const s = clear ?? share
  const received = s.box === "received"
  const other = received ? s.from : s.to
  const p = s.plume

  async function reveal() {
    // With a code (lib/nsfw-lock.ts), it is asked first: the server refuses the reveal without it.
    if (!(await ensureUnlocked())) return
    setRevealing(true)
    try {
      const d = await fetchJson<Share>(`/api/shares/${share.id}?nsfw=veil&reveal=1`)
      if (d.veiled) throw new Error()
      setClear(d)
    } catch {
      toast.error("Impossible d'afficher ce contenu")
    } finally {
      setRevealing(false)
    }
  }

  async function keep() {
    setBusy(true)
    try {
      const res = await fetch(`/api/shares/${share.id}/keep?nsfw=${nsfwParam}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(collectionId ? { collectionId } : {}),
      })
      const body = await res.json().catch(() => null)
      if (res.status === 409 && body?.bookmarkId) {
        toast.error("Déjà dans ta collection")
        onChange({ ...share, keptBookmarkId: body.bookmarkId })
        return
      }
      if (!res.ok) throw new Error(body?.error ?? "Impossible de garder cette plume.")
      toast.success("Plume gardée dans ta collection")
      setKeeping(false)
      onChange({ ...share, keptBookmarkId: body.bookmarkId })
      if (clear) setClear({ ...clear, keptBookmarkId: body.bookmarkId })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impossible de garder cette plume.")
    } finally {
      setBusy(false)
    }
  }

  async function react(r: "heart" | "thanks") {
    const next = s.reaction === r ? null : r
    const before = share.reaction
    onChange({ ...share, reaction: next })
    if (clear) setClear({ ...clear, reaction: next })
    const res = await fetch(`/api/shares/${share.id}/react`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reaction: next }) }).catch(() => null)
    if (!res?.ok) {
      onChange({ ...share, reaction: before })
      if (clear) setClear({ ...clear, reaction: before })
      toast.error("Réaction non envoyée")
    } else if (next) toast.success(`${who(s.from)} en sera informé·e`)
  }

  async function dismiss() {
    if (!confirm(received ? "Retirer ce partage de tes plumes reçues ?" : `Annuler le partage avec ${who(s.to)} ?`)) return
    const res = await fetch(`/api/shares/${share.id}`, { method: "DELETE" }).catch(() => null)
    if (!res?.ok) return toast.error("Action impossible")
    onRemove(share.id)
  }

  const veiled = s.veiled
  return (
    <article id={`share-${s.id}`} className="raised scroll-mt-6 rounded-[24px] p-4 target:ring-2 target:ring-muninn-teal/50">
      <header className="mb-3 flex items-center gap-2.5">
        <Avatar src={other.avatar} name={other.displayName || other.username} size={32} />
        <p className="min-w-0 flex-1 text-[13px] leading-snug text-muninn-ink">
          {received ? (
            <><b>{who(s.from)}</b> t&apos;a partagé une plume</>
          ) : (
            <>Envoyée à <b>{who(s.to)}</b></>
          )}
          <span className="block font-mono text-[11px] text-muninn-sub">{shortDate(s.createdAt)}</span>
        </p>
        {!received && s.reaction ? (
          <span className="raised-sm flex h-8 items-center gap-1 rounded-full px-3 text-xs font-bold text-muninn-coral" title={s.reaction === "heart" ? "A aimé" : "Te dit merci"}>
            {s.reaction === "heart" ? <><Heart className="h-3.5 w-3.5 fill-current" /> Aimée</> : <>🙏 Merci</>}
          </span>
        ) : null}
        {received ? (
          <button onClick={() => setReporting(true)} title="Signaler" aria-label="Signaler cette plume" className="flex h-8 w-8 items-center justify-center rounded-full text-muninn-sub hover:text-muninn-coral">
            <Flag className="h-4 w-4" />
          </button>
        ) : null}
        <button onClick={() => void dismiss()} title={received ? "Retirer" : "Annuler le partage"} aria-label={received ? "Retirer ce partage" : "Annuler le partage"} className="flex h-8 w-8 items-center justify-center rounded-full text-muninn-sub hover:text-muninn-coral">
          <X className="h-4 w-4" />
        </button>
      </header>

      {!received && s.moderationId ? (
        <p className="inset mb-3 flex items-start gap-2 rounded-[16px] px-3.5 py-2.5 text-sm text-muninn-ink" role="note">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-muninn-coral" />
          <span>
            Masquée par la modération : {who(s.to)} ne la voit plus.{" "}
            <Link href={`/decisions/${s.moderationId}`} className="font-bold text-muninn-teal hover:underline">Voir la décision</Link>
          </span>
        </p>
      ) : null}

      {s.message ? <p className="inset mb-3 w-fit max-w-full break-words rounded-[16px] px-3.5 py-2 text-sm italic text-muninn-ink/80">« {s.message} »</p> : null}

      {!s.available || !p ? (
        <div className="inset flex items-center gap-3 rounded-[18px] px-4 py-5 text-sm text-muninn-sub">
          <EyeOff className="h-4 w-4 shrink-0" />
          Plume indisponible : {received ? `${who(s.from)} l'a supprimée` : "tu l'as supprimée"}.
        </div>
      ) : (
        <div className="overflow-hidden rounded-[18px] bg-muninn-muted/40">
          {p.image ? (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image} alt={veiled ? "Contenu voilé" : p.title} className="max-h-[420px] w-full object-cover" style={veiled ? { filter: "blur(18px)", transform: "scale(1.1)" } : undefined} />
              <span className="glass absolute left-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-2xs font-bold text-white">{TYPE_LABEL[p.type] ?? p.type}</span>
            </div>
          ) : null}
          <div className="space-y-1.5 p-4">
            {!p.image ? <p className="font-mono text-[11px] uppercase tracking-wider text-muninn-sub">{TYPE_LABEL[p.type] ?? p.type}</p> : null}
            <h2 className="text-lg font-bold leading-snug text-muninn-ink">{p.title}</h2>
            {p.description ? <p className="line-clamp-4 text-sm text-muninn-ink/70">{p.description}</p> : null}
            {p.url ? (
              <a href={p.url} target="_blank" rel="noopener noreferrer" className="flex w-fit items-center gap-1.5 text-sm font-semibold text-muninn-teal hover:underline">
                <ExternalLink className="h-3.5 w-3.5" /> {domain(p.url) || p.url}
              </a>
            ) : null}
            {veiled ? (
              <button onClick={() => void reveal()} disabled={revealing} className="raised-sm mt-1 flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-ink">
                {revealing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />} Afficher le contenu voilé
              </button>
            ) : clear ? (
              <button onClick={() => setClear(null)} className="raised-sm mt-1 flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-ink">
                <EyeOff className="h-3.5 w-3.5" /> Revoiler
              </button>
            ) : null}
          </div>
        </div>
      )}

      {received ? (
        <footer className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => void react("heart")}
            aria-pressed={s.reaction === "heart"}
            className={cn("flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition-transform active:scale-95", s.reaction === "heart" ? "bg-muninn-coral text-white" : "raised-sm text-muninn-ink")}
          >
            <Heart className={cn("h-3.5 w-3.5", s.reaction === "heart" && "fill-current")} /> J&apos;aime
          </button>
          <button
            onClick={() => void react("thanks")}
            aria-pressed={s.reaction === "thanks"}
            className={cn("flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition-transform active:scale-95", s.reaction === "thanks" ? "bg-muninn-teal text-white" : "raised-sm text-muninn-ink")}
          >
            🙏 Merci
          </button>
          <span className="flex-1" />
          {s.keptBookmarkId ? (
            <Link href={`/bookmark/${s.keptBookmarkId}`} className="flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-teal hover:underline">
              <Check className="h-3.5 w-3.5" /> Gardée : ouvrir ma copie
            </Link>
          ) : s.available && !keeping ? (
            <button onClick={() => setKeeping(true)} className="flex h-9 items-center gap-1.5 rounded-full bg-muninn-teal px-4 text-xs font-bold text-white transition-transform active:scale-95">
              Garder
            </button>
          ) : null}
        </footer>
      ) : null}

      {received && keeping && !s.keptBookmarkId ? (
        <div className="inset mt-3 flex flex-wrap items-center gap-2 rounded-[18px] p-2.5">
          <label htmlFor={`col-${s.id}`} className="pl-1.5 text-xs font-bold text-muninn-sub">Dans</label>
          <select
            id={`col-${s.id}`}
            value={collectionId}
            onChange={(e) => setCollectionId(e.target.value)}
            className="raised-sm h-9 min-w-0 flex-1 rounded-full bg-muninn-paper px-3 text-sm text-muninn-ink focus:outline-none"
          >
            <option value="">Aucune collection</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <button onClick={() => setKeeping(false)} className="h-9 rounded-full px-3 text-xs font-bold text-muninn-sub hover:text-muninn-ink">Annuler</button>
          <button onClick={() => void keep()} disabled={busy} className="flex h-9 items-center gap-1.5 rounded-full bg-muninn-teal px-4 text-xs font-bold text-white transition-transform active:scale-95 disabled:opacity-50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Garder
          </button>
        </div>
      ) : null}
      {reporting ? (
        <ReportDialog
          targetType="share"
          targetId={share.id}
          what="cette plume"
          block={{ userId: s.from.id, name: who(s.from) }}
          onClose={() => setReporting(false)}
          onBlocked={() => onRemove(share.id)}
        />
      ) : null}
    </article>
  )
}
