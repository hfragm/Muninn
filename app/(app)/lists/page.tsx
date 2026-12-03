"use client"

import { ArrowUpDown, Pencil, Plus } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { Avatar } from "@/components/Avatar"
import { ListCover } from "@/components/ListCover"
import { ListEntries } from "@/components/ListEntries"
import { ListIcon, listLook, type List, type ListEntry } from "@/components/ListLook"
import { ListSheet } from "@/components/ListSheet"
import { LoadError } from "@/components/LoadError"
import { ReorderSheet } from "@/components/ReorderSheet"
import { ListTabs, useLongPress } from "@/components/ListTabs"
import { PageHero } from "@/components/PaperHero"
import { ListsColumn } from "@/components/ListsColumn"
import { PaperTitle } from "@/components/PaperTitle"
import { useToast } from "@/components/Toaster"
import { useNsfw } from "@/lib/nsfw-context"

/**
 * The checklists, as on the phone (mobile/src/app/(tabs)/lists.tsx): À
 * acheter, À cuisiner, À visiter, À essayer, and any you make, then the ones
 * friends share with you. Each entry is a plume; ticking it marks it bought,
 * cooked, visited… with the date, and moves it to the done section.
 */
export default function ListsPage() {
  const toast = useToast()
  const { nsfwParam, ready } = useNsfw()
  const [lists, setLists] = useState<List[] | null>(null)
  const [current, setCurrent] = useState<string | null>(null)
  const [entries, setEntries] = useState<{ listId: string; items: ListEntry[] } | null>(null)
  /** A failed load used to fall back to [], which read as « Aucune liste » or an empty list. */
  const [listsFailed, setListsFailed] = useState(false)
  const [entriesFailed, setEntriesFailed] = useState<string | null>(null)
  const [editing, setEditing] = useState<List | null | undefined>(undefined)
  const [ordering, setOrdering] = useState(false)

  const list = lists?.find((l) => l.id === current) ?? lists?.[0] ?? null
  const listId = list?.id
  const nsfw = nsfwParam

  const loadLists = useCallback(
    () =>
      fetch(`/api/lists?nsfw=${nsfw}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => { setLists(Array.isArray(d) ? d : []); setListsFailed(false) })
        // Lists already on screen stay; only a first load that fails says so.
        .catch(() => setListsFailed(true)),
    [nsfw]
  )
  const loadEntries = useCallback(
    (id: string) =>
      fetch(`/api/lists/${id}/items?nsfw=${nsfw}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => { setEntries({ listId: id, items: Array.isArray(d) ? d : [] }); setEntriesFailed(null) })
        .catch(() => setEntriesFailed(id)),
    [nsfw]
  )

  // The NSFW choice must be known before the first fetch, or hidden plumes could flash.
  useEffect(() => {
    if (ready) void loadLists()
  }, [ready, loadLists])
  useEffect(() => {
    if (ready && listId) void loadEntries(listId)
  }, [ready, listId, loadEntries])

  // Back on the tab: the entries may have changed elsewhere (ticked on the phone).
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== "visible" || !ready) return
      void loadLists()
      if (listId) void loadEntries(listId)
    }
    document.addEventListener("visibilitychange", onShow)
    return () => document.removeEventListener("visibilitychange", onShow)
  }, [ready, listId, loadLists, loadEntries])

  const items = entries && entries.listId === listId ? entries.items : null
  const done = items?.filter((e) => e.done) ?? []

  const bumpCounts = (id: string, dTodo: number, dDone: number) =>
    setLists((ls) => ls?.map((l) => (l.id === id ? { ...l, todo: l.todo + dTodo, doneCount: l.doneCount + dDone } : l)) ?? ls)

  // A list shared with me to read: I can look, not touch.
  const canEdit = list?.role !== "read"
  const isMine = !list?.role || list.role === "owner"
  const coverPress = useLongPress(list && isMine ? () => setEditing(list) : undefined)

  const toggle = async (e: ListEntry) => {
    if (!list || !canEdit) return
    const next = !e.done
    // Optimistic: the tick lands at once, and is undone if the server refuses.
    setEntries((s) => s && { ...s, items: s.items.map((x) => (x.id === e.id ? { ...x, done: next, doneAt: next ? new Date().toISOString() : null } : x)) })
    bumpCounts(list.id, next ? -1 : 1, next ? 1 : -1)
    const res = await fetch(`/api/lists/${list.id}/items/${e.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ done: next }) }).catch(() => null)
    if (!res?.ok) {
      setEntries((s) => s && { ...s, items: s.items.map((x) => (x.id === e.id ? e : x)) })
      bumpCounts(list.id, next ? 1 : -1, next ? -1 : 1)
      toast.error("Impossible de cocher cet élément.")
    }
  }

  const removeEntry = async (e: ListEntry) => {
    if (!list || !canEdit) return
    if (!confirm(`Retirer de « ${list.name} » ?\n\nLa plume est gardée.`)) return
    const res = await fetch(`/api/lists/${list.id}/items/${e.id}`, { method: "DELETE" }).catch(() => null)
    if (!res?.ok) return toast.error("Impossible de retirer cet élément.")
    setEntries((s) => s && { ...s, items: s.items.filter((x) => x.id !== e.id) })
    bumpCounts(list.id, e.done ? 0 : -1, e.done ? -1 : 0)
  }

  // Selection, as on the phone: long press (or « Sélectionner ») starts it,
  // « Tout » picks every entry, « Retirer » takes them out in one go.
  const [selected, setSelected] = useState<Set<string> | null>(null)
  useEffect(() => setSelected(null), [listId])
  const toggleSelected = (id: string) =>
    setSelected((s) => {
      const next = new Set(s ?? [])
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const removeSelected = async () => {
    if (!list || !selected?.size || !canEdit) return
    const ids = [...selected]
    const n = ids.length
    if (!confirm(`Retirer ${n} plume${n > 1 ? "s" : ""} de « ${list.name} » ?\n\nLes plumes sont gardées, elles sortent seulement de la liste.`)) return
    const res = await fetch(`/api/lists/${list.id}/items`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ bookmarkIds: ids }) }).catch(() => null)
    if (!res?.ok) return toast.error("Impossible de retirer ces plumes.")
    const gone = new Set(ids)
    const removedTodo = (items ?? []).filter((x) => gone.has(x.id) && !x.done).length
    setEntries((s) => s && { ...s, items: s.items.filter((x) => !gone.has(x.id)) })
    bumpCounts(list.id, -removedTodo, -(n - removedTodo))
    setSelected(null)
    toast.success(`${n} plume${n > 1 ? "s" : ""} retirée${n > 1 ? "s" : ""}`)
  }

  const clearDone = async () => {
    if (!list || !done.length || !canEdit) return
    if (!confirm(`Vider « ${list.doneLabel} » ?\n\n${done.length} élément${done.length > 1 ? "s sortent" : " sort"} de la liste ; les plumes sont gardées.`)) return
    const res = await fetch(`/api/lists/${list.id}/items?done=1`, { method: "DELETE" }).catch(() => null)
    if (!res?.ok) return toast.error("Impossible de vider la liste.")
    setEntries((s) => s && { ...s, items: s.items.filter((x) => !x.done) })
    bumpCounts(list.id, 0, -done.length)
  }

  const tone = list ? listLook(list.icon, list.name, list.color).tone : null

  return (
    <div className="h-full overflow-y-auto">
      {/* Desktop: the hero spans the page, the lists stay in their column below. */}
      <div className="hidden px-6 pt-6 md:block">
        <PageHero
          scene="garden"
          kicker="À cocher"
          title="Listes"
          meta={
            lists?.length
              ? `${lists.length} liste${lists.length > 1 ? "s" : ""} · ${lists.reduce((n, l) => n + l.todo, 0)} à faire`
              : undefined
          }
        >
          <button
            type="button"
            onClick={() => setEditing(null)}
            aria-label="Créer une liste"
            title="Créer une liste"
            className="raised-sm flex h-[46px] w-[46px] items-center justify-center rounded-full text-muninn-ink transition-transform hover:scale-105 active:scale-95"
          >
            <Plus className="h-5 w-5" strokeWidth={2.2} />
          </button>
        </PageHero>
      </div>
      <div className="mx-auto max-w-2xl px-[18px] pb-28 pt-6 sm:px-6 md:max-w-6xl md:pt-0">
        {/* Phones: the title centred on the page: the + sits on the right, the same room kept free on the left. */}
        <div className="relative flex items-center justify-center px-[54px] md:hidden">
          <PaperTitle>Listes</PaperTitle>
          <button
            type="button"
            onClick={() => setEditing(null)}
            aria-label="Créer une liste"
            title="Créer une liste"
            className="raised absolute right-0 flex h-[46px] w-[46px] items-center justify-center rounded-full text-muninn-ink transition-transform active:scale-95"
          >
            <Plus className="h-5 w-5" strokeWidth={2.2} />
          </button>
        </div>
        {lists?.length ? (
          <p className="mt-1.5 text-center font-mono text-[11px] tracking-[0.4px] text-muninn-sub md:hidden">
            {lists.length} LISTE{lists.length > 1 ? "S" : ""} · {lists.reduce((n, l) => n + l.todo, 0)} À FAIRE
          </p>
        ) : null}

        {lists === null && listsFailed ? (
          <LoadError message="Impossible de charger tes listes." onRetry={() => { setListsFailed(false); void loadLists() }} />
        ) : lists === null ? (
          <div className="mt-6 space-y-4">
            <div className="flex gap-2.5">
              {[110, 140, 120].map((w) => (
                <div key={w} className="raised-sm h-[38px] animate-pulse rounded-full" style={{ width: w }} />
              ))}
            </div>
            <div className="h-[132px] animate-pulse rounded-[26px] bg-muninn-muted" />
          </div>
        ) : (
          // On a computer: the open list takes the main column, every list sits in
          // a roomy column on the right; on a phone, the tabs above it.
          <div className="md:grid md:grid-cols-[minmax(0,1fr)_340px] md:items-start md:gap-10">
            {/* Room around the tabs so their relief is not clipped by the scroller. */}
            <div className="-mx-[18px] overflow-x-auto px-[18px] pb-[18px] pt-3.5 [scrollbar-width:none] sm:-mx-6 sm:px-6 md:hidden">
              <div className="flex w-max gap-2.5">
                <ListTabs lists={lists} current={list?.id ?? null} onPick={setCurrent} onEdit={(l) => setEditing(l)} />
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="raised-sm flex h-[38px] shrink-0 items-center gap-[5px] rounded-full px-3.5 text-[13px] font-extrabold text-muninn-teal transition-transform active:scale-[0.93]"
                >
                  <Plus className="h-[15px] w-[15px]" strokeWidth={2.6} />
                  Nouvelle
                </button>
                {lists.filter((l) => !l.role || l.role === "owner").length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setOrdering(true)}
                    aria-label="Réorganiser les listes"
                    title="Réorganiser les listes"
                    className="raised-sm flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full text-muninn-ink transition-transform active:scale-[0.93]"
                  >
                    <ArrowUpDown className="h-4 w-4" strokeWidth={2.4} />
                  </button>
                ) : null}
              </div>
            </div>

            {!list ? (
              <p className="mt-10 text-center text-sm text-muninn-sub">Aucune liste. Crée-en une avec « Nouvelle ».</p>
            ) : (
              <div className="flex flex-col gap-3.5">
                <div {...coverPress} className="mb-2 select-none" title={isMine ? "Appui long ou clic droit pour modifier la liste" : undefined}>
                  <ListCover
                    list={list}
                    action={isMine ? { icon: <Pencil className="h-[18px] w-[18px]" strokeWidth={2.2} />, label: `Modifier « ${list.name} »`, onClick: () => setEditing(list) } : undefined}
                  />
                </div>
                {list.owner ? (
                  <Link href={`/u/${list.owner.username}`} className="-mt-0.5 mb-1 ml-1 flex items-center gap-2 text-[12.5px] text-muninn-sub hover:text-muninn-ink">
                    <Avatar src={list.owner.avatar} name={list.owner.displayName || list.owner.username} size={22} />
                    Liste de {list.owner.displayName || `@${list.owner.username}`} · {list.role === "read" ? "lecture seule" : "tu peux la modifier"}
                  </Link>
                ) : list.sharedWith ? (
                  <button type="button" onClick={() => setEditing(list)} className="-mt-0.5 mb-1 ml-1.5 text-left text-[12.5px] text-muninn-sub hover:text-muninn-ink">
                    Partagée avec {list.sharedWith} ami{list.sharedWith > 1 ? "s" : ""} · <span style={{ color: tone?.base }}>gérer</span>
                  </button>
                ) : null}

                {items === null && entriesFailed === list.id ? (
                  <LoadError message="Impossible de charger cette liste." onRetry={() => { setEntriesFailed(null); void loadEntries(list.id) }} />
                ) : items === null ? (
                  <div className="flex flex-col gap-3.5">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="raised-sm h-[74px] animate-pulse rounded-[22px]" />
                    ))}
                  </div>
                ) : (
                  <>
                    {canEdit && items.length > 0 ? (
                      <div className="mb-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setSelected(selected ? null : new Set())}
                          className="raised-sm h-8 rounded-full px-3.5 text-[13px] font-bold text-muninn-sub hover:text-muninn-ink"
                        >
                          {selected ? "Terminer" : "Sélectionner"}
                        </button>
                      </div>
                    ) : null}
                    <ListEntries
                      key={list.id}
                      list={list}
                      items={items}
                      canEdit={canEdit}
                      onToggle={toggle}
                      onRemove={removeEntry}
                      onClearDone={clearDone}
                      selected={selected}
                      onSelect={canEdit ? toggleSelected : undefined}
                    />
                  </>
                )}
              </div>
            )}
            <aside className="hidden md:sticky md:top-6 md:block">
              <ListsColumn
                lists={lists}
                current={list?.id ?? null}
                onPick={setCurrent}
                onEdit={(l) => setEditing(l)}
                onCreate={() => setEditing(null)}
                onReorder={lists.filter((l) => !l.role || l.role === "owner").length > 1 ? () => setOrdering(true) : undefined}
              />
            </aside>
          </div>
        )}
      </div>

      {selected && list ? (
        // The selection bar, floating at the bottom as on the phone.
        <div className="raised fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full p-2">
          <button type="button" onClick={() => setSelected(null)} className="rounded-full px-3 py-2 text-sm font-bold text-muninn-sub hover:text-muninn-ink">
            Annuler
          </button>
          <span className="min-w-[120px] text-center text-sm font-extrabold text-muninn-ink">
            {selected.size} sélectionnée{selected.size > 1 ? "s" : ""}
          </span>
          <button
            type="button"
            onClick={() => setSelected(selected.size === (items?.length ?? 0) && selected.size > 0 ? new Set() : new Set((items ?? []).map((x) => x.id)))}
            className="rounded-full px-3 py-2 text-sm font-bold text-muninn-teal"
          >
            {selected.size === (items?.length ?? 0) && selected.size > 0 ? "Aucune" : "Tout sélectionner"}
          </button>
          <button
            type="button"
            onClick={removeSelected}
            disabled={!selected.size}
            className="rounded-full bg-muninn-coral px-4 py-2 text-sm font-extrabold text-white transition-opacity disabled:opacity-40 active:scale-95"
          >
            Retirer
          </button>
        </div>
      ) : null}

      {ordering && lists ? (
        <ReorderSheet
          title="Ordre des listes"
          endpoint="/api/lists/order"
          items={lists.filter((l) => !l.role || l.role === "owner").map((l) => ({ id: l.id, name: l.name, icon: <ListIcon icon={l.icon} name={l.name} tone={l.color} size={20} /> }))}
          onClose={() => setOrdering(false)}
          onSaved={() => void loadLists()}
        />
      ) : null}

      <ListSheet
        editing={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(l) => {
          setLists((ls) => {
            if (ls?.some((x) => x.id === l.id)) return ls.map((x) => (x.id === l.id ? { ...x, ...l } : x))
            // A new list goes after mine, before the ones friends share with me.
            const all = ls ?? []
            const cut = all.filter((x) => !x.role || x.role === "owner").length
            return [...all.slice(0, cut), l, ...all.slice(cut)]
          })
          setCurrent(l.id)
          // The sheet only knows the counts and shares it opened with: take the fresh ones.
          void loadLists()
        }}
        onDeleted={(id) => {
          setLists((ls) => ls?.filter((x) => x.id !== id) ?? ls)
          if (current === id) setCurrent(null)
        }}
        onSharesChanged={() => void loadLists()}
      />
    </div>
  )
}
