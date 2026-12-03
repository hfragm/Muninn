"use client"

import { Bell, CheckCheck, Inbox } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import { Avatar } from "@/components/Avatar"
import { EmptyState } from "@/components/EmptyState"
import { LoadError } from "@/components/LoadError"
import { PageHero } from "@/components/PaperHero"
import { PaperTitle } from "@/components/PaperTitle"
import { useToast } from "@/components/Toaster"
import { shortDate } from "@/lib/dates"
import { fetchJson } from "@/lib/fetch-json"
import { useNsfw } from "@/lib/nsfw-context"
import { refreshUnread } from "@/lib/use-unread"

interface Item {
  id: string
  type: string
  read: boolean
  at: string
  actor: { id: string; username: string; displayName: string | null; avatar: string | null } | null
  text: string
  message: string | null
  href: string
}

/** « à l'instant », « il y a 5 min », « il y a 3 h », then the date. */
function when(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return "à l'instant"
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`
  return shortDate(iso)
}

/**
 * Notifications: what friends did that concerns you, newest first. A line
 * opens what it is about (the plume in « Reçues », the list, the friends
 * page) and is marked read on the way. The server writes each line for the
 * NSFW view sent with the request: a sensitive plume is never named here
 * unless it may be shown.
 */
export default function NotificationsPage() {
  const router = useRouter()
  const toast = useToast()
  const { nsfwParam, ready } = useNsfw()
  const [data, setData] = useState<{ items: Item[]; unread: number } | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    if (!ready) return
    fetchJson<{ items: Item[]; unread: number }>(`/api/notifications?nsfw=${nsfwParam}`)
      .then((d) => { setData(d); setFailed(false) })
      .catch(() => setFailed(true))
  }, [nsfwParam, ready])
  useEffect(load, [load])

  async function markRead(body: { ids: string[] } | { all: true }) {
    const res = await fetch(`/api/notifications?nsfw=${nsfwParam}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null)
    if (!res?.ok) throw new Error()
    void refreshUnread()
  }

  async function open(item: Item) {
    if (!item.read) {
      setData((d) => d && { unread: Math.max(0, d.unread - 1), items: d.items.map((i) => (i.id === item.id ? { ...i, read: true } : i)) })
      await markRead({ ids: [item.id] }).catch(() => {})
    }
    router.push(item.href)
  }

  async function readAll() {
    try {
      await markRead({ all: true })
      setData((d) => d && { unread: 0, items: d.items.map((i) => ({ ...i, read: true })) })
    } catch {
      toast.error("Impossible de tout marquer comme lu")
    }
  }

  // « Reçues » has no row of its own in the menu (it would no longer fit a
  // laptop screen): it is reached from here, from Amis and from each share.
  const readAllButton = (
    <div className="flex flex-wrap items-center gap-2">
      <Link href="/received" className="raised-sm flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-prune transition-transform active:scale-95">
        <Inbox className="h-3.5 w-3.5" /> Plumes reçues
      </Link>
      {data && data.unread > 0 ? (
        <button onClick={readAll} className="raised-sm flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-ink transition-transform active:scale-95">
          <CheckCheck className="h-3.5 w-3.5" /> Tout marquer comme lu
        </button>
      ) : null}
    </div>
  )

  return (
    <div className="h-full overflow-y-auto">
      <div className="hidden px-6 pt-6 md:block">
        <PageHero
          kicker="Ce que tes amis ont fait"
          title="Notifications"
          meta={data ? (data.unread ? `${data.unread} non lue${data.unread > 1 ? "s" : ""}` : "Tout est lu") : undefined}
        >
          {readAllButton}
        </PageHero>
      </div>
      <div className="mx-auto max-w-2xl space-y-4 p-6 md:pt-0">
        <div className="space-y-3 md:hidden">
          <PaperTitle>Notifications</PaperTitle>
          {readAllButton}
        </div>

        {!data && failed ? (
          <LoadError message="Impossible de charger tes notifications." onRetry={() => { setFailed(false); load() }} />
        ) : !data ? (
          <div className="raised h-32 animate-pulse rounded-[24px]" />
        ) : data.items.length === 0 ? (
          <EmptyState title="Rien de neuf" description="Quand un ami te partage une plume, répond à ta demande ou touche à une liste partagée, ça s'affiche ici." />
        ) : (
          <ul className="raised divide-y divide-muninn-muted rounded-[24px] p-2">
            {data.items.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => void open(item)}
                  className="flex w-full items-start gap-3 rounded-[18px] px-3 py-3 text-left transition-colors hover:bg-muninn-ink/[0.045]"
                >
                  {item.actor ? (
                    <Avatar src={item.actor.avatar} name={item.actor.displayName || item.actor.username} size={40} />
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muninn-teal/15 text-muninn-teal">
                      <Bell className="h-4 w-4" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm leading-snug ${item.read ? "text-muninn-ink/70" : "font-bold text-muninn-ink"}`}>{item.text}</span>
                    {item.message ? (
                      <span className="inset mt-1.5 block w-fit max-w-full break-words rounded-[14px] px-3 py-1.5 text-[13px] italic text-muninn-ink/80">« {item.message} »</span>
                    ) : null}
                    <span className="mt-1 block font-mono text-[11px] text-muninn-sub">{when(item.at)}</span>
                  </span>
                  {item.read ? null : <span aria-label="Non lue" className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-muninn-coral" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
