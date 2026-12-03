"use client"

import { AtSign, Check, ChevronRight, Copy, Inbox, Loader2, UserPlus, X } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { Avatar } from "@/components/Avatar"
import { LoadError } from "@/components/LoadError"
import { PageHero } from "@/components/PaperHero"
import { PaperTitle, SECTION_TITLE } from "@/components/PaperTitle"
import { useToast } from "@/components/Toaster"
import { fetchJson } from "@/lib/fetch-json"

interface Person {
  friendshipId: string
  id: string
  username: string
  displayName: string | null
  avatar: string | null
}
interface Friends {
  friends: Person[]
  incoming: Person[]
  outgoing: Person[]
}

/**
 * Friends: add someone by their exact handle, answer requests, see who you
 * are friends with. Friends see friends-only profiles and lists, and lists
 * can be shared with them from the phone app.
 */
export default function FriendsPage() {
  const toast = useToast()
  const [data, setData] = useState<Friends | null>(null)
  const [handle, setHandle] = useState("")
  const [busy, setBusy] = useState(false)

  // A failure used to leave data null, and the placeholder pulsing for ever.
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => {
    fetchJson<Friends>("/api/friends")
      .then((d) => { setData(d); setFailed(false) })
      .catch(() => setFailed(true))
  }, [])
  useEffect(load, [load])

  // One's own handle, shown so it can be given to a friend (or found again).
  const [me, setMe] = useState<string | null>(null)
  useEffect(() => {
    fetchJson<{ username: string }>("/api/account").then((a) => setMe(a.username)).catch(() => {})
  }, [])
  async function copyHandle() {
    if (!me) return
    try {
      await navigator.clipboard.writeText(`@${me}`)
      toast.success("Nom d'utilisateur copié")
    } catch {
      toast.error("Copie impossible : sélectionne-le à la main")
    }
  }

  async function call(url: string, init: RequestInit) {
    const res = await fetch(url, { ...init, headers: { "content-type": "application/json" } }).catch(() => null)
    const body = await res?.json().catch(() => null)
    if (!res?.ok) throw new Error(body?.error ?? "Action impossible.")
    return body
  }

  async function ask(e: React.FormEvent) {
    e.preventDefault()
    if (!handle.trim()) return
    setBusy(true)
    try {
      const r = await call("/api/friends", { method: "POST", body: JSON.stringify({ username: handle }) })
      toast.success(r.status === "friends" ? "Vous êtes maintenant amis" : "Demande envoyée")
      setHandle("")
      load()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const act = (p: Person, init: RequestInit, done: string) =>
    call(`/api/friends/${p.friendshipId}`, init)
      .then(() => {
        toast.success(done)
        load()
      })
      .catch((err) => toast.error(err.message))

  const row = (p: Person, actions: React.ReactNode) => (
    <li key={p.friendshipId} className="flex items-center gap-3 py-2.5">
      <Link href={`/u/${p.username}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar src={p.avatar} name={p.displayName || p.username} size={40} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold text-muninn-ink">{p.displayName || p.username}</span>
          <span className="block font-mono text-xs text-muninn-sub">@{p.username}</span>
        </span>
      </Link>
      <span className="flex shrink-0 items-center gap-2">{actions}</span>
    </li>
  )
  const section = (title: string, children: React.ReactNode) => (
    <section className="raised rounded-[24px] p-5">
      <PaperTitle as="h2" size={SECTION_TITLE} className="mb-2">{title}</PaperTitle>
      {children}
    </section>
  )

  return (
    <div className="h-full overflow-y-auto">
      {/* Desktop: the hero spans the page, the friends stay in their column below. */}
      <div className="hidden px-6 pt-6 md:block">
        <PageHero
          scene="coral"
          kicker="Tes proches sur Muninn"
          title="Amis"
          meta={data ? `${data.friends.length} ami${data.friends.length > 1 ? "s" : ""}` : undefined}
        />
      </div>
      <div className="mx-auto max-w-2xl space-y-5 p-6 md:pt-0">
        <PaperTitle className="md:hidden">Amis</PaperTitle>

        {me ? (
          <div className="inset flex items-center gap-3 rounded-[22px] px-4 py-3">
            <AtSign className="h-4 w-4 shrink-0 text-muninn-sub" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muninn-sub">Ton nom d&apos;utilisateur, à donner à tes amis</p>
              <p className="select-all truncate font-mono text-sm font-bold text-muninn-ink">@{me}</p>
            </div>
            <button
              type="button"
              onClick={() => void copyHandle()}
              aria-label="Copier mon nom d'utilisateur"
              title="Copier"
              className="raised-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muninn-ink transition-transform active:scale-95"
            >
              <Copy className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        <form onSubmit={ask} className="raised flex items-center gap-2 rounded-full p-2">
          <span className="pl-3 font-mono text-sm text-muninn-sub">@</span>
          <input
            value={handle}
            onChange={(e) => setHandle(e.target.value.toLowerCase())}
            placeholder="nom d'utilisateur exact"
            aria-label="Nom d'utilisateur"
            className="min-w-0 flex-1 bg-transparent text-sm text-muninn-ink focus:outline-none"
          />
          <button type="submit" disabled={busy || !handle.trim()} className="flex h-10 items-center gap-2 rounded-full bg-muninn-teal px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-40">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            Ajouter
          </button>
        </form>

        <Link href="/received" className="raised group flex items-center gap-3 rounded-[22px] px-4 py-3 transition-colors hover:bg-muninn-ink/[0.03]">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-muninn-prune/15 text-muninn-prune">
            <Inbox className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-muninn-ink">Plumes reçues</span>
            <span className="block text-xs text-muninn-sub">Ce que tes amis t&apos;ont partagé, et ce que tu leur as envoyé</span>
          </span>
          <ChevronRight className="h-4 w-4 text-muninn-sub/60 transition-transform group-hover:translate-x-0.5" />
        </Link>

        {!data && failed ? (
          <LoadError message="Impossible de charger tes amis." onRetry={() => { setFailed(false); load() }} />
        ) : !data ? (
          <div className="raised h-32 animate-pulse rounded-[24px]" />
        ) : (
          <>
            {data.incoming.length > 0 &&
              section(
                "Demandes reçues",
                <ul className="divide-y divide-muninn-muted">
                  {data.incoming.map((p) =>
                    row(
                      p,
                      <>
                        <button onClick={() => act(p, { method: "PATCH", body: JSON.stringify({ action: "accept" }) }, "Demande acceptée")} className="flex h-9 items-center gap-1 rounded-full bg-muninn-teal px-3 text-xs font-bold text-white transition-transform active:scale-95">
                          <Check className="h-4 w-4" /> Accepter
                        </button>
                        <button onClick={() => act(p, { method: "PATCH", body: JSON.stringify({ action: "decline" }) }, "Demande refusée")} aria-label="Refuser" className="raised-sm flex h-9 w-9 items-center justify-center rounded-full text-muninn-sub hover:text-muninn-coral">
                          <X className="h-4 w-4" />
                        </button>
                      </>
                    )
                  )}
                </ul>
              )}
            {section(
              `Amis (${data.friends.length})`,
              data.friends.length === 0 ? (
                <p className="py-3 text-sm text-muninn-sub">Pas encore d&apos;amis. Ajoute quelqu&apos;un par son nom d&apos;utilisateur.</p>
              ) : (
                <ul className="divide-y divide-muninn-muted">
                  {data.friends.map((p) =>
                    row(
                      p,
                      <button onClick={() => confirm(`Retirer ${p.displayName || p.username} de tes amis ? Les listes partagées entre vous se ferment.`) && act(p, { method: "DELETE" }, "Ami retiré")} className="raised-sm h-9 rounded-full px-4 text-xs font-bold text-muninn-sub hover:text-muninn-coral">
                        Retirer
                      </button>
                    )
                  )}
                </ul>
              )
            )}
            {data.outgoing.length > 0 &&
              section(
                "Demandes envoyées",
                <ul className="divide-y divide-muninn-muted">
                  {data.outgoing.map((p) =>
                    row(
                      p,
                      <button onClick={() => act(p, { method: "DELETE" }, "Demande annulée")} className="raised-sm h-9 rounded-full px-4 text-xs font-bold text-muninn-sub hover:text-muninn-coral">
                        Annuler
                      </button>
                    )
                  )}
                </ul>
              )}
          </>
        )}
      </div>
    </div>
  )
}
