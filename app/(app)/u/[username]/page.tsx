"use client"

import { ArrowLeft, Ban, Check, Clock, Flag, Lock, Pencil, UserPlus } from "lucide-react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import { Avatar } from "@/components/Avatar"
import { PaperTitle, SECTION_TITLE } from "@/components/PaperTitle"
import { ModerationNotice } from "@/components/ModerationNotice"
import { ReportDialog } from "@/components/ReportDialog"
import { useToast } from "@/components/Toaster"

interface Profile {
  username: string
  displayName: string | null
  bio: string | null
  avatar: string | null
  createdAt: string
  profileVisibility?: "private" | "friends" | "public"
  self: boolean
  relation: "self" | "friends" | "outgoing" | "incoming" | "none"
  friendshipId: string | null
  /** To the owner: the decision that hid the profile from others. */
  moderation?: { decisionId: string; reason: string } | null
}

interface ProfileList {
  id: string
  name: string
  icon: string | null
  visibility: "friends" | "public"
  /** On my own profile: hidden from others by a moderator. */
  hidden?: boolean
  todo: number
  doneCount: number
}

const SEEN_BY = { private: "Visible par toi seul", friends: "Visible par tes amis", public: "Visible par les personnes connectées" }

/** Someone's profile: photo, name, handle, bio, the friend button and the lists they show. */
export default function ProfilePage() {
  const { username } = useParams<{ username: string }>()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [missing, setMissing] = useState(false)
  const [lists, setLists] = useState<ProfileList[]>([])
  const [reporting, setReporting] = useState(false)
  const router = useRouter()
  const toast = useToast()

  const load = useCallback(() => {
    fetch(`/api/users/${encodeURIComponent(username)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setProfile)
      .catch(() => setMissing(true))
    fetch(`/api/users/${encodeURIComponent(username)}/lists`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setLists)
      .catch(() => {})
  }, [username])
  useEffect(load, [load])

  async function befriend() {
    if (!profile) return
    if (profile.relation === "incoming" && profile.friendshipId) {
      await fetch(`/api/friends/${profile.friendshipId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "accept" }) })
    } else {
      await fetch("/api/friends", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: profile.username }) })
    }
    load()
  }

  async function block() {
    if (!profile) return
    const name = profile.displayName || `@${profile.username}`
    if (!confirm(`Bloquer ${name} ?

Vous ne verrez plus le profil ni les listes l'un de l'autre, et vous ne pourrez plus vous demander en ami ni vous partager de plume. Une amitié prend fin. Ce compte n'en est pas informé.`)) return
    const res = await fetch("/api/blocks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: profile.username }) }).catch(() => null)
    if (!res?.ok) return toast.error("Blocage impossible")
    toast.success(`${name} est bloqué·e. Débloquer : Réglages, Comptes bloqués.`)
    router.push("/friends")
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-xl p-6">
        <Link href="/" className="mb-6 inline-flex items-center gap-1 text-sm text-muninn-sub hover:text-muninn-ink">
          <ArrowLeft className="h-4 w-4" /> Retour
        </Link>

        {missing ? (
          <div className="raised rounded-[28px] p-8 text-center text-sm text-muninn-sub">
            <Lock className="mx-auto mb-3 h-6 w-6" />
            Ce profil n&apos;existe pas ou n&apos;est pas visible.
          </div>
        ) : !profile ? (
          <div className="raised h-56 animate-pulse rounded-[28px]" />
        ) : (
          <div className="raised rounded-[28px] p-8 text-center">
            <div className="flex justify-center">
              <Avatar src={profile.avatar} name={profile.displayName || profile.username} size={112} />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-muninn-ink">{profile.displayName || profile.username}</h1>
            <p className="font-mono text-sm text-muninn-sub">@{profile.username}</p>
            {profile.bio ? (
              <p className="mx-auto mt-4 max-w-sm whitespace-pre-line text-sm leading-relaxed text-muninn-ink/80">{profile.bio}</p>
            ) : null}
            <p className="mt-5 font-mono text-[11px] uppercase tracking-widest text-muninn-sub">
              Membre depuis {new Date(profile.createdAt).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
            </p>
            {!profile.self && (
              <div className="mt-5">
                {profile.relation === "friends" ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-muninn-teal">
                    <Check className="h-4 w-4" /> Ami
                  </span>
                ) : profile.relation === "outgoing" ? (
                  <span className="inline-flex items-center gap-1.5 text-sm text-muninn-sub">
                    <Clock className="h-4 w-4" /> Demande envoyée
                  </span>
                ) : (
                  <button onClick={befriend} className="inline-flex h-10 items-center gap-2 rounded-full bg-muninn-teal px-5 text-sm font-bold text-white">
                    <UserPlus className="h-4 w-4" /> {profile.relation === "incoming" ? "Accepter la demande" : "Ajouter en ami"}
                  </button>
                )}
              </div>
            )}
            {!profile.self && (
              <div className="mt-4 flex justify-center gap-1">
                <button onClick={() => setReporting(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muninn-sub hover:text-muninn-coral">
                  <Flag className="h-3.5 w-3.5" /> Signaler
                </button>
                <button onClick={() => void block()} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muninn-sub hover:text-muninn-coral">
                  <Ban className="h-3.5 w-3.5" /> Bloquer
                </button>
              </div>
            )}
            {profile.self && profile.moderation && (
              <div className="mt-5 text-left">
                <ModerationNotice title="Ta photo, ton nom affiché et ta bio sont masqués par la modération : les autres ne voient que ton nom d’utilisateur." moderation={profile.moderation} />
              </div>
            )}
            {profile.self && (
              <div className="mt-5 flex flex-col items-center gap-2">
                {profile.profileVisibility && <span className="text-xs text-muninn-sub">{SEEN_BY[profile.profileVisibility]}</span>}
                <Link href="/settings" className="raised-sm inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-muninn-ink">
                  <Pencil className="h-4 w-4" /> Modifier mon profil
                </Link>
              </div>
            )}
          </div>
        )}

        {profile && lists.length > 0 && (
          <section className="mt-6">
            <PaperTitle as="h2" size={SECTION_TITLE} className="mb-3 ml-1">
              {profile.self ? "Listes visibles sur ton profil" : "Listes"}
            </PaperTitle>
            <ul className="space-y-2">
              {lists.map((l) => (
                <li key={l.id}>
                  <Link href={`/lists/${l.id}`} className="raised-sm flex items-center gap-3 rounded-2xl px-4 py-3">
                    <span className="text-xl leading-none">{l.icon || "📋"}</span>
                    <span className="flex-1 text-sm font-bold text-muninn-ink">{l.name}</span>
                    <span className="font-mono text-xs text-muninn-sub">
                      {l.todo} à faire · {l.hidden ? "masquée par la modération" : l.visibility === "public" ? "publique" : "amis"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {reporting && profile && (
        <ReportDialog targetType="profile" targetId={profile.username} what="ce profil" onClose={() => setReporting(false)} />
      )}
    </div>
  )
}
