"use client"

import { motion } from "framer-motion"
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react"
import { useEffect, useState } from "react"

export interface ReorderItem {
  id: string
  name: string
  icon: React.ReactNode
}

/**
 * Put my lists or my collection folders in the order I want, as in the
 * phone app (mobile/src/components/ReorderSheet.tsx): each row moves up or
 * down one place and slides to its spot; « Enregistrer » sends the whole
 * order at once (PUT {endpoint} { ids }).
 */
export function ReorderSheet({
  title,
  items,
  endpoint,
  onClose,
  onSaved,
}: {
  title: string
  items: ReorderItem[]
  endpoint: string
  onClose: () => void
  onSaved: () => void
}) {
  const [order, setOrder] = useState(items)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const t = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(t)
  }, [])
  const close = () => {
    setShown(false)
    setTimeout(onClose, 200)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= order.length) return
    const next = [...order]
    ;[next[i], next[j]] = [next[j], next[i]]
    setOrder(next)
  }
  const changed = order.some((o, i) => o.id !== items[i]?.id)

  const save = async () => {
    setBusy(true)
    setError(null)
    const res = await fetch(endpoint, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: order.map((o) => o.id) }) }).catch(() => null)
    setBusy(false)
    if (!res?.ok) return setError("Échec de l'enregistrement")
    onSaved()
    close()
  }

  const arrow = (on: boolean, onClick: () => void, label: string, Icon: typeof ChevronUp) => (
    <button
      type="button"
      onClick={onClick}
      disabled={!on}
      aria-label={label}
      className={`flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full text-muninn-ink transition-transform active:scale-90 disabled:opacity-30 ${on ? "raised-sm" : ""}`}
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={2.4} />
    </button>
  )

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Fermer" onClick={close} className="absolute inset-0 bg-muninn-ink/25 transition-opacity duration-200" style={{ opacity: shown ? 1 : 0 }} />
      <div
        className="relative flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-[26px] bg-muninn-paper shadow-2xl transition-[transform,opacity] duration-300 sm:rounded-[26px]"
        style={{ transform: shown ? "none" : "translateY(40px)", opacity: shown ? 1 : 0, transitionTimingFunction: "cubic-bezier(.34,1.3,.5,1)" }}
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <button type="button" onClick={close} className="text-sm text-muninn-sub hover:text-muninn-ink">
            Annuler
          </button>
          <h2 className="text-base font-bold text-muninn-ink">{title}</h2>
          <button
            type="button"
            onClick={save}
            disabled={busy || !changed}
            className="flex h-9 min-w-[88px] items-center justify-center rounded-full bg-muninn-teal px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enregistrer"}
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-6 pt-1">
          {order.map((o, i) => (
            <motion.div
              key={o.id}
              layout
              transition={{ type: "spring", damping: 22, stiffness: 320 }}
              className="raised-sm mb-2 flex items-center gap-3 rounded-[20px] px-3 py-2"
            >
              <span className="w-5 text-center text-xs font-extrabold text-muninn-ink/35">{i + 1}</span>
              <span className="flex w-[30px] justify-center">{o.icon}</span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-muninn-ink">{o.name}</span>
              {arrow(i > 0, () => move(i, -1), `Monter ${o.name}`, ChevronUp)}
              {arrow(i < order.length - 1, () => move(i, 1), `Descendre ${o.name}`, ChevronDown)}
            </motion.div>
          ))}
          {error ? <p className="mt-2 text-sm text-muninn-coral">{error}</p> : null}
        </div>
      </div>
    </div>
  )
}
