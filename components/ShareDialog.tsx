"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, Check, Loader2, Send } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { Avatar } from "./Avatar"
import { useToast } from "./Toaster"
import { useDialog } from "@/lib/use-dialog"
import { cn } from "@/lib/utils"

interface Friend { id: string; username: string; displayName: string | null; avatar: string | null }

const MESSAGE_MAX = 280

/**
 * « Partager » on a plume: pick one or more friends, add a word if you like,
 * send. They receive a live view of the plume in their « Reçues » (never its
 * notes, tags or collections). A sensitive plume asks for a confirmation
 * first; the server insists on it too.
 */
export function ShareDialog({ bookmarkId, open, onClose }: { bookmarkId: string; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const ref = useDialog(open, onClose)
  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [info, setInfo] = useState<{ sensitive: boolean; sharedWith: string[] } | null>(null)
  const [chosen, setChosen] = useState<string[]>([])
  const [message, setMessage] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    Promise.all([
      fetch("/api/friends").then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch(`/api/bookmarks/${bookmarkId}/share`).then((r) => (r.ok ? r.json() : Promise.reject())),
    ])
      .then(([f, s]: [{ friends: Friend[] }, { sensitive: boolean; sharedWith: { id: string }[] }]) => {
        if (cancelled) return
        setFriends(f.friends ?? [])
        setInfo({ sensitive: s.sensitive, sharedWith: s.sharedWith.map((u) => u.id) })
        setFailed(false)
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [open, bookmarkId])

  function close() {
    setChosen([])
    setMessage("")
    setConfirmed(false)
    onClose()
  }

  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  const blocked = !chosen.length || sending || (!!info?.sensitive && !confirmed)

  async function send() {
    if (blocked) return
    setSending(true)
    try {
      const res = await fetch(`/api/bookmarks/${bookmarkId}/share`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recipientIds: chosen, message: message.trim() || undefined, confirmSensitive: confirmed || undefined }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) throw new Error(body?.error ?? "Partage impossible.")
      toast.success(chosen.length > 1 ? `Plume partagée avec ${chosen.length} amis` : "Plume partagée")
      close()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Partage impossible.")
    } finally {
      setSending(false)
    }
  }

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 bg-muninn-ink/20 backdrop-blur-sm" onClick={close} />
          <motion.div
            ref={ref}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-title"
            className="fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[26px] bg-muninn-paper p-5 shadow-2xl"
          >
            <h3 id="share-title" className="mb-1 text-lg font-bold text-muninn-ink">Partager avec des amis</h3>
            <p className="mb-4 text-[12.5px] text-muninn-sub">Ils la verront dans « Reçues », à jour si tu la modifies. Tes notes, tags et collections restent à toi.</p>

            {info?.sensitive ? (
              <div role="alert" className="mb-4 rounded-[18px] border border-muninn-coral/30 bg-muninn-coral/10 p-3">
                <p className="flex items-start gap-2 text-[13px] font-semibold text-muninn-coral">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  Cette plume est marquée sensible (NSFW).
                </p>
                <p className="mt-1 pl-6 text-[12.5px] text-muninn-ink/75">Chez tes amis, elle sera masquée, voilée ou visible selon leurs propres réglages.</p>
                <label className="mt-2 flex cursor-pointer items-center gap-2 pl-6 text-[13px] font-bold text-muninn-ink">
                  <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="h-4 w-4 accent-[var(--color-muninn-coral)]" />
                  Partager quand même
                </label>
              </div>
            ) : null}

            <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
              {failed ? (
                <p className="py-4 text-sm text-muninn-coral">Impossible de charger tes amis.</p>
              ) : friends === null ? (
                <div className="inset h-24 animate-pulse rounded-[18px]" />
              ) : friends.length === 0 ? (
                <p className="py-3 text-sm text-muninn-sub">
                  Pas encore d&apos;amis. <Link href="/friends" className="font-bold text-muninn-teal hover:underline">Ajoute quelqu&apos;un</Link> pour lui partager tes plumes.
                </p>
              ) : (
                <ul className="raised divide-y divide-muninn-muted rounded-[20px] p-1.5" aria-label="Amis">
                  {friends.map((f) => {
                    const on = chosen.includes(f.id)
                    return (
                      <li key={f.id}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          onClick={() => toggle(f.id)}
                          className="flex w-full items-center gap-3 rounded-[14px] px-2 py-2 text-left hover:bg-muninn-ink/[0.045]"
                        >
                          <Avatar src={f.avatar} name={f.displayName || f.username} size={34} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-muninn-ink">{f.displayName || f.username}</span>
                            <span className="block font-mono text-[11px] text-muninn-sub">
                              @{f.username}
                              {info?.sharedWith.includes(f.id) ? " · déjà partagée" : ""}
                            </span>
                          </span>
                          <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full", on ? "bg-muninn-teal text-white" : "inset")}>
                            {on ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            {friends?.length ? (
              <div className="mt-3">
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value.slice(0, MESSAGE_MAX))}
                  rows={2}
                  placeholder="Un petit mot (facultatif)"
                  aria-label="Un petit mot"
                  className="inset w-full resize-none rounded-[18px] px-4 py-2.5 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
                />
                {message.length > MESSAGE_MAX - 40 ? <p className="text-right font-mono text-[11px] text-muninn-sub">{message.length}/{MESSAGE_MAX}</p> : null}
              </div>
            ) : null}

            <div className="mt-3 flex justify-end gap-2">
              <button onClick={close} className="raised-sm h-10 rounded-full px-4 text-sm font-bold text-muninn-sub hover:text-muninn-ink">Annuler</button>
              <button
                onClick={() => void send()}
                disabled={blocked}
                className="flex h-10 items-center gap-1.5 rounded-full bg-muninn-teal px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-40"
              >
                {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Envoyer{chosen.length > 1 ? ` (${chosen.length})` : ""}
              </button>
            </div>
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  )
}
