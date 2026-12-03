"use client"

import { useEffect, useState } from "react"
import { Avatar } from "./Avatar"
import { PaperTitle, SECTION_TITLE } from "./PaperTitle"
import { useToast } from "./Toaster"

interface Blocked {
  id: string
  username: string
  displayName: string | null
  avatar: string | null
}

/**
 * Réglages → Comptes bloqués: the accounts I blocked, and Débloquer. A
 * friendship that blocking ended does not come back.
 */
export function BlockedAccounts() {
  const toast = useToast()
  const [people, setPeople] = useState<Blocked[] | null>(null)

  useEffect(() => {
    fetch("/api/blocks")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setPeople(Array.isArray(d) ? d : []))
      .catch(() => setPeople([]))
  }, [])

  async function unblock(p: Blocked) {
    const res = await fetch(`/api/blocks/${p.id}`, { method: "DELETE" }).catch(() => null)
    if (!res?.ok) return toast.error("Impossible de débloquer")
    setPeople((all) => all?.filter((x) => x.id !== p.id) ?? null)
    toast.success(`@${p.username} est débloqué·e`)
  }

  return (
    <section className="raised rounded-[28px] p-5">
      <PaperTitle as="h2" size={SECTION_TITLE} className="mb-2">Comptes bloqués</PaperTitle>
      <p className="mb-3 text-xs text-muninn-sub">
        Un compte bloqué ne peut plus te demander en ami, te partager de plume ni t&apos;envoyer de notification, et vous ne voyez plus le profil ni les
        listes l&apos;un de l&apos;autre. Il n&apos;en est pas informé. Débloquer ne rétablit pas une amitié.
      </p>
      {people === null ? (
        <div className="h-10 animate-pulse rounded-2xl bg-muninn-muted" />
      ) : people.length === 0 ? (
        <p className="text-sm text-muninn-sub">Aucun compte bloqué.</p>
      ) : (
        <ul className="space-y-2">
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-3">
              <Avatar src={p.avatar} name={p.displayName || p.username} size={32} />
              <span className="min-w-0 flex-1 truncate text-sm text-muninn-ink">
                {p.displayName || `@${p.username}`}
                {p.displayName ? <span className="ml-1.5 font-mono text-xs text-muninn-sub">@{p.username}</span> : null}
              </span>
              <button onClick={() => void unblock(p)} className="raised-sm h-9 rounded-full px-4 text-xs font-bold text-muninn-ink">
                Débloquer
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
