"use client"

/* eslint-disable @next/next/no-img-element -- small thumbnails from the user's own media, sized by CSS */
import Link from "next/link"
import { useEffect, useState } from "react"
import { ListIcon, listLook, type List } from "@/components/ListLook"
import { useNsfw, type Veilable } from "@/lib/nsfw-context"

/**
 * The small live cards on the right of the desktop page headers (PageHero's
 * `aside`): one per page, each showing something of the user's own, never
 * decoration. Same paper as the rest: raised card, mono kicker, bold title.
 */

const card = "raised block rounded-[28px] p-4 transition-transform hover:-translate-y-0.5"
const kicker = "font-mono text-[10.5px] uppercase tracking-[0.16em] text-muninn-sub"

function host(url?: string | null) {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return null
  }
}

interface Memory {
  kind: "onThisDay" | "random" | "none"
  count?: number
  bookmark?: Veilable & { id: string; title: string; image?: string | null; url?: string | null; type?: string; createdAt: string }
}

/** Home: a plume saved on this day in an earlier year, or an older one picked at random. */
export function MemoryCard() {
  const { nsfwParam, isVeiled, ready } = useNsfw()
  const [memory, setMemory] = useState<Memory | null>(null)
  const [now] = useState(() => Date.now())
  useEffect(() => {
    if (!ready) return
    let alive = true
    fetch(`/api/bookmarks/memory?nsfw=${nsfwParam}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setMemory(d))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [nsfwParam, ready])
  const b = memory?.bookmark
  if (!b) return null
  const when = new Date(b.createdAt)
  const days = Math.floor((now - when.getTime()) / 86400000)
  const label =
    memory.kind === "onThisDay"
      ? `Ce jour-là · ${when.getFullYear()}${(memory.count ?? 1) > 1 ? ` · ${memory.count} plumes` : ""}`
      : `Il y a ${days} jours`
  const veiled = isVeiled(b)
  return (
    <Link href={`/bookmark/${b.id}`} className={`${card} flex items-center gap-4`}>
      <div className="inset h-[92px] w-[92px] shrink-0 overflow-hidden rounded-[20px]">
        {b.image ? <img src={b.image} alt="" className={`h-full w-full object-cover ${veiled ? "scale-110 blur-xl" : ""}`} /> : null}
      </div>
      <div className="min-w-0">
        <p className={kicker}>{label}</p>
        <p className="mt-1.5 line-clamp-2 text-[15px] font-extrabold leading-snug text-muninn-ink">{veiled ? "Plume voilée" : b.title}</p>
        <p className="mt-1 truncate text-xs text-muninn-sub">{host(b.url) ?? "Souvenir de ta collection"}</p>
      </div>
    </Link>
  )
}

interface Folder {
  id: string
  name: string
  bookmarkCount?: number
  previewImages?: string[]
  previewNsfw?: boolean[]
  lastAddedAt?: string | null
}

/** Collections: the folder that received a plume last, its latest images fanned out. */
export function RecentFolderCard({ collections, onOpen }: { collections: Folder[]; onOpen: (id: string) => void }) {
  const { mode } = useNsfw()
  const [now] = useState(() => Date.now())
  const folder = [...collections].filter((c) => c.lastAddedAt).sort((a, b) => (b.lastAddedAt ?? "").localeCompare(a.lastAddedAt ?? ""))[0]
  if (!folder) return null
  const images = (folder.previewImages ?? []).slice(0, 3)
  const days = Math.floor((now - new Date(folder.lastAddedAt!).getTime()) / 86400000)
  const when = days <= 0 ? "aujourd'hui" : days === 1 ? "hier" : `il y a ${days} jours`
  return (
    <button type="button" onClick={() => onOpen(folder.id)} className={`${card} flex w-full items-center gap-4 text-left`}>
      <div className="relative h-[92px] w-[104px] shrink-0">
        {images.length ? (
          images.map((src, i) => (
            <div
              key={src + i}
              className="absolute top-1 h-[84px] w-[64px] overflow-hidden rounded-[14px] border-2 border-muninn-paper shadow-[0_8px_16px_rgba(30,27,58,0.22)]"
              style={{ left: i * 20, transform: `rotate(${(i - (images.length - 1) / 2) * 9}deg)`, zIndex: i }}
            >
              <img src={src} alt="" className={`h-full w-full object-cover ${mode === "veiled" && folder.previewNsfw?.[i] ? "scale-110 blur-xl" : ""}`} />
            </div>
          ))
        ) : (
          <div className="inset h-full w-full rounded-[20px]" />
        )}
      </div>
      <div className="min-w-0">
        <p className={kicker}>Dernier ajout</p>
        <p className="mt-1.5 truncate text-[15px] font-extrabold text-muninn-ink">{folder.name}</p>
        <p className="mt-1 text-xs text-muninn-sub">
          {folder.bookmarkCount ?? 0} plume{(folder.bookmarkCount ?? 0) > 1 ? "s" : ""} · {when}
        </p>
      </div>
    </button>
  )
}

/** Listes: where each list stands, the fullest first; a click opens it. */
export function ListsProgressCard({ lists, onOpen }: { lists: List[]; onOpen: (id: string) => void }) {
  const top = [...lists].filter((l) => l.todo + l.doneCount > 0).sort((a, b) => b.todo - a.todo).slice(0, 3)
  if (!top.length) return null
  return (
    <div className="raised rounded-[28px] p-4">
      <p className={`${kicker} mb-2 px-1`}>Où en sont tes listes</p>
      {top.map((l) => {
        const total = l.todo + l.doneCount
        const tone = listLook(l.icon, l.name, l.color).tone
        return (
          <button key={l.id} type="button" onClick={() => onOpen(l.id)} className="flex w-full items-center gap-3 rounded-2xl px-1 py-1.5 text-left transition-colors hover:bg-muninn-ink/[0.04]">
            <ListIcon icon={l.icon} name={l.name} tone={l.color} size={18} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[13.5px] font-bold text-muninn-ink">{l.name}</span>
                <span className="shrink-0 font-mono text-[11px] text-muninn-sub">{l.todo} à faire</span>
              </div>
              <div className="inset mt-1 h-1.5 overflow-hidden rounded-full">
                <div className="h-full rounded-full" style={{ width: `${(l.doneCount / total) * 100}%`, background: tone.base }} />
              </div>
            </div>
          </button>
        )
      })}
    </div>
  )
}

/** Tags: the most used ones, each a way into the plumes it holds. */
export function TopTagsCard({ tags }: { tags: { id: string; name: string; color: string; bookmarkCount?: number }[] }) {
  const top = [...tags].filter((t) => (t.bookmarkCount ?? 0) > 0).sort((a, b) => (b.bookmarkCount ?? 0) - (a.bookmarkCount ?? 0)).slice(0, 6)
  if (!top.length) return null
  return (
    <div className="raised rounded-[28px] p-4">
      <p className={`${kicker} mb-3 px-1`}>Les plus utilisés</p>
      <div className="flex flex-wrap gap-2">
        {top.map((t) => (
          <Link key={t.id} href={`/?tag=${encodeURIComponent(t.name)}`} className="raised-sm inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muninn-ink transition-transform active:scale-95">
            <span className="h-2 w-2 rounded-full" style={{ background: t.color }} />
            {t.name}
            <span className="font-mono text-[10.5px] font-normal text-muninn-sub">{t.bookmarkCount}</span>
          </Link>
        ))}
      </div>
    </div>
  )
}
