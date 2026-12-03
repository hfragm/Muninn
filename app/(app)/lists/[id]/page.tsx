"use client"

import { ArrowLeft, Flag, Lock } from "lucide-react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import { Avatar } from "@/components/Avatar"
import { ListCover } from "@/components/ListCover"
import { ListEntries } from "@/components/ListEntries"
import { ModerationNotice } from "@/components/ModerationNotice"
import { ReportDialog } from "@/components/ReportDialog"
import type { List, ListEntry } from "@/components/ListLook"
import { useToast } from "@/components/Toaster"
import { useNsfw } from "@/lib/nsfw-context"

/**
 * One list, opened from a profile or a link: the same cover and entries as
 * the Listes page. Read only unless it is mine or shared to edit; then
 * entries can be ticked, removed and the done section cleared. Editing the
 * list itself happens on /lists.
 */
export default function ListPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const toast = useToast()
  const { nsfwParam, ready } = useNsfw()
  const [info, setInfo] = useState<(Omit<List, "todo" | "doneCount"> & { moderation?: { decisionId: string; reason: string } | null }) | null>(null)
  const [reporting, setReporting] = useState(false)
  const [items, setItems] = useState<ListEntry[] | null>(null)
  const [missing, setMissing] = useState(false)
  const nsfw = nsfwParam

  const load = useCallback(() => {
    fetch(`/api/lists/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setInfo)
      .catch(() => setMissing(true))
    fetch(`/api/lists/${id}/items?nsfw=${nsfw}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setItems(Array.isArray(d) ? d : []))
      .catch(() => setItems([]))
  }, [id, nsfw])
  useEffect(() => {
    if (ready) load()
  }, [ready, load])

  const canEdit = info?.role === "owner" || info?.role === "edit"
  // The counts come from the entries: this route does not send them.
  const list: List | null = info && items ? { ...info, todo: items.filter((e) => !e.done).length, doneCount: items.filter((e) => e.done).length } : null

  const toggle = async (e: ListEntry) => {
    if (!canEdit) return
    const next = !e.done
    setItems((all) => all && all.map((x) => (x.id === e.id ? { ...x, done: next, doneAt: next ? new Date().toISOString() : null } : x)))
    const res = await fetch(`/api/lists/${id}/items/${e.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ done: next }) }).catch(() => null)
    if (!res?.ok) {
      setItems((all) => all && all.map((x) => (x.id === e.id ? e : x)))
      toast.error("Impossible de cocher cet élément.")
    }
  }
  const remove = async (e: ListEntry) => {
    if (!canEdit || !info || !confirm(`Retirer de « ${info.name} » ?\n\nLa plume est gardée.`)) return
    const res = await fetch(`/api/lists/${id}/items/${e.id}`, { method: "DELETE" }).catch(() => null)
    if (!res?.ok) return toast.error("Impossible de retirer cet élément.")
    setItems((all) => all && all.filter((x) => x.id !== e.id))
  }
  const clearDone = async () => {
    const n = items?.filter((e) => e.done).length ?? 0
    if (!canEdit || !info || !n) return
    if (!confirm(`Vider « ${info.doneLabel} » ?\n\n${n} élément${n > 1 ? "s sortent" : " sort"} de la liste ; les plumes sont gardées.`)) return
    const res = await fetch(`/api/lists/${id}/items?done=1`, { method: "DELETE" }).catch(() => null)
    if (!res?.ok) return toast.error("Impossible de vider la liste.")
    setItems((all) => all && all.filter((x) => !x.done))
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-[18px] pb-28 pt-6 sm:px-6">
        <button onClick={() => router.back()} className="mb-6 inline-flex items-center gap-1 text-sm text-muninn-sub hover:text-muninn-ink">
          <ArrowLeft className="h-4 w-4" /> Retour
        </button>
        {missing ? (
          <div className="raised rounded-[28px] p-8 text-center text-sm text-muninn-sub">
            <Lock className="mx-auto mb-3 h-6 w-6" />
            Cette liste n&apos;existe pas ou ne t&apos;est pas ouverte.
          </div>
        ) : !list ? (
          <div className="h-[132px] animate-pulse rounded-[26px] bg-muninn-muted" />
        ) : (
          <div className="flex flex-col gap-3.5">
            <div className="mb-2">
              <ListCover list={list} />
            </div>
            {list.owner ? (
              <Link href={`/u/${list.owner.username}`} className="-mt-0.5 mb-1 ml-1 flex items-center gap-2 text-[12.5px] text-muninn-sub hover:text-muninn-ink">
                <Avatar src={list.owner.avatar} name={list.owner.displayName || list.owner.username} size={22} />
                Liste de {list.owner.displayName || `@${list.owner.username}`} · {list.role === "read" ? "lecture seule" : "tu peux la modifier"}
              </Link>
            ) : list.role === "owner" ? (
              <Link href="/lists" className="-mt-0.5 mb-1 ml-1.5 text-[12.5px] text-muninn-sub hover:text-muninn-ink">
                Ta liste · la modifier dans Listes
              </Link>
            ) : null}
            {info?.moderation ? <ModerationNotice title="Cette liste est masquée par la modération : visible de toi seul." moderation={info.moderation} /> : null}
            <ListEntries list={list} items={items ?? []} canEdit={canEdit} onToggle={toggle} onRemove={remove} onClearDone={clearDone} />
            {list.role !== "owner" && (
              <button onClick={() => setReporting(true)} className="mt-2 inline-flex h-9 items-center gap-1.5 self-center rounded-full px-3 text-xs font-bold text-muninn-sub hover:text-muninn-coral">
                <Flag className="h-3.5 w-3.5" /> Signaler cette liste
              </button>
            )}
          </div>
        )}
        {reporting && <ReportDialog targetType="list" targetId={id} what="cette liste" onClose={() => setReporting(false)} />}
      </div>
    </div>
  )
}
