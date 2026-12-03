"use client"

import { Loader2, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"
import { ListIcon, listLook, TONES, type List } from "./ListLook"
import { IconPicker } from "./IconPicker"
import { ListShares } from "./ListShares"
import { Segmented } from "./Segmented"

type Visibility = NonNullable<List["visibility"]>

/**
 * Create or edit a list (port of the phone's ListEditor): name, icon, what
 * "done" is called, who sees it on the profile, and per-friend sharing.
 * `editing` undefined = closed, null = new, a list = editing it.
 */
export function ListSheet({
  editing,
  onClose,
  onSaved,
  onDeleted,
  onSharesChanged,
}: {
  editing: List | null | undefined
  onClose: () => void
  onSaved: (l: List) => void
  onDeleted?: (id: string) => void
  onSharesChanged?: () => void
}) {
  return editing === undefined ? null : (
    <Form key={editing?.id ?? "new"} editing={editing} onClose={onClose} onSaved={onSaved} onDeleted={onDeleted} onSharesChanged={onSharesChanged} />
  )
}

async function send<T>(url: string, method: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error ?? "Échec de l'enregistrement")
  return data as T
}

function Form({
  editing,
  onClose,
  onSaved,
  onDeleted,
  onSharesChanged,
}: {
  editing: List | null
  onClose: () => void
  onSaved: (l: List) => void
  onDeleted?: (id: string) => void
  onSharesChanged?: () => void
}) {
  const [name, setName] = useState(editing?.name ?? "")
  const [icon, setIcon] = useState(editing?.icon ?? "✨")
  const [picking, setPicking] = useState(false)
  const [color, setColor] = useState<string | null>(editing?.color ?? null)
  const [doneLabel, setDoneLabel] = useState(editing?.doneLabel ?? "")
  const [visibility, setVisibility] = useState<Visibility>(editing?.visibility ?? "private")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Mounted closed, then opened on the next frame, so the sheet slides in.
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
    // close only reads stable setters and the onClose prop of this mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = async (ev?: React.FormEvent) => {
    ev?.preventDefault()
    if (busy || !name.trim()) return
    setBusy(true)
    setError(null)
    try {
      const body = { name: name.trim(), icon, color, doneLabel: doneLabel.trim() || "Fait", visibility }
      let saved = editing ? await send<List>(`/api/lists/${editing.id}`, "PUT", body) : await send<List>("/api/lists", "POST", body)
      // Creation takes no visibility: set it right after, as the phone does.
      if (!editing && visibility !== "private") saved = await send<List>(`/api/lists/${saved.id}`, "PUT", { visibility })
      onSaved({ ...editing, ...saved, role: editing?.role ?? "owner", owner: editing?.owner ?? null, sharedWith: editing?.sharedWith ?? 0, todo: editing?.todo ?? 0, doneCount: editing?.doneCount ?? 0 })
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de l'enregistrement")
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!editing) return
    const n = editing.todo + editing.doneCount
    const detail = n ? `${n > 1 ? `Ses ${n} éléments sortent` : "Son élément sort"} de la liste ; les plumes sont gardées.` : "Elle est vide."
    if (!confirm(`Supprimer la liste « ${editing.name} » ?\n\n${detail}`)) return
    const res = await fetch(`/api/lists/${editing.id}`, { method: "DELETE" }).catch(() => null)
    if (!res?.ok) return setError("Échec de la suppression")
    onDeleted?.(editing.id)
    close()
  }

  const label = "mb-2 block text-xs font-bold uppercase tracking-wider text-muninn-sub"
  const field = "inset h-11 w-full rounded-2xl px-4 text-sm text-muninn-ink placeholder:text-muninn-sub/70 focus:outline-none"

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={editing ? "Modifier la liste" : "Nouvelle liste"}>
      <button aria-label="Fermer" onClick={close} className="absolute inset-0 bg-muninn-ink/25 transition-opacity duration-200" style={{ opacity: shown ? 1 : 0 }} />
      <form
        onSubmit={save}
        className="relative flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-[26px] bg-muninn-paper shadow-2xl transition-[transform,opacity] duration-300 sm:rounded-[26px]"
        style={{ transform: shown ? "none" : "translateY(40px)", opacity: shown ? 1 : 0, transitionTimingFunction: "cubic-bezier(.34,1.3,.5,1)" }}
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <button type="button" onClick={close} className="text-sm text-muninn-sub hover:text-muninn-ink">
            Annuler
          </button>
          <h2 className="text-base font-bold text-muninn-ink">{editing ? "Liste" : "Nouvelle liste"}</h2>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="flex h-9 min-w-[88px] items-center justify-center rounded-full bg-muninn-teal px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? "Enregistrer" : "Créer"}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-1">
          <label className={label} htmlFor="list-name">
            Nom
          </label>
          <input id="list-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="À lire, À offrir…" autoFocus={!editing} className={field} />

          <span className={`${label} mt-3.5`}>Icône</span>
          {/* The same icon sets as collections and plumes: emojis, OpenMoji, Lucide, Iconoir. */}
          <button type="button" onClick={() => setPicking(true)} className="inset flex items-center gap-3.5 rounded-[20px] p-2.5 text-left transition-transform active:scale-[0.98]">
            <span className="flex h-[46px] w-[46px] items-center justify-center rounded-2xl" style={{ backgroundColor: listLook(icon, name, color).tone.chip }}>
              <ListIcon icon={icon} name={name} tone={color} size={22} color="#fff" />
            </span>
            <span className="flex-1 text-sm font-bold text-muninn-ink">Changer l&apos;icône</span>
            <span className="text-xs text-muninn-sub">Emojis, OpenMoji, Lucide, Iconoir</span>
          </button>
          <span className={`${label} mt-3.5`}>Couleur de fond</span>
          <ToneSwatches value={color} auto={listLook(icon, name).tone.chip} onChange={setColor} />
          <IconPicker open={picking} value={icon} onChange={(i) => setIcon(i ?? "✨")} onClose={() => setPicking(false)} />

          <label className={`${label} mt-3.5`} htmlFor="list-done">
            Quand c&apos;est fait
          </label>
          <input id="list-done" value={doneLabel} onChange={(e) => setDoneLabel(e.target.value)} placeholder="Fait (ex. Acheté, Lu, Vu)" className={field} />
          <p className="mt-1 text-xs text-muninn-sub">Le mot affiché sur un élément coché : « {(doneLabel.trim() || "Fait").toLowerCase()} le 3 nov ».</p>

          {error ? <p className="mt-2.5 text-sm text-muninn-coral">{error}</p> : null}

          <span className={`${label} mt-3.5`}>Qui la voit sur ton profil</span>
          <Segmented
            label="Qui la voit sur ton profil"
            value={visibility}
            onChange={setVisibility}
            options={[
              { key: "private", label: "Privé" },
              { key: "friends", label: "Amis" },
              { key: "public", label: "Public" },
            ]}
          />
          <p className="mt-1 text-xs text-muninn-sub">
            {visibility === "private"
            ? "Toi seul la vois. Tu peux quand même la partager à un ami ci-dessous."
            : visibility === "friends"
              ? "Tes amis la voient sur ton profil, en lecture seule. Pour qu'un ami la modifie, partage-la-lui ci-dessous."
              : "Toute personne connectée la voit sur ton profil, en lecture seule. Pour qu'un ami la modifie, partage-la-lui ci-dessous."}
          </p>

          {editing ? <ListShares listId={editing.id} onChanged={onSharesChanged} /> : null}

          {editing ? (
            <button
              type="button"
              onClick={remove}
              className="raised-sm mt-[18px] flex h-12 w-full items-center gap-2.5 rounded-2xl px-4 text-sm font-bold text-muninn-coral transition-transform active:scale-[0.98]"
            >
              <Trash2 className="h-4 w-4" />
              Supprimer la liste
            </button>
          ) : null}
        </div>
      </form>
    </div>
  )
}

/**
 * The background tone of the list icon, as in the app (ListEditor):
 * « Auto » follows the icon or the name, the others pin one of six tones.
 */
function ToneSwatches({ value, auto, onChange }: { value: string | null; auto: string; onChange: (v: string | null) => void }) {
  const items: { key: string | null; fill: string }[] = [{ key: null, fill: auto }, ...Object.entries(TONES).map(([key, t]) => ({ key, fill: t.chip }))]
  return (
    <div role="radiogroup" aria-label="Couleur de fond" className="flex flex-wrap gap-2.5">
      {items.map((it) => {
        const on = it.key === value
        return (
          <button
            key={it.key ?? "auto"}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={it.key ? `Couleur ${it.key}` : "Couleur automatique"}
            onClick={() => onChange(it.key)}
            className={`flex h-10 w-10 items-center justify-center rounded-[14px] text-[10px] font-extrabold text-white transition-transform active:scale-90 ${on ? "scale-[1.08] ring-[3px] ring-muninn-ink" : it.key === null ? "opacity-55" : ""}`}
            style={{ backgroundColor: it.fill }}
          >
            {it.key === null ? "AUTO" : null}
          </button>
        )
      })}
    </div>
  )
}
