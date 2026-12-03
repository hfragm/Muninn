"use client"

import { useToast } from "@/components/Toaster"
import { Check, Eye, Loader2, NotebookPen, Pencil } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"

/**
 * Long-form notes, in markdown.
 *
 * Kept separate from the bookmark's description on purpose: description holds
 * the page's own og:description and gets refilled by a refetch, so anything you
 * wrote there would eventually be overwritten. Notes are yours.
 *
 * Saving is explicit rather than on every keystroke — a note is something you
 * finish, not a form field, and an autosave racing a slow connection is a good
 * way to lose a paragraph. Ctrl/⌘+Enter saves without reaching for the mouse.
 */
export function NotesEditor({ bookmarkId, initial }: { bookmarkId: string; initial: string }) {
  const [value, setValue] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [editing, setEditing] = useState(!initial)
  const [saving, setSaving] = useState(false)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const toast = useToast()

  const dirty = value !== saved

  useEffect(() => { setValue(initial); setSaved(initial) }, [initial])

  // Warn before losing an unsaved note to a page close.
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty])

  async function save() {
    setSaving(true)
    try {
      const res = await fetch(`/api/bookmarks/${bookmarkId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        // Only `notes` — a full-object PUT here would race the edit form above.
        body: JSON.stringify({ notes: value }),
      })
      if (!res.ok) throw new Error()
      setSaved(value)
      setEditing(false)
      toast.success("Note enregistrée")
    } catch {
      toast.error("Enregistrement échoué")
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-8">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">
          <NotebookPen className="h-3.5 w-3.5" />
          Notes
          {dirty && <span className="font-normal normal-case tracking-normal text-muninn-orange">· non enregistré</span>}
        </h2>

        <div className="flex items-center gap-1">
          {value && (
            <button
              onClick={() => setEditing((e) => !e)}
              className="raised-sm flex h-8 items-center gap-1 rounded-full px-3 text-2xs font-bold text-muninn-sub hover:text-muninn-ink"
            >
              {editing ? <><Eye className="h-3 w-3" /> Aperçu</> : <><Pencil className="h-3 w-3" /> Modifier</>}
            </button>
          )}
          {editing && dirty && (
            <button
              onClick={save}
              disabled={saving}
              className="flex items-center gap-1 rounded-lg bg-muninn-ink px-2.5 py-1 text-2xs font-medium text-muninn-paper hover:bg-muninn-ink/90 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
              Enregistrer
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <>
          <textarea
            ref={areaRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); if (dirty) save() }
            }}
            rows={10}
            placeholder={"Pourquoi tu as gardé ça, ce que tu veux en faire…\n\nMarkdown accepté : **gras**, listes, > citations, `code`, [liens](url), tableaux."}
            className="inset w-full resize-y rounded-[20px] px-4 py-3 font-mono text-sm leading-relaxed text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
          />
          <p className="mt-1 text-2xs text-muninn-ink/30">
            Markdown · <kbd className="font-mono">⌘↵</kbd> pour enregistrer · indépendant de la
            description, un rechargement ne l&apos;écrasera jamais
          </p>
        </>
      ) : (
        <div
          onDoubleClick={() => setEditing(true)}
          className="prose-muninn raised rounded-[20px] px-4 py-3 text-sm leading-relaxed text-muninn-ink/80"
        >
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{value}</ReactMarkdown>
        </div>
      )}
    </section>
  )
}
