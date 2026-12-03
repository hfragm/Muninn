"use client"

import { Check, ListChecks, Plus } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { ListIcon, type List } from "./ListLook"
import { useToast } from "./Toaster"
import { cn } from "@/lib/utils"

type Row = List & { contains?: boolean; done?: boolean }

/**
 * Which lists this plume is in, and a tap to put it in or take it out, as on
 * the phone's plume screen. Lists shared read-only are left out: nothing can
 * be added to them.
 */
export function PlumeLists({ bookmarkId }: { bookmarkId: string }) {
  const [lists, setLists] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const toast = useToast()

  useEffect(() => {
    let live = true
    fetch(`/api/lists?bookmark=${encodeURIComponent(bookmarkId)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d: Row[]) => { if (live) setLists(Array.isArray(d) ? d.filter((l) => l.role !== "read") : []) })
      .catch(() => { if (live) setLists([]) })
    return () => { live = false }
  }, [bookmarkId])

  async function toggle(list: Row) {
    if (busy) return
    const into = !list.contains
    setBusy(list.id)
    const res = await fetch(
      into ? `/api/lists/${list.id}/items` : `/api/lists/${list.id}/items/${bookmarkId}`,
      into
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookmarkIds: [bookmarkId] }) }
        : { method: "DELETE" }
    ).catch(() => null)
    setBusy(null)
    // Taking out an entry that is already gone is the state we wanted.
    if (!res || (!res.ok && !(res.status === 404 && !into))) {
      toast.error(into ? "Impossible de l'ajouter à cette liste" : "Impossible de la retirer de cette liste")
      return
    }
    setLists((all) => all?.map((l) => (l.id === list.id ? { ...l, contains: into, done: into ? l.done : false } : l)) ?? null)
  }

  if (!lists) return null

  return (
    <section className="mt-6">
      <h2 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">
        <ListChecks className="h-3.5 w-3.5" /> Listes
      </h2>
      {lists.length === 0 ? (
        <p className="text-sm text-muninn-sub">
          Aucune liste pour l&apos;instant.{" "}
          <Link href="/lists" className="font-semibold text-muninn-teal hover:underline">
            Créer une liste
          </Link>
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {lists.map((list) => (
            <button
              key={list.id}
              type="button"
              aria-pressed={!!list.contains}
              disabled={busy === list.id}
              onClick={() => void toggle(list)}
              title={list.contains ? `Retirer de « ${list.name} »` : `Ajouter à « ${list.name} »`}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-opacity disabled:opacity-50",
                list.contains
                  ? "border-muninn-teal bg-muninn-teal/15 text-muninn-teal"
                  : "border-transparent raised-sm text-muninn-ink/60 hover:text-muninn-ink"
              )}
            >
              <ListIcon icon={list.icon} name={list.name} tone={list.color} size={13} />
              {list.name}
              {list.owner ? <span className="text-muninn-sub">· @{list.owner.username}</span> : null}
              {list.contains ? <Check className="ml-0.5 h-3 w-3" /> : <Plus className="ml-0.5 h-3 w-3 opacity-60" />}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
