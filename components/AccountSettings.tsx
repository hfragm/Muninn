"use client"

import { Camera, Download, ExternalLink, Loader2, RefreshCw, Trash2 } from "lucide-react"
import Link from "next/link"
import { signOut } from "next-auth/react"
import { useEffect, useRef, useState } from "react"
import { formatBytes } from "@/lib/bytes"
import { Avatar } from "./Avatar"
import { PaperTitle, SECTION_TITLE } from "./PaperTitle"
import { Segmented } from "./Segmented"
import { useToast } from "./Toaster"

export type Visibility = "private" | "friends" | "public"

export interface Account {
  email: string
  username: string
  role: "admin" | "user"
  createdAt: string
  mode: "single" | "multi"
  displayName: string | null
  bio: string | null
  avatar: string | null
  profileVisibility: Visibility
}

const VISIBILITY: { key: Visibility; label: string; hint: string }[] = [
  { key: "private", label: "Privé", hint: "Toi seul vois ton profil." },
  { key: "friends", label: "Amis", hint: "Tes amis voient ton profil (dès que les amis arrivent)." },
  { key: "public", label: "Public", hint: "Toute personne connectée à Muninn voit ton profil." },
]

/**
 * The account block of the settings page: the profile (photo, name, bio and
 * who sees it), a download of all your data, and deletion (password asked
 * again). The administrator's account cannot be deleted here, the server
 * would be left without one.
 */
export function AccountSettings({ account: initial }: { account: Account }) {
  const toast = useToast()
  const [account, setAccount] = useState(initial)
  const [displayName, setDisplayName] = useState(initial.displayName ?? "")
  const [bio, setBio] = useState(initial.bio ?? "")
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function patch(body: Partial<Account>) {
    const res = await fetch("/api/account", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null)
    const data = await res?.json().catch(() => null)
    if (!res?.ok) throw new Error(data?.error ?? "Enregistrement impossible.")
    setAccount((a) => ({ ...a, ...data }))
    return data
  }

  async function saveText() {
    setSaving(true)
    try {
      await patch({ displayName, bio })
      toast.success("Profil enregistré")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function pickPhoto(file: File) {
    setUploading(true)
    try {
      const form = new FormData()
      form.append("file", file)
      const res = await fetch("/api/upload/image", { method: "POST", body: form })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.image) throw new Error(data?.error ?? "Envoi impossible.")
      await patch({ avatar: data.image })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setUploading(false)
    }
  }

  async function remove() {
    setBusy(true)
    setError("")
    const res = await fetch("/api/account", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    }).catch(() => null)
    if (res?.ok) {
      await signOut({ callbackUrl: "/login" })
      return
    }
    const data = await res?.json().catch(() => null)
    setError(data?.error ?? "Suppression impossible, réessaie plus tard.")
    setBusy(false)
  }

  const since = new Date(account.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })
  const changed = displayName !== (account.displayName ?? "") || bio !== (account.bio ?? "")
  const field = "inset w-full rounded-2xl px-4 py-2.5 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"

  return (
    <section className="raised rounded-[28px] p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <PaperTitle as="h2" size={SECTION_TITLE}>Compte et profil</PaperTitle>
        <Link href={`/u/${account.username}`} className="raised-sm flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-teal">
          Voir mon profil <ExternalLink className="h-3 w-3" />
        </Link>
      </div>

      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="group relative shrink-0 rounded-full"
          aria-label="Changer la photo de profil"
        >
          <Avatar src={account.avatar} name={account.displayName || account.username} size={72} />
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-muninn-ink/40 text-white opacity-0 transition-opacity group-hover:opacity-100">
            {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
          </span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void pickPhoto(f)
            e.target.value = ""
          }}
        />
        <div className="w-full min-w-0 flex-1 space-y-2">
          <div className="font-mono text-sm text-muninn-sub">@{account.username}</div>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} placeholder="Nom affiché" aria-label="Nom affiché" className={field} />
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={500} rows={3} placeholder="Quelques mots sur toi" aria-label="Bio" className={`${field} resize-none`} />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muninn-sub">{bio.length} / 500</span>
            <div className="flex items-center gap-3">
              {account.avatar && (
                <button type="button" onClick={() => void patch({ avatar: null }).catch((e) => toast.error(e.message))} className="raised-sm h-9 rounded-full px-4 text-xs font-bold text-muninn-sub hover:text-muninn-coral">
                  Retirer la photo
                </button>
              )}
              <button
                type="button"
                onClick={saveText}
                disabled={!changed || saving}
                className="flex h-9 items-center gap-2 rounded-full bg-muninn-teal px-4 text-xs font-bold text-white transition-transform active:scale-95 disabled:opacity-40"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      </div>

      <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Qui voit ton profil</p>
      <Segmented
        label="Visibilité du profil"
        value={account.profileVisibility}
        onChange={(v) => void patch({ profileVisibility: v }).catch((e) => toast.error(e.message))}
        options={VISIBILITY.map((v) => ({ key: v.key, label: v.label }))}
      />
      <p className="ml-2 mt-1.5 text-xs text-muninn-sub">{VISIBILITY.find((v) => v.key === account.profileVisibility)?.hint}</p>

      <StorageUsage />

      <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
        <dt className="text-muninn-sub">E-mail</dt>
        <dd className="text-muninn-ink">{account.email}</dd>
        <dt className="text-muninn-sub">Membre depuis</dt>
        <dd className="text-muninn-ink">
          {since}
          {account.role === "admin" ? " · administrateur" : ""}
        </dd>
      </dl>

      <div className="mt-5 flex flex-wrap gap-2">
        <a href="/api/account/export" title="Le contenu sensible n'y figure que s'il est affiché (« Visible »)." className="raised-sm flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-ink">
          <Download className="h-4 w-4" />
          Télécharger mes données
        </a>
        {account.role !== "admin" && !confirming && (
          <button onClick={() => setConfirming(true)} className="raised-sm flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-coral">
            <Trash2 className="h-4 w-4" />
            Supprimer mon compte
          </button>
        )}
      </div>

      {confirming && (
        <div className="inset mt-4 rounded-[22px] p-4">
          <p className="text-sm text-muninn-ink">
            Toutes tes plumes, collections, tags, listes et lentilles seront effacés, ainsi que tes images.
            C&apos;est définitif. Télécharge tes données avant si tu veux les garder.
          </p>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Ton mot de passe pour confirmer"
            autoComplete="current-password"
            className="inset mt-3 h-11 w-full rounded-full px-5 text-sm text-muninn-ink focus:outline-none"
          />
          {error && <p className="mt-2 text-xs text-muninn-coral">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button
              onClick={remove}
              disabled={busy || !password}
              className="flex h-10 items-center gap-2 rounded-full bg-muninn-coral px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Supprimer définitivement
            </button>
            <button onClick={() => { setConfirming(false); setPassword(""); setError("") }} className="raised-sm h-10 rounded-full px-4 text-sm font-bold text-muninn-sub hover:text-muninn-ink">
              Annuler
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

interface Usage {
  bytes: number
  images: { count: number; bytes: number }
  videos: { count: number; bytes: number }
  captures: { count: number; bytes: number }
  external: number
  computedAt: string
}

/**
 * The room my account takes on the server, as in the phone app: total, then
 * pictures, videos and page captures. Worked out on the server and cached a
 * few hours; « Recalculer » asks again.
 */
function StorageUsage() {
  const [usage, setUsage] = useState<Usage | null>(null)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)
  const fetchUsage = (refresh: boolean) =>
    fetch(`/api/account/storage${refresh ? "?refresh=1" : ""}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Usage) => {
        setUsage(d)
        setFailed(false)
      })
      .catch(() => setFailed(true))
      .finally(() => setBusy(false))
  const load = (refresh: boolean) => {
    setBusy(true)
    return fetchUsage(refresh)
  }
  useEffect(() => {
    void fetchUsage(false)
    // Once, when the block appears.
  }, [])
  const parts = usage
    ? [
        { label: "Images", ...usage.images },
        { label: "Vidéos", ...usage.videos },
        { label: "Captures de page", ...usage.captures },
      ]
    : []
  return (
    <div className="mt-5">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Stockage utilisé</p>
      <div className="inset rounded-2xl p-4">
        {failed && !usage ? (
          <p className="text-sm text-muninn-sub">Calcul impossible pour l&apos;instant.</p>
        ) : !usage ? (
          <div className="h-12 animate-pulse rounded-xl bg-muninn-muted" />
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-display text-2xl text-muninn-ink">{formatBytes(usage.bytes)}</span>
              <button type="button" onClick={() => void load(true)} disabled={busy} className="raised-sm flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-muninn-teal disabled:opacity-50">
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Recalculer
              </button>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm">
              {parts.map((p) => (
                <li key={p.label} className="flex items-center justify-between gap-3">
                  <span className="text-muninn-sub">
                    {p.label} <span className="text-muninn-ink/40">· {p.count}</span>
                  </span>
                  <span className="font-mono text-xs text-muninn-ink">{formatBytes(p.bytes)}</span>
                </li>
              ))}
            </ul>
            {usage.external > 0 ? (
              <p className="mt-2 text-xs text-muninn-sub">
                {usage.external} image{usage.external > 1 ? "s restent" : " reste"} sur {usage.external > 1 ? "leur" : "son"} site d&apos;origine et ne {usage.external > 1 ? "comptent" : "compte"} pas ici.
              </p>
            ) : null}
            <p className="mt-2 text-[11px] text-muninn-ink/40">
              Calculé le {new Date(usage.computedAt).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
