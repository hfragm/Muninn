"use client"

import { useEffect, useState } from "react"
import { Avatar } from "./Avatar"
import { Segmented } from "./Segmented"

type Access = "none" | "read" | "edit"
interface Friend {
  id: string
  username: string
  displayName: string | null
  avatar: string | null
}

/**
 * Who the list is open to: each friend, with nothing, read or edit (port of
 * the phone's Shares in ListEditor). A change is sent at once; a friend with
 * « edit » can add their own plumes, check and remove entries, never rename
 * or delete the list.
 */
export function ListShares({ listId, onChanged }: { listId: string; onChanged?: () => void }) {
  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [access, setAccess] = useState<Record<string, Access>>({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch("/api/friends").then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch(`/api/lists/${listId}/shares`).then((r) => (r.ok ? r.json() : Promise.reject())),
    ])
      .then(([f, s]: [{ friends: Friend[] }, { username: string; permission: "read" | "edit" }[]]) => {
        if (cancelled) return
        setFriends(f.friends ?? [])
        setAccess(Object.fromEntries(s.map((x) => [x.username, x.permission])))
      })
      .catch(() => !cancelled && setFriends([]))
    return () => {
      cancelled = true
    }
  }, [listId])

  const change = async (u: Friend, next: Access) => {
    const before = access[u.username] ?? "none"
    if (before === next) return
    setAccess((a) => ({ ...a, [u.username]: next }))
    setError(null)
    try {
      const res =
        next === "none"
          ? await fetch(`/api/lists/${listId}/shares?user=${encodeURIComponent(u.username)}`, { method: "DELETE" })
          : await fetch(`/api/lists/${listId}/shares`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: u.username, permission: next }) })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Partage impossible.")
      onChanged?.()
    } catch (e) {
      setAccess((a) => ({ ...a, [u.username]: before }))
      setError(e instanceof Error ? e.message : "Partage impossible.")
    }
  }

  return (
    <>
      <h3 className="mb-2 mt-[18px] text-xs font-bold uppercase tracking-wider text-muninn-sub">Partager avec tes amis</h3>
      {friends === null ? (
        <div className="inset h-11 animate-pulse rounded-full" />
      ) : friends.length === 0 ? (
        <p className="text-[12.5px] text-muninn-sub">Ajoute des amis dans Amis pour leur partager cette liste.</p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {friends.map((u) => (
            <div key={u.id} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <Avatar src={u.avatar} name={u.displayName || u.username} size={26} />
                <span className="text-sm font-bold text-muninn-ink">{u.displayName || `@${u.username}`}</span>
              </div>
              <Segmented
                size="sm"
                label={`Partage avec ${u.displayName || u.username}`}
                value={access[u.username] ?? "none"}
                onChange={(v) => void change(u, v)}
                options={[
                  { key: "none", label: "Non" },
                  { key: "read", label: "Lecture" },
                  { key: "edit", label: "Modification" },
                ]}
              />
            </div>
          ))}
        </div>
      )}
      {error ? <p className="mt-1.5 text-[12.5px] text-muninn-coral">{error}</p> : null}
    </>
  )
}
