"use client"

/* eslint-disable @next/next/no-img-element */
import { Check, ChevronRight, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useNsfw } from "@/lib/nsfw-context"
import { useLongPress } from "./ListTabs"
import { ListIcon, listLook, type List, type ListEntry } from "./ListLook"
import { shortDate } from "@/lib/dates"

function domain(url?: string | null) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : ""
  } catch {
    return ""
  }
}
/** « ajouté ce jour », « ajouté hier », else « ajouté le 3 nov », as on the phone. */
function added(iso: string) {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((day(new Date()) - day(new Date(iso))) / 86400000)
  return diff === 0 ? "ajouté ce jour" : diff === 1 ? "ajouté hier" : `ajouté le ${shortDate(iso)}`
}

/**
 * A list's entries, as on the phone: to do first, then the done ones folded
 * under « <doneLabel> · N » with « Vider ». Shared by /lists and /lists/<id>.
 * Writes go through the callbacks; without `canEdit` the tick is inert and
 * nothing can be removed.
 */
export function ListEntries({
  list,
  items,
  canEdit,
  onToggle,
  onRemove,
  onClearDone,
  selected = null,
  onSelect,
}: {
  list: List
  items: ListEntry[]
  canEdit: boolean
  onToggle: (e: ListEntry) => void
  onRemove: (e: ListEntry) => void
  onClearDone: () => void
  /** The selection, as on the phone: null when not selecting. */
  selected?: Set<string> | null
  /** Add or take out one entry; a long press starts the selection. */
  onSelect?: (id: string) => void
}) {
  const [showDone, setShowDone] = useState(false)
  const todo = items.filter((e) => !e.done)
  const done = items.filter((e) => e.done)
  const row = (e: ListEntry) => (
    <EntryRow key={e.id} list={list} entry={e} canEdit={canEdit} onToggle={onToggle} onRemove={onRemove} selected={selected} onSelect={onSelect} />
  )

  return (
    <div className="flex flex-col gap-3.5">
      {todo.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 p-[22px] text-center">
          <p className="font-semibold text-muninn-ink/75">{done.length ? "Tout est fait." : "Rien pour l'instant."}</p>
          <p className="max-w-md text-[13px] leading-[19px] text-muninn-sub">
            Ajoute des plumes à « {list.name} » en les enregistrant, depuis leur fiche, ou en sélection multiple sur l&apos;accueil.
          </p>
        </div>
      ) : (
        todo.map(row)
      )}

      {done.length ? (
        <>
          <div className="flex items-center px-1.5 pt-1.5">
            <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} className="flex flex-1 items-center gap-1.5 text-left">
              <ChevronRight className={`h-4 w-4 text-muninn-ink/50 transition-transform duration-200 ${showDone ? "rotate-90" : ""}`} />
              <span className="text-[11px] font-extrabold uppercase tracking-[1px] text-muninn-sub">
                {list.doneLabel} · {done.length}
              </span>
            </button>
            {canEdit ? (
              <button type="button" onClick={onClearDone} className="raised-sm h-8 rounded-full px-3.5 text-[13px] font-bold text-muninn-sub hover:text-muninn-coral">
                Vider
              </button>
            ) : null}
          </div>
          {/* Grid rows 0fr to 1fr: the folded section opens to its own height. */}
          <div className="grid transition-[grid-template-rows,opacity] duration-300 ease-out" style={{ gridTemplateRows: showDone ? "1fr" : "0fr", opacity: showDone ? 1 : 0 }}>
            <div className="-m-3 overflow-hidden p-3">
              <div className="flex flex-col gap-3.5">{done.map(row)}</div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}

function EntryRow({
  list,
  entry: e,
  canEdit,
  onToggle,
  onRemove,
  selected,
  onSelect,
}: {
  list: List
  entry: ListEntry
  canEdit: boolean
  onToggle: (e: ListEntry) => void
  onRemove: (e: ListEntry) => void
  selected: Set<string> | null
  onSelect?: (id: string) => void
}) {
  const selecting = selected !== null
  const isSelected = !!selected?.has(e.id)
  const router = useRouter()
  const { isVeiled } = useNsfw()
  const veiled = isVeiled(e)
  const accent = listLook(list.icon, list.name, list.color).tone.base
  // A long press starts the selection (as on the phone), or removes the entry when selection isn't offered.
  const press = useLongPress(canEdit ? () => (onSelect ? onSelect(e.id) : onRemove(e)) : undefined)
  // The tick lands here first, then the entry moves section a beat later, so
  // the pop of the check is seen before the row leaves.
  const [ticked, setTicked] = useState<boolean | null>(null)
  const checked = ticked ?? e.done
  const tick = () => {
    if (ticked !== null) return
    setTicked(!e.done)
    setTimeout(() => {
      onToggle(e)
      setTicked(null)
    }, 380)
  }
  const thumb = e.done ? 46 : 54
  const label = veiled ? "ce contenu voilé" : e.title

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={() => (selecting && onSelect ? onSelect(e.id) : router.push(`/bookmark/${e.id}`))}
      onKeyDown={(k) => k.key === "Enter" && (selecting && onSelect ? onSelect(e.id) : router.push(`/bookmark/${e.id}`))}
      {...press}
      aria-selected={selecting ? isSelected : undefined}
      title={canEdit ? (onSelect ? "Appui long ou clic droit pour sélectionner" : "Appui long ou clic droit pour retirer de la liste") : undefined}
      className={`group flex cursor-pointer select-none items-center gap-3 rounded-[22px] pl-2.5 pr-3 transition-[transform,height,box-shadow] duration-200 active:scale-[0.98] ${e.done ? "inset h-[66px]" : "raised-sm h-[74px]"} ${isSelected ? "ring-2 ring-muninn-teal" : ""}`}
    >
      {e.image ? (
        <span className="shrink-0 overflow-hidden transition-all duration-200" style={{ width: thumb, height: thumb, borderRadius: e.done ? 13 : 15, opacity: e.done ? 0.55 : 1 }}>
          <img src={e.image} alt="" className="h-full w-full object-cover" style={veiled ? { filter: "blur(24px)", transform: "scale(1.1)" } : undefined} />
        </span>
      ) : (
        <span className="inset flex shrink-0 items-center justify-center transition-all duration-200" style={{ width: thumb, height: thumb, borderRadius: e.done ? 13 : 15, opacity: e.done ? 0.55 : 1 }}>
          <ListIcon icon={list.icon} name={list.name} tone={list.color} size={20} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className={`text-sm leading-[18px] ${e.done ? "line-clamp-1 font-semibold text-muninn-sub line-through" : "line-clamp-2 font-bold text-muninn-ink"}`}>{veiled ? "Contenu voilé" : e.title}</p>
        <p className="mt-[3px] truncate font-mono text-[10.5px] text-muninn-sub">
          {e.done && e.doneAt ? `${list.doneLabel.toLowerCase()} le ${shortDate(e.doneAt)}` : [veiled ? "" : domain(e.url) || e.type, added(e.addedAt)].filter(Boolean).join(" · ")}
        </p>
      </div>
      {canEdit ? (
        // Hover shortcut for the long press, so a mouse finds the removal.
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation()
            onRemove(e)
          }}
          onPointerDown={(ev) => ev.stopPropagation()}
          aria-label={`Retirer ${label} de la liste`}
          title="Retirer de la liste"
          className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full text-muninn-sub opacity-0 transition-opacity hover:text-muninn-coral focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:flex"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={e.done ? `Décocher ${label}` : `Cocher ${label}`}
        disabled={!canEdit}
        onClick={(ev) => {
          ev.stopPropagation()
          if (selecting && onSelect) onSelect(e.id)
          else tick()
        }}
        onPointerDown={(ev) => ev.stopPropagation()}
        className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-[transform,background-color,box-shadow] duration-200 enabled:active:scale-[0.92] disabled:cursor-default ${checked ? "" : "raised-sm"}`}
        style={checked ? { backgroundColor: accent, boxShadow: "inset 2px 2px 5px rgba(0,0,0,0.25)" } : undefined}
      >
        {/* Always mounted so the tick can pop in with an overshoot instead of appearing. */}
        <Check
          className="h-[18px] w-[18px] text-white"
          strokeWidth={3}
          style={{ transform: `scale(${checked ? 1 : 0}) rotate(${checked ? 0 : -25}deg)`, transition: "transform 320ms cubic-bezier(.34,1.8,.5,1)" }}
        />
      </button>
    </div>
  )
}
