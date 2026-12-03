"use client"

import { useLayoutEffect, useRef, useState } from "react"
import { ListIcon, listLook, type List } from "./ListLook"

/** Same overshoot as components/Segmented, so every sliding piece moves alike. */
const GLIDE = "cubic-bezier(.34,1.45,.5,1)"

/**
 * Long press, as on the phone: fires after 500 ms held still, and swallows the
 * click that follows so the press does not also pick or open. Right click
 * does the same on a desktop, where a long press is not a habit.
 */
export function useLongPress(onLong: (() => void) | undefined) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fired = useRef(false)
  const start = useRef<{ x: number; y: number } | null>(null)
  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  if (!onLong) return {}
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      clear()
      timer.current = setTimeout(() => {
        fired.current = true
        onLong()
      }, 500)
    },
    onPointerMove: (e: React.PointerEvent) => {
      // A scroll or a drag is not a press.
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) clear()
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      clear()
      onLong()
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (fired.current) {
        e.preventDefault()
        e.stopPropagation()
        fired.current = false
      }
    },
  }
}

/**
 * The list tabs, each in its own colour (port of the phone's ListTabs). The
 * chosen one sits on a pill of that colour; picking another slides the pill
 * across to it, stretching to its width and turning to its colour on the way.
 * Every tab sinks under the pointer.
 */
export function ListTabs({ lists, current, onPick, onEdit }: { lists: List[]; current: string | null; onPick: (id: string) => void; onEdit: (l: List) => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [box, setBox] = useState<{ x: number; w: number } | null>(null)
  const [animate, setAnimate] = useState(false)
  const chosen = lists.find((l) => l.id === current)
  const tone = chosen ? listLook(chosen.icon, chosen.name, chosen.color).tone : null

  useLayoutEffect(() => {
    const el = current ? refs.current[current] : null
    if (!el) return setBox(null)
    const place = () => setBox({ x: el.offsetLeft, w: el.offsetWidth })
    place()
    // The first placement appears in place; later ones travel.
    const t = requestAnimationFrame(() => setAnimate(true))
    const ro = new ResizeObserver(place)
    ro.observe(el)
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" })
    return () => {
      cancelAnimationFrame(t)
      ro.disconnect()
    }
    // The names and counts change the widths: measure again when they do.
  }, [current, lists])

  return (
    <div role="tablist" aria-label="Listes" className="relative flex gap-2.5">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 h-[38px] rounded-full"
        style={{
          width: box?.w ?? 0,
          transform: `translateX(${box?.x ?? 0}px)`,
          opacity: box ? 1 : 0,
          backgroundColor: tone?.chip ?? "transparent",
          boxShadow: `inset 0px 1px 0px rgba(255,255,255,0.35), 0px 6px 14px ${tone ? tone.base + "55" : "transparent"}`,
          transition: animate ? `transform 420ms ${GLIDE}, width 420ms ${GLIDE}, background-color 260ms ease, box-shadow 260ms ease, opacity 160ms` : "none",
        }}
      />
      {lists.map((l) => (
        <ListTab
          key={l.id}
          list={l}
          on={l.id === current}
          onPick={() => onPick(l.id)}
          onEdit={!l.role || l.role === "owner" ? () => onEdit(l) : undefined}
          setRef={(el) => {
            refs.current[l.id] = el
          }}
        />
      ))}
    </div>
  )
}

function ListTab({ list, on, onPick, onEdit, setRef }: { list: List; on: boolean; onPick: () => void; onEdit?: () => void; setRef: (el: HTMLButtonElement | null) => void }) {
  const press = useLongPress(onEdit)
  return (
    <button
      ref={setRef}
      type="button"
      role="tab"
      aria-selected={on}
      title={onEdit ? "Appui long ou clic droit pour modifier la liste" : undefined}
      onClick={onPick}
      {...press}
      className="relative flex h-[38px] shrink-0 select-none items-center gap-[7px] rounded-full px-3.5 transition-transform duration-150 active:scale-[0.93]"
    >
      {/* The tab's own relief fades out as the coloured pill arrives under it. */}
      <span aria-hidden="true" className="raised-sm pointer-events-none absolute inset-0 rounded-full transition-opacity duration-200" style={{ opacity: on ? 0 : 1 }} />
      <span className="relative flex">
        <ListIcon icon={list.icon} name={list.name} tone={list.color} size={16} color={on ? "#fff" : undefined} />
      </span>
      <span className={`relative whitespace-nowrap text-[13px] font-extrabold transition-colors duration-200 ${on ? "text-white" : "text-muninn-ink"}`}>{list.name}</span>
      {list.todo ? (
        <span className={`relative text-[13px] font-extrabold tabular-nums transition-colors duration-200 ${on ? "text-white" : "text-muninn-sub"}`}>{list.todo}</span>
      ) : null}
    </button>
  )
}
