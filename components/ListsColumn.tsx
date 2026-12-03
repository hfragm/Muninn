"use client"

import { ArrowUpDown, Plus } from "lucide-react"
import { ListIcon, listLook, type List } from "@/components/ListLook"
import { cn } from "@/lib/utils"

/**
 * Every list, on a computer, in a roomy column on the right of the open one
 * (the phone keeps its row of tabs). Same paper as the menu: a raised card,
 * one row per list with its icon on a well of its colour, its name, what is
 * left to do and a bar of what is done; the open list is filled with its
 * colour. Below, the buttons to create and to reorder.
 */
export function ListsColumn({
  lists,
  current,
  onPick,
  onEdit,
  onCreate,
  onReorder,
}: {
  lists: List[]
  current: string | null
  onPick: (id: string) => void
  onEdit: (l: List) => void
  onCreate: () => void
  onReorder?: () => void
}) {
  return (
    <div className="space-y-3">
      <div className="raised rounded-[24px] p-2 [&>button:hover+button]:before:opacity-0">
        {lists.map((l, i) => {
          const tone = listLook(l.icon, l.name, l.color).tone
          const on = l.id === current
          const total = l.todo + l.doneCount
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => onPick(l.id)}
              onContextMenu={(e) => {
                if (l.role && l.role !== "owner") return
                e.preventDefault()
                onEdit(l)
              }}
              className={cn(
                "group relative flex w-full items-center gap-3 rounded-[18px] px-2.5 py-2.5 text-left transition-colors",
                i > 0 && "before:absolute before:left-[58px] before:right-3 before:top-0 before:h-px before:bg-muninn-sub/15 hover:before:opacity-0",
                on ? "text-white before:opacity-0" : "text-muninn-ink hover:bg-muninn-ink/[0.045]"
              )}
              style={on ? { background: tone.chip, boxShadow: `inset 0 1px 0 rgba(255,255,255,0.3), 0 8px 18px ${tone.base}55` } : undefined}
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                style={{ background: on ? "rgba(255,255,255,0.2)" : `${tone.base}24` }}
              >
                <ListIcon icon={l.icon} name={l.name} tone={l.color} size={18} color={on ? "#FFFFFF" : undefined} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[14px] font-bold">{l.name}</span>
                  <span className={cn("shrink-0 font-mono text-[11px]", on ? "text-white/80" : "text-muninn-sub")}>
                    {l.todo ? `${l.todo} à faire` : total ? "tout fait" : "vide"}
                  </span>
                </span>
                {total ? (
                  <span className={cn("mt-1.5 block h-1.5 overflow-hidden rounded-full", on ? "bg-white/25" : "inset")}>
                    <span className="block h-full rounded-full" style={{ width: `${(l.doneCount / total) * 100}%`, background: on ? "#FFFFFF" : tone.base }} />
                  </span>
                ) : null}
              </span>
            </button>
          )
        })}
      </div>
      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={onCreate}
          className="raised-sm flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-[13.5px] font-extrabold text-muninn-teal"
        >
          <Plus className="h-4 w-4" strokeWidth={2.6} />
          Nouvelle liste
        </button>
        {onReorder ? (
          <button
            type="button"
            onClick={onReorder}
            aria-label="Réorganiser les listes"
            title="Réorganiser les listes"
            className="raised-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muninn-ink"
          >
            <ArrowUpDown className="h-4 w-4" strokeWidth={2.4} />
          </button>
        ) : null}
      </div>
    </div>
  )
}
