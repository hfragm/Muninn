"use client"

import { AnimatePresence, motion } from "framer-motion"
import { useEffect, useRef, useState } from "react"
import { IconPicker } from "./IconPicker"
import { ItemIcon } from "./ItemIcon"
import { Segmented } from "./Segmented"

export type Visibility = "private" | "friends" | "public"

export interface EditableCollection {
  id: string
  name: string
  icon?: string | null
  nsfw?: boolean
  visibility?: Visibility
  bookmarkCount?: number
}

const VISIBILITY = [
  { key: "private" as const, label: "Privé" },
  { key: "friends" as const, label: "Amis" },
  { key: "public" as const, label: "Public" },
]

const HINT: Record<Visibility, string> = {
  private: "Privée : toi seul la vois.",
  friends: "Tes amis pourront la voir. Le contenu sensible y reste voilé.",
  public: "Visible des personnes connectées, et bientôt dans le fil public. Le contenu sensible y reste voilé.",
}

/** Small capitals over each field, like the phone's Label. */
function Label({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <p className={`mb-2 text-2xs font-extrabold uppercase tracking-[0.08em] text-muninn-sub ${className}`}>{children}</p>
}

/**
 * The phone's relief switch (mobile/src/components/ui.tsx, Toggle): a sunk
 * track with ON or OFF engraved in it, and a raised slider with a dot grid
 * and a lamp that lights in teal. The slider overshoots a little, like a rocker.
 */
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => onChange(!value)}
      className="inset relative h-[38px] w-[89px] shrink-0 overflow-hidden rounded-full"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-[66px] bg-linear-to-r from-muninn-teal/25 to-transparent transition-opacity duration-200"
        style={{ opacity: value ? 1 : 0 }}
      />
      <span
        aria-hidden="true"
        className={`absolute top-0 text-[11px] font-extrabold leading-[38px] tracking-[0.08em] ${value ? "left-3 text-muninn-teal" : "left-[56px] text-muninn-sub/75"}`}
      >
        {value ? "ON" : "OFF"}
      </span>
      <span
        aria-hidden="true"
        className="raised-sm absolute left-[3px] top-1 h-[30px] w-[49px] rounded-full"
        style={{ transform: `translateX(${value ? 33 : 0}px)`, transition: "transform 320ms cubic-bezier(.34,1.56,.64,1)" }}
      >
        <span className="absolute left-[7px] top-[9px] grid grid-cols-4 gap-[2px]">
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className={`h-[2px] w-[2px] rounded-full ${value ? "bg-muninn-teal/90" : "bg-muninn-sub/45"}`} />
          ))}
        </span>
        <span className="inset absolute right-1 top-1 flex h-[22px] w-[22px] items-center justify-center rounded-full">
          <span
            className={`h-2 w-2 rounded-full ${value ? "bg-muninn-teal shadow-[0_0_6px_var(--color-muninn-teal)]" : "bg-muninn-sub/30"}`}
          />
        </span>
      </span>
    </button>
  )
}

class NotFound extends Error {
  constructor() {
    super("Collection introuvable")
  }
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (res.status === 404) throw new NotFound()
  if (!res.ok) throw new Error((data && typeof data.error === "string" && data.error) || `Erreur ${res.status}`)
  return data
}

/**
 * Create or edit a collection, the same sheet as the phone's CollectionForm
 * (mobile/src/components/Editors.tsx): Nom, Icône, Contenu NSFW, « Qui la
 * voit » and Supprimer. A bottom sheet on a narrow screen, a centred card
 * on a wide one, with Annuler / title / action across the top as on the phone.
 *
 * `editing` undefined = closed, null = creating, a collection = editing it.
 */
export function CollectionSheet({
  editing,
  onClose,
  onSaved,
  onDeleted,
}: {
  editing: EditableCollection | null | undefined
  onClose: () => void
  onSaved: () => void
  onDeleted?: (id: string) => void
}) {
  return (
    <AnimatePresence>
      {editing !== undefined ? (
        <CollectionForm key={editing?.id ?? "new"} editing={editing} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} />
      ) : null}
    </AnimatePresence>
  )
}

function CollectionForm({
  editing,
  onClose,
  onSaved,
  onDeleted,
}: {
  editing: EditableCollection | null
  onClose: () => void
  onSaved: () => void
  onDeleted?: (id: string) => void
}) {
  const [name, setName] = useState(editing?.name ?? "")
  const [icon, setIcon] = useState(editing?.icon ?? "📁")
  const [picking, setPicking] = useState(false)
  const [nsfw, setNsfw] = useState(!!editing?.nsfw)
  const [visibility, setVisibility] = useState<Visibility>(editing?.visibility ?? "private")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  // Escape closes, unless the icon picker is open on top (it handles its own close).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !picking) onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose, picking])

  useEffect(() => {
    if (!editing) nameRef.current?.focus()
  }, [editing])

  const canSave = !busy && !!name.trim()

  const save = async () => {
    if (!canSave) return
    setBusy(true)
    setError(null)
    try {
      if (editing) {
        // Only a name the person changed: in « Voilé » a sensitive collection
        // arrives named « Collection voilée », which must never be saved over it.
        const renamed = name.trim() !== editing.name ? name.trim() : undefined
        await send(`/api/collections/${editing.id}`, "PUT", { name: renamed, icon, nsfw, visibility })
      } else {
        const created = await send("/api/collections", "POST", { name: name.trim(), icon })
        // The create route takes neither the nsfw flag nor the visibility: set them right after, as the phone does.
        if (created?.id && (nsfw || visibility !== "private")) await send(`/api/collections/${created.id}`, "PUT", { nsfw, visibility })
      }
      onSaved()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de l'enregistrement")
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!editing) return
    const n = editing.bookmarkCount ?? 0
    const detail =
      n > 1
        ? `Les ${n} plumes qu'elle contient sont gardées, elles sortent seulement de la collection. Sur l'app aussi.`
        : n === 1
          ? "La plume qu'elle contient est gardée, elle sort seulement de la collection. Sur l'app aussi."
          : "La collection est vide. Elle disparaît aussi de l'app."
    if (!confirm(`Supprimer « ${editing.name} » ?\n\n${detail}`)) return
    try {
      // A 404 means it is already gone (deleted elsewhere): what was asked for.
      await send(`/api/collections/${editing.id}`, "DELETE").catch((e: unknown) => {
        if (!(e instanceof NotFound)) throw e
      })
      onDeleted?.(editing.id)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de la suppression")
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={editing ? "Collection" : "Nouvelle collection"}>
      <motion.button
        type="button"
        aria-label="Fermer"
        onClick={onClose}
        className="absolute inset-0 bg-[rgba(20,21,15,0.45)]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      />
      <motion.form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        className="relative flex max-h-[88vh] w-full max-w-md flex-col rounded-t-[26px] bg-muninn-paper pb-5 pt-2 shadow-2xl sm:rounded-[26px]"
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ type: "spring", damping: 26, stiffness: 320 }}
      >
        <span aria-hidden="true" className="mx-auto mb-3 h-[5px] w-[38px] rounded-full bg-muninn-muted sm:hidden" />
        <div className="mb-3.5 flex items-center justify-between px-[18px] sm:pt-2">
          <button type="button" onClick={onClose} className="text-[15px] text-muninn-ink/50 hover:text-muninn-ink">
            Annuler
          </button>
          <h2 className="text-base font-semibold text-muninn-ink">{editing ? "Collection" : "Nouvelle collection"}</h2>
          <button type="submit" disabled={!canSave} className="text-[15px] font-semibold text-muninn-teal disabled:text-muninn-teal/35">
            {busy ? "…" : editing ? "Enregistrer" : "Créer"}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-1">
          <Label>Nom</Label>
          <input
            ref={nameRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Voyages, Atelier…"
            aria-label="Nom"
            className="inset h-12 w-full rounded-[18px] px-4 text-[15px] text-muninn-ink placeholder:text-muninn-sub/70 focus:outline-none"
          />

          <Label className="mt-3.5">Icône</Label>
          <button
            type="button"
            onClick={() => setPicking(true)}
            aria-label="Choisir l'icône"
            className="inset flex w-full items-center gap-3.5 rounded-[20px] p-2.5 text-left transition-transform active:scale-[0.98]"
          >
            <span className="raised-sm flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[26px] text-muninn-ink">
              <ItemIcon icon={icon} fallback="📁" />
            </span>
            <span className="flex-1 text-[14.5px] font-semibold text-muninn-ink">Changer l&apos;icône</span>
            <span className="hidden text-xs text-muninn-sub sm:inline">Emojis, OpenMoji, Lucide, Iconoir</span>
          </button>

          <div className="raised mt-3.5 flex items-center gap-3 rounded-[22px] px-3.5 py-2.5">
            <span className="flex-1 text-[15px] font-semibold text-muninn-ink">Contenu NSFW</span>
            <Toggle value={nsfw} onChange={setNsfw} label="Contenu NSFW" />
          </div>
          <p className="mt-1 text-xs text-muninn-ink/50">Tout ce qu&apos;elle contient est masqué quand le NSFW est désactivé, ici et sur l&apos;app.</p>

          <Label className="mt-3.5">Qui la voit</Label>
          <Segmented options={VISIBILITY} value={visibility} onChange={setVisibility} label="Visibilité de la collection" />
          <p className="mt-1 text-xs text-muninn-ink/50">{HINT[visibility]}</p>

          {error ? <p className="mt-2.5 text-sm text-muninn-coral">{error}</p> : null}

          {editing ? (
            <div className="raised mt-[18px] rounded-[22px]">
              <button
                type="button"
                onClick={() => void remove()}
                className="w-full rounded-[22px] px-3.5 py-[11px] text-left text-[15px] font-semibold text-muninn-coral hover:bg-muninn-ink/[0.04]"
              >
                Supprimer la collection
              </button>
            </div>
          ) : null}
        </div>
      </motion.form>

      <IconPicker open={picking} value={icon} onChange={(i) => setIcon(i ?? "📁")} onClose={() => setPicking(false)} />
    </div>
  )
}
