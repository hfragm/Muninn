"use client"

import { AlertTriangle, ExternalLink, Eye, Loader2, ShieldCheck } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { Avatar } from "@/components/Avatar"
import { EmptyState } from "@/components/EmptyState"
import { PageHero } from "@/components/PaperHero"
import { PaperTitle } from "@/components/PaperTitle"
import { Segmented } from "@/components/Segmented"
import { useToast } from "@/components/Toaster"
import { longDate } from "@/lib/billing-client"
import { ACTION_LABELS, TARGET_LABELS, type ActionKind, type TargetKind } from "@/lib/moderation-labels"

interface Preview {
  kind: "share" | "list" | "profile"
  veiled: boolean
  missing: boolean
  plume?: { title: string; url: string | null; description: string | null; image: string | null; type: string } | null
  message?: string | null
  list?: { name: string; icon: string | null; visibility: string; count: number; items: { title: string; image: string | null; sensitive: boolean }[] }
  profile?: { username: string; displayName: string | null; bio: string | null; avatar: string | null }
}

interface Case {
  key: string
  targetType: TargetKind
  targetId: string
  author: { id: string; username: string; role: string; suspendedUntil: string | null; banned: boolean; profileHidden: boolean } | null
  hidden: boolean
  reportCount: number
  firstAt: string
  reports: { id: string; kind: "report" | "appeal"; reasonLabel: string; details: string | null; at: string; reporter: string | null }[]
  appeal: { actionId: string; actionLabel: string; reason: string; decidedAt: string; message: string | null } | null
  history: { reportsReceived: number; decisions: { id: string; label: string; targetType: TargetKind; reason: string; at: string }[] } | null
  preview: Preview
}

interface LogRow {
  id: string
  at: string
  moderator: string | null
  author: string | null
  target: string
  action: ActionKind
  label: string
  reason: string
  until: string | null
  reportCount: number
  appealedAt: string | null
}

/**
 * The moderators' board: the queue of open cases, oldest first, and the
 * journal. Each decision needs written reasons, sent to the author.
 * Sensitive content (marked sensitive by its author, or reported as sexual)
 * stays out of the page until « Afficher » is clicked, after a warning.
 */
export function ModerationBoard({ selfId, footer }: { selfId: string; footer?: React.ReactNode }) {
  const [tab, setTab] = useState<"queue" | "log">("queue")
  const [cases, setCases] = useState<Case[] | null>(null)
  const [log, setLog] = useState<LogRow[] | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    fetch("/api/moderation")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        setCases(d)
        setFailed(false)
      })
      .catch(() => setFailed(true))
    fetch("/api/moderation?view=log")
      .then((r) => (r.ok ? r.json() : []))
      .then(setLog)
      .catch(() => setLog([]))
  }, [])
  useEffect(load, [load])

  return (
    <div className="h-full overflow-y-auto">
      <div className="hidden px-6 pt-6 md:block">
        <PageHero scene="slate" kicker="Administration" title="Modération" titleSize={72} />
      </div>
      <div className="mx-auto max-w-3xl space-y-5 p-6 md:pt-0">
        <PaperTitle className="md:hidden">Modération</PaperTitle>
        <Segmented
          label="Vue"
          value={tab}
          onChange={setTab}
          options={[
            { key: "queue", label: `À examiner${cases ? ` (${cases.length})` : ""}` },
            { key: "log", label: "Journal" },
          ]}
        />
        {failed ? (
          <p className="text-sm text-muninn-coral">Chargement impossible.</p>
        ) : tab === "queue" ? (
          cases === null ? (
            <div className="raised h-48 animate-pulse rounded-[28px]" />
          ) : cases.length === 0 ? (
            <EmptyState title="Rien à examiner" description="Aucun signalement ni contestation en attente." />
          ) : (
            cases.map((c) => <CaseCard key={c.key} item={c} selfId={selfId} onDone={load} />)
          )
        ) : (
          <Journal rows={log} />
        )}
        {footer}
      </div>
    </div>
  )
}

const ACTIONS_FOR = (c: Case): ActionKind[] => {
  const restricted = !!c.author && (c.author.banned || !!c.author.suspendedUntil)
  const content: ActionKind[] = c.targetType === "account" ? [] : [c.hidden ? "restore" : "hide"]
  return [...content, "warn", "suspend", "ban", ...(restricted ? (["reinstate"] as ActionKind[]) : []), "dismiss"]
}

const VERB: Record<ActionKind, string> = {
  hide: "Masquer le contenu",
  restore: "Rétablir le contenu",
  warn: "Avertir l'auteur",
  suspend: "Suspendre le compte",
  ban: "Bannir le compte",
  reinstate: "Lever la suspension ou le bannissement",
  dismiss: "Classer sans suite",
}

function CaseCard({ item: c, selfId, onDone }: { item: Case; selfId: string; onDone: () => void }) {
  const toast = useToast()
  const [preview, setPreview] = useState<Preview>(c.preview)
  const [revealing, setRevealing] = useState(false)
  const [action, setAction] = useState<ActionKind | "">("")
  const [days, setDays] = useState(7)
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const self = c.author?.id === selfId

  async function reveal() {
    setRevealing(true)
    const res = await fetch(`/api/moderation/reveal?targetType=${c.targetType}&targetId=${c.targetId}`).catch(() => null)
    const data = await res?.json().catch(() => null)
    setRevealing(false)
    if (!res?.ok) return toast.error(data?.error ?? "Affichage impossible")
    setPreview(data)
  }

  async function decide() {
    if (!action) return
    if (action === "ban" && !confirm(`Bannir @${c.author?.username} définitivement ?\n\nPlus de connexion, contenu public masqué, abonnement résilié.`)) return
    setBusy(true)
    setError("")
    const res = await fetch("/api/moderation/actions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ targetType: c.targetType, targetId: c.targetId, action, reason, ...(action === "suspend" ? { days } : {}) }),
    }).catch(() => null)
    const data = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok) return setError(data?.error ?? "Décision non enregistrée.")
    toast.success(`${ACTION_LABELS[action]} : décision envoyée à l'auteur`)
    onDone()
  }

  return (
    <article className="raised space-y-4 rounded-[28px] p-5" aria-label={`${TARGET_LABELS[c.targetType]} signalé`}>
      <header className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-muninn-coral/15 px-3 py-1 text-xs font-bold text-muninn-coral">{TARGET_LABELS[c.targetType]}</span>
        {c.appeal ? <span className="rounded-full bg-muninn-teal/15 px-3 py-1 text-xs font-bold text-muninn-teal">Contestation</span> : null}
        {c.author ? (
          <Link href={`/u/${c.author.username}`} className="font-mono text-sm text-muninn-ink hover:underline">
            @{c.author.username}
          </Link>
        ) : (
          <span className="text-sm text-muninn-sub">Auteur supprimé</span>
        )}
        {c.author?.role === "admin" ? <Badge>administrateur</Badge> : null}
        {c.author?.banned ? <Badge>banni</Badge> : c.author?.suspendedUntil ? <Badge>suspendu jusqu&apos;au {longDate(c.author.suspendedUntil)}</Badge> : null}
        {c.hidden ? <Badge>masqué</Badge> : null}
        <span className="ml-auto font-mono text-[11px] text-muninn-sub">
          {c.reportCount} signalement{c.reportCount > 1 ? "s" : ""} · depuis le {longDate(c.firstAt)}
        </span>
      </header>

      <PreviewBox preview={preview} revealing={revealing} onReveal={() => void reveal()} />

      {c.appeal ? (
        <div className="inset rounded-[18px] px-4 py-3 text-sm">
          <p className="font-bold text-muninn-ink">
            Contestation de « {c.appeal.actionLabel} » du {longDate(c.appeal.decidedAt)}
          </p>
          <p className="mt-1 text-xs text-muninn-sub">Motifs de la décision : {c.appeal.reason}</p>
          {c.appeal.message ? <p className="mt-2 whitespace-pre-line text-muninn-ink/80">« {c.appeal.message} »</p> : null}
        </div>
      ) : null}

      {c.reports.some((r) => r.kind === "report") ? (
        <ul className="space-y-2">
          {c.reports
            .filter((r) => r.kind === "report")
            .map((r) => (
              <li key={r.id} className="text-sm">
                <span className="font-bold text-muninn-ink">{r.reasonLabel}</span>
                <span className="text-muninn-sub">
                  {" "}
                  · par @{r.reporter ?? "?"} · {longDate(r.at)}
                </span>
                {r.details ? <p className="mt-0.5 whitespace-pre-line text-muninn-ink/75">« {r.details} »</p> : null}
              </li>
            ))}
        </ul>
      ) : null}

      {c.history ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-bold text-muninn-sub">
            Historique de l&apos;auteur : {c.history.reportsReceived} signalement{c.history.reportsReceived > 1 ? "s" : ""} reçu{c.history.reportsReceived > 1 ? "s" : ""},{" "}
            {c.history.decisions.length} décision{c.history.decisions.length > 1 ? "s" : ""}
          </summary>
          <ul className="mt-2 space-y-1">
            {c.history.decisions.map((d) => (
              <li key={d.id} className="text-xs text-muninn-ink/80">
                {longDate(d.at)} · <b>{d.label}</b> ({TARGET_LABELS[d.targetType].toLowerCase()}) · {d.reason.length > 140 ? `${d.reason.slice(0, 139)}…` : d.reason}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="space-y-2 border-t border-muninn-ink/10 pt-4">
        <label htmlFor={`action-${c.key}`} className="block text-xs font-bold text-muninn-sub">
          Décision
        </label>
        <select
          id={`action-${c.key}`}
          value={action}
          onChange={(e) => setAction(e.target.value as ActionKind)}
          className="raised-sm h-10 w-full rounded-full bg-muninn-paper px-4 text-sm text-muninn-ink focus:outline-none"
        >
          <option value="">Choisir…</option>
          {ACTIONS_FOR(c).map((a) => (
            <option key={a} value={a} disabled={self && (a === "suspend" || a === "ban")}>
              {VERB[a]}
            </option>
          ))}
        </select>
        {action === "suspend" ? (
          <label className="flex items-center gap-2 text-sm text-muninn-ink">
            Durée
            <input
              type="number"
              min={1}
              max={365}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="inset h-9 w-20 rounded-full px-3 text-sm focus:outline-none"
            />
            jours
          </label>
        ) : null}
        {action ? (
          <>
            <label htmlFor={`reason-${c.key}`} className="block text-xs font-bold text-muninn-sub">
              Exposé des motifs, envoyé à l&apos;auteur{action === "dismiss" && !c.appeal ? " (gardé au journal)" : ""}
            </label>
            <textarea
              id={`reason-${c.key}`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Ce qui est reproché, la règle en cause, la mesure prise."
              className="inset w-full rounded-[16px] p-3 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
            />
            {error && <p className="text-xs text-muninn-coral">{error}</p>}
            <button
              onClick={() => void decide()}
              disabled={busy || reason.trim().length < 10}
              className={`flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold text-white disabled:opacity-40 ${action === "ban" || action === "suspend" ? "bg-muninn-coral" : "bg-muninn-teal"}`}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} {VERB[action]}
            </button>
          </>
        ) : null}
      </div>
    </article>
  )
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-muninn-ink/10 px-2.5 py-0.5 text-[11px] font-bold text-muninn-ink/70">{children}</span>
}

function PreviewBox({ preview: p, revealing, onReveal }: { preview: Preview; revealing: boolean; onReveal: () => void }) {
  if (p.missing && !p.plume && !p.list && !p.profile) {
    return <p className="inset rounded-[18px] px-4 py-3 text-sm text-muninn-sub">Contenu supprimé depuis le signalement.</p>
  }
  if (p.veiled) {
    return (
      <div className="inset flex flex-col items-start gap-2 rounded-[18px] px-4 py-4 text-sm" role="note">
        <p className="flex items-center gap-2 font-bold text-muninn-ink">
          <AlertTriangle className="h-4 w-4 text-muninn-coral" /> Contenu potentiellement sensible
        </p>
        <p className="text-muninn-ink/75">Marqué sensible par son auteur ou signalé comme sexuel : il ne s&apos;affiche qu&apos;à ta demande.</p>
        <button onClick={onReveal} disabled={revealing} className="raised-sm flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-ink">
          {revealing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />} Afficher le contenu
        </button>
      </div>
    )
  }
  if (p.kind === "share") {
    const plume = p.plume
    return (
      <div className="overflow-hidden rounded-[18px] bg-muninn-muted/40">
        {p.message ? <p className="px-4 pt-3 text-sm italic text-muninn-ink/80">Mot de l&apos;expéditeur : « {p.message} »</p> : null}
        {!plume ? (
          <p className="px-4 py-3 text-sm text-muninn-sub">Plume supprimée depuis.</p>
        ) : (
          <div className="flex gap-3 p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {plume.image ? <img src={plume.image} alt="" className="h-20 w-20 shrink-0 rounded-[12px] object-cover" /> : null}
            <div className="min-w-0 space-y-1">
              <p className="font-bold text-muninn-ink">{plume.title}</p>
              {plume.description ? <p className="line-clamp-3 text-sm text-muninn-ink/70">{plume.description}</p> : null}
              {plume.url ? (
                <a href={plume.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 break-all text-xs font-semibold text-muninn-teal hover:underline">
                  <ExternalLink className="h-3 w-3 shrink-0" /> {plume.url}
                </a>
              ) : null}
            </div>
          </div>
        )}
      </div>
    )
  }
  if (p.kind === "list" && p.list) {
    return (
      <div className="rounded-[18px] bg-muninn-muted/40 p-4 text-sm">
        <p className="font-bold text-muninn-ink">
          {p.list.icon ? `${p.list.icon} ` : ""}
          {p.list.name}
        </p>
        <p className="text-xs text-muninn-sub">
          {p.list.visibility === "public" ? "Publique" : p.list.visibility === "friends" ? "Amis" : "Privée"} · {p.list.count} élément{p.list.count > 1 ? "s" : ""}
        </p>
        <ul className="mt-2 space-y-1">
          {p.list.items.map((i, n) => (
            <li key={n} className="flex items-center gap-2 text-muninn-ink/80">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {i.image ? <img src={i.image} alt="" className="h-8 w-8 rounded-[8px] object-cover" /> : null}
              {i.title}
              {i.sensitive ? <Badge>sensible</Badge> : null}
            </li>
          ))}
        </ul>
      </div>
    )
  }
  if (p.profile) {
    return (
      <div className="flex gap-3 rounded-[18px] bg-muninn-muted/40 p-4 text-sm">
        <Avatar src={p.profile.avatar} name={p.profile.displayName || p.profile.username} size={56} />
        <div className="min-w-0">
          <p className="font-bold text-muninn-ink">{p.profile.displayName || `@${p.profile.username}`}</p>
          <p className="font-mono text-xs text-muninn-sub">@{p.profile.username}</p>
          {p.profile.bio ? <p className="mt-1 whitespace-pre-line text-muninn-ink/80">{p.profile.bio}</p> : null}
        </div>
      </div>
    )
  }
  return null
}

function Journal({ rows }: { rows: LogRow[] | null }) {
  if (rows === null) return <div className="raised h-48 animate-pulse rounded-[28px]" />
  if (!rows.length) return <EmptyState title="Aucune décision" description="Le journal des décisions est vide." />
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.id} className="raised-sm rounded-[20px] px-4 py-3 text-sm">
          <p className="text-muninn-ink">
            <b>{r.label}</b> · {r.target.toLowerCase()} de @{r.author ?? "compte supprimé"}
            {r.until ? <> · jusqu&apos;au {longDate(r.until)}</> : null}
          </p>
          <p className="font-mono text-[11px] text-muninn-sub">
            {new Date(r.at).toLocaleString("fr-FR")} · par @{r.moderator ?? "?"} · {r.reportCount} signalement{r.reportCount > 1 ? "s" : ""}
            {r.appealedAt ? " · contestée" : ""}
          </p>
          <p className="mt-1 whitespace-pre-line text-muninn-ink/75">{r.reason}</p>
        </li>
      ))}
    </ul>
  )
}
