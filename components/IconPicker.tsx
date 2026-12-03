"use client"

import { Search, X } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { ItemIcon } from "./ItemIcon"
import { iconWordsFor } from "@/lib/icon-words"

type Tab = "emoji" | "openmoji" | "lucide" | "iconoir"
const TABS: { key: Tab; label: string }[] = [
  { key: "emoji", label: "Emojis" },
  { key: "openmoji", label: "OpenMoji" },
  { key: "lucide", label: "Lucide" },
  { key: "iconoir", label: "Iconoir" },
]
/** A grid of thousands of icons is heavy; searching narrows it down. */
const MAX_SHOWN = 300

type Emoji = { u: string; h: string | null; l: string; t: string }
type Data = { emoji: Emoji[]; lucide: string[]; iconoir: string[] }

/** Lower case, no accents: « cafe » finds « café ». */
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

/**
 * Choose the icon of a collection, a plume or a lens, as in the phone app:
 * the system's emojis, OpenMoji (the same emojis as open-source cartoons),
 * or a Lucide or Iconoir line icon. Emojis are searched by their French names
 * and keywords, line icons by their (English) names. The data (about 1.5 MB)
 * is loaded only when the picker opens.
 */
export function IconPicker({ open, value, onChange, onClose }: { open: boolean; value?: string | null; onChange: (icon: string | null) => void; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("emoji")
  const [q, setQ] = useState("")
  const [data, setData] = useState<Data | null>(null)

  useEffect(() => {
    if (!open || data) return
    void Promise.all([import("@/lib/icons/emoji.json"), import("@/lib/icons/lucide.json"), import("@/lib/icons/iconoir.json")]).then(([e, l, i]) =>
      setData({ emoji: e.default as Emoji[], lucide: Object.keys(l.default), iconoir: Object.keys(i.default) })
    )
  }, [open, data])

  const items = useMemo(() => {
    if (!data) return []
    const words = fold(q.trim()).split(/\s+/).filter(Boolean)
    const match = (text: string) => words.every((w) => text.includes(w))
    if (tab === "emoji" || tab === "openmoji") {
      const list = tab === "openmoji" ? data.emoji.filter((e) => e.h) : data.emoji
      return list.filter((e) => !words.length || match(fold(`${e.l} ${e.t}`))).map((e) => ({ icon: tab === "openmoji" ? `openmoji:${e.h}` : e.u, label: e.l }))
    }
    const names = tab === "lucide" ? data.lucide : data.iconoir
    // English names: each French word also matches its translations (« maison » finds house).
    const matchLine = (text: string) => words.every((w) => iconWordsFor(w).some((x) => text.includes(x)))
    return names.filter((n) => !words.length || matchLine(n.replace(/-/g, " "))).map((n) => ({ icon: `${tab}:${n}`, label: n }))
  }, [data, tab, q])

  // Escape closes the picker only, not the sheet underneath (which listens on
  // window too): caught first, in the capture phase, and stopped there.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.preventDefault()
      e.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [open, onClose])

  if (!open) return null
  const pick = (icon: string | null) => {
    onChange(icon)
    onClose()
  }

  // In a portal, outside the sheet that opened it: the list and collection
  // sheets are <form>s, and a click on a tab or an icon, or Enter in the
  // search, submitted the list and closed everything.
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Choisir une icône">
      <button type="button" aria-label="Fermer" onClick={onClose} className="absolute inset-0 bg-muninn-ink/25" />
      <div className="relative flex h-[78vh] w-full max-w-xl flex-col rounded-t-[26px] bg-muninn-paper p-5 shadow-2xl sm:h-[640px] sm:rounded-[26px]">
        <div className="mb-3 flex items-center justify-between">
          <button type="button" onClick={() => pick(null)} className="text-sm text-muninn-sub hover:text-muninn-ink">
            Aucune
          </button>
          <h2 className="text-base font-bold text-muninn-ink">Icône</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="text-muninn-sub hover:text-muninn-ink">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="inset flex h-11 gap-1 rounded-full p-1" role="tablist">
          {TABS.map((t) => (
            <button type="button"
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`flex-1 rounded-full text-xs font-bold transition-all ${tab === t.key ? "raised-sm text-muninn-ink" : "text-muninn-sub"}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <label className="relative mt-3 flex items-center">
          <Search className="absolute left-4 h-4 w-4 text-muninn-sub" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
            placeholder={tab === "emoji" || tab === "openmoji" ? "Chercher : chat, cuisine, cœur…" : "Chercher (en anglais) : book, home…"}
            className="inset h-11 w-full rounded-full pl-10 pr-4 text-sm text-muninn-ink placeholder:text-muninn-sub/70 focus:outline-none"
          />
        </label>

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {!data ? (
            <p className="mt-8 text-center text-sm text-muninn-sub">Chargement des icônes…</p>
          ) : items.length === 0 ? (
            <p className="mt-8 text-center text-sm text-muninn-sub">Aucune icône trouvée.</p>
          ) : (
            <>
              <div className="grid grid-cols-7 gap-1 sm:grid-cols-8">
                {items.slice(0, MAX_SHOWN).map(({ icon, label }) => (
                  <button type="button"
                    key={icon}
                    onClick={() => pick(icon)}
                    title={label}
                    aria-label={label}
                    className={`flex aspect-square items-center justify-center rounded-2xl text-2xl text-muninn-ink transition-colors hover:bg-muninn-teal/10 ${icon === value ? "bg-muninn-teal/20" : ""}`}
                  >
                    <ItemIcon icon={icon} />
                  </button>
                ))}
              </div>
              {items.length > MAX_SHOWN ? <p className="mt-3 text-center text-xs text-muninn-sub">{items.length - MAX_SHOWN} autres : affine la recherche.</p> : null}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
