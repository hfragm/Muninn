import { In, IsNull, MoreThan } from "typeorm"
import { getDB } from "./db"
import { ListEntity } from "./entities/list.entity"
import type { Report } from "./entities/moderation.entity"
import { NotificationEntity, type Notification, type NotificationType } from "./entities/notification.entity"
import { BookmarkShareEntity, ListShareEntity } from "./entities/social.entity"
import { UserEntity } from "./entities/user.entity"
import { resolveNsfwView, type NsfwView } from "./nsfw"
import { FREE_PLUMES, MANAGE_PATH } from "./plan"
import { viewShares, type ShareView } from "./shares"
import { blockedEither, friendIds, listAccess, publicUser } from "./social"

/**
 * The notifications channel: writing them (`notify`, `notifyListActivity`)
 * and reading them (`listNotifications`, `unreadCount`).
 *
 * Rows hold references only. The sentence a person reads is written here, at
 * read time, from what the references point at now, so nothing stored can go
 * stale or say more than the reader may see today.
 *
 * A notification about a shared plume follows the reader's NSFW view at the
 * moment it is read, like the plume itself (lib/shares.ts): a sensitive one is
 * left out under « hide » (from the list and the unread count alike), reads
 * « un contenu voilé » without the sender's word under « veil », and names the
 * plume only under « show ». The 18+ notice unanswered means « hide ».
 */

type Refs = {
  actorId?: string | null
  shareId?: string | null
  listId?: string | null
  friendshipId?: string | null
  reportId?: string | null
  moderationId?: string | null
}

/**
 * Record one event for `userId`. Nobody is notified of their own doing, nor
 * of anything done by an account they blocked or that blocked them.
 *
 * Never throws: a notification is a side effect, and the action it reports
 * (a request sent, a list shared) has already happened. A failure is logged.
 */
export async function notify(userId: string, type: NotificationType, refs: Refs = {}): Promise<void> {
  if (refs.actorId && refs.actorId === userId) return
  try {
    if (refs.actorId && (await blockedEither(userId, refs.actorId))) return
    const db = await getDB()
    const repo = db.getRepository(NotificationEntity)
    await repo.save(repo.create({ userId, type, ...refs, readAt: null }))
  } catch (err) {
    console.error("[notifications]", type, err instanceof Error ? err.message : err)
  }
}

/** Mark read whatever `userId` was told about this friend request, once it is answered. */
export async function settleFriendRequest(userId: string, friendshipId: string): Promise<void> {
  const db = await getDB()
  await db.getRepository(NotificationEntity).update({ userId, friendshipId, type: "friend_request", readAt: IsNull() }, { readAt: new Date() })
}

/**
 * How long one notification keeps gathering a friend's activity in a shared
 * list. Ticking off twenty entries while shopping makes one line, « Alex a
 * coché 20 éléments dans Courses », not twenty: as long as it is unread and
 * the friend's last change is less than this old, the same row is updated
 * (and moves back to the top). Once read, or after a pause this long, the
 * next change starts a new one.
 */
export const LIST_ACTIVITY_WINDOW = 60 * 60 * 1000

/**
 * A plume added to, or an entry checked in, a shared list. Everyone the
 * list is open to hears of it (its owner and the friends it is shared with),
 * except the one who did it, and only people who are friends with them: two
 * friends of the owner sharing the same list need not know each other.
 */
export async function notifyListActivity(listId: string, actorId: string, kind: "added" | "checked", count = 1): Promise<void> {
  if (count <= 0) return
  // As notify: never fails the change it reports.
  await gatherListActivity(listId, actorId, kind, count).catch((err) =>
    console.error("[notifications] list_activity", err instanceof Error ? err.message : err)
  )
}

async function gatherListActivity(listId: string, actorId: string, kind: "added" | "checked", count: number): Promise<void> {
  const db = await getDB()
  const list = await db.getRepository(ListEntity).findOne({ where: { id: listId }, select: { id: true, userId: true } })
  if (!list?.userId) return
  const shares = await db.getRepository(ListShareEntity).find({ where: { listId }, select: { userId: true } })
  if (!shares.length) return
  const ownersFriends = new Set(await friendIds(list.userId))
  const participants = [list.userId, ...shares.map((s) => s.userId).filter((u) => ownersFriends.has(u))]
  const actorsFriends = new Set(await friendIds(actorId))
  const recipients = [...new Set(participants)].filter((u) => u !== actorId && actorsFriends.has(u))

  const repo = db.getRepository(NotificationEntity)
  const since = new Date(Date.now() - LIST_ACTIVITY_WINDOW)
  for (const userId of recipients) {
    const open = await repo.findOne({
      where: { userId, type: "list_activity", listId, actorId, readAt: IsNull(), updatedAt: MoreThan(since) },
      order: { updatedAt: "DESC" },
    })
    if (open) {
      const data = { ...(open.data ?? {}), [kind]: (open.data?.[kind] ?? 0) + count }
      await repo.update({ id: open.id }, { data, updatedAt: new Date() })
    } else {
      await repo.save(repo.create({ userId, type: "list_activity", listId, actorId, data: { [kind]: count }, readAt: null }))
    }
  }
}

/** When a list closes to someone, what they were told about it goes too: it would open on a 404. */
export async function forgetListNotifications(userId: string, listIds: string[]): Promise<void> {
  if (!listIds.length) return
  const db = await getDB()
  await db.getRepository(NotificationEntity).delete({ userId, listId: In(listIds) })
}

/** Where a notification leads, for the site (`href`) and the app (`target`). */
export type NotificationTarget =
  | { kind: "share"; shareId: string; box: "received" | "sent" }
  | { kind: "list"; listId: string }
  | { kind: "friends" }
  | { kind: "user"; username: string }
  /** The subscription page of the site (the app opens it in the browser). */
  | { kind: "billing"; path: string }
  /** The moderation queue: on the site only (the app opens it in the browser). */
  | { kind: "moderation"; path: string }
  /** A moderation decision about the reader's content or account, which they may contest. */
  | { kind: "decision"; decisionId: string }
  /** Nothing to open. */
  | { kind: "none" }

export interface NotificationView {
  id: string
  type: NotificationType
  read: boolean
  /** When it last changed (a grouped one moves with its latest event). */
  at: Date
  actor: ReturnType<typeof publicUser> | null
  text: string
  /** A shared plume's word from its sender, when it may be read. */
  message: string | null
  target: NotificationTarget
  href: string
}

const frenchDate = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })
const name = (u: ReturnType<typeof publicUser> | null) => (u ? u.displayName || `@${u.username}` : "Quelqu'un")
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`

/**
 * Turn rows into what the reader sees. A row the reader may no longer see,
 * or that points at nothing any more, is left out.
 */
async function render(rows: Notification[], userId: string, view: NsfwView): Promise<NotificationView[]> {
  if (!rows.length) return []
  const db = await getDB()
  const shareIds = [...new Set(rows.map((r) => r.shareId).filter((x): x is string => !!x))]
  const shares = new Map(
    (shareIds.length ? await viewShares(userId, await db.getRepository(BookmarkShareEntity).find({ where: { id: In(shareIds) } }), view) : []).map((s) => [s.id, s])
  )
  const actorIds = [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x))]
  const listIds = [...new Set(rows.map((r) => r.listId).filter((x): x is string => !!x))]
  const actors = new Map(
    (actorIds.length ? await db.getRepository(UserEntity).find({ where: { id: In(actorIds) } }) : []).map((u) => [u.id, publicUser(u)])
  )
  // Only the lists the reader can still open: a share closed, a friendship
  // in the middle of ending, would otherwise leave a line leading to a 404.
  const lists = new Map<string, { id: string; name: string }>()
  for (const listId of listIds) {
    const access = await listAccess(userId, listId)
    if (access) lists.set(listId, { id: access.list.id, name: access.list.name })
  }

  // Billing notices read the account's offered period as it is now.
  const self = rows.some((r) => r.type === "billing_grace")
    ? await db.getRepository(UserEntity).findOne({ where: { id: userId }, select: { id: true, graceUntil: true } })
    : null

  const moderation = await moderationRefs(rows)

  const out: NotificationView[] = []
  for (const r of rows) {
    const actor = (r.actorId && actors.get(r.actorId)) || null
    const base = { id: r.id, type: r.type, read: !!r.readAt, at: r.updatedAt ?? r.createdAt, actor, message: null }
    if (r.type === "share" || r.type === "share_reaction") {
      // Gone from viewShares: deleted, friendship over, or hidden from this reader.
      const share = r.shareId ? shares.get(r.shareId) : null
      if (!share) continue
      const box = r.type === "share" ? "received" : "sent"
      out.push({
        ...base,
        text: shareText(name(actor), r.type, share),
        message: r.type === "share" ? share.message : null,
        target: { kind: "share", shareId: share.id, box },
        href: `/received${box === "sent" ? "?box=sent" : ""}#share-${share.id}`,
      })
    } else if (r.type === "friend_request") {
      out.push({ ...base, text: `${name(actor)} t'a envoyé une demande d'ami`, target: { kind: "friends" }, href: "/friends" })
    } else if (r.type === "friend_accepted") {
      if (!actor) continue
      out.push({ ...base, text: `${name(actor)} a accepté ta demande d'ami`, target: { kind: "user", username: actor.username }, href: `/u/${actor.username}` })
    } else if (r.type === "list_shared" || r.type === "list_activity") {
      const list = r.listId ? lists.get(r.listId) : null
      if (!list) continue
      let text: string
      if (r.type === "list_shared") text = `${name(actor)} a partagé la liste « ${list.name} » avec toi`
      else {
        const added = r.data?.added ?? 0
        const checked = r.data?.checked ?? 0
        const what = [added ? `ajouté ${plural(added, "plume", "plumes")}` : "", checked ? `coché ${plural(checked, "élément", "éléments")}` : ""].filter(Boolean).join(" et ")
        text = `${name(actor)} a ${what || "modifié"} dans « ${list.name} »`
      }
      out.push({ ...base, text, target: { kind: "list", listId: list.id }, href: `/lists/${list.id}` })
    } else if (r.type === "billing_grace" || r.type === "billing_payment_failed") {
      // No price here: the app shows these too.
      let text: string
      if (r.type === "billing_payment_failed") text = "Le paiement de ton abonnement Muninn Cloud n'a pas abouti. Mets à jour ton moyen de paiement sur le site."
      else {
        const until = self?.graceUntil
        if (!until) continue
        text = `La bêta est terminée. Merci d'en avoir fait partie : tu gardes tout, sans limite, jusqu'au ${frenchDate(until)}. Ensuite, la formule gratuite va jusqu'à ${FREE_PLUMES} plumes.`
      }
      out.push({ ...base, text, target: { kind: "billing", path: MANAGE_PATH }, href: MANAGE_PATH })
    } else if (r.type === "moderation_report") {
      // To administrators. Says what kind of thing and why, never what it is
      // or who: that is on the moderation page, sensitive content veiled.
      const report = r.reportId ? moderation.reports.get(r.reportId) : null
      if (!report) continue
      const text =
        report.kind === "appeal"
          ? `Modération : contestation à examiner · ${moderation.labels.target[report.targetType].toLowerCase()}`
          : `Modération : signalement à examiner · ${moderation.labels.target[report.targetType].toLowerCase()} · ${moderation.labels.reason[report.reason as keyof typeof moderation.labels.reason]?.toLowerCase() ?? report.reason}`
      out.push({ ...base, text, target: { kind: "moderation", path: "/moderation" }, href: "/moderation" })
    } else if (r.type === "moderation_decision") {
      const d = r.moderationId ? moderation.decisions.get(r.moderationId) : null
      if (!d) continue
      // The written reasons travel with it: the author is owed them.
      out.push({ ...base, text: d.headline, message: d.reason.length > 280 ? `${d.reason.slice(0, 279)}…` : d.reason, target: { kind: "decision", decisionId: d.id }, href: `/decisions/${d.id}` })
    } else if (r.type === "moderation_outcome") {
      const d = r.moderationId ? moderation.decisions.get(r.moderationId) : null
      if (!d) continue
      out.push({ ...base, text: d.outcome, target: { kind: "none" }, href: "/notifications" })
    } else if (r.type === "password_changed") {
      out.push({
        ...base,
        text: "Ton mot de passe a été changé. Tes autres sessions et l'app ont été déconnectées. Si ce n'est pas toi, préviens l'administrateur de ton serveur.",
        target: { kind: "none" },
        href: "/settings",
      })
    } else if (r.type === "password_reset") {
      out.push({
        ...base,
        text: "Un administrateur a défini un mot de passe temporaire pour ton compte, et toutes tes sessions ont été déconnectées. Si tu ne l'as pas demandé, contacte-le.",
        target: { kind: "none" },
        href: "/settings",
      })
    }
  }
  return out
}

/**
 * The reports and decisions a page of notifications points at. Loaded
 * lazily: lib/moderation.ts itself writes notifications.
 */
async function moderationRefs(rows: Notification[]) {
  const reportIds = [...new Set(rows.map((r) => r.reportId).filter((x): x is string => !!x))]
  const decisionIds = [...new Set(rows.map((r) => r.moderationId).filter((x): x is string => !!x))]
  const m = await import("./moderation")
  const labels = { target: m.TARGET_LABELS, reason: m.REASON_LABELS }
  const reports = new Map<string, Report>()
  const decisions = new Map<string, { id: string; headline: string; reason: string; outcome: string }>()
  if (!reportIds.length && !decisionIds.length) return { labels, reports, decisions }
  const { ModerationActionEntity, ReportEntity } = await import("./entities/moderation.entity")
  const db = await getDB()
  for (const r of reportIds.length ? await db.getRepository(ReportEntity).find({ where: { id: In(reportIds) } }) : []) reports.set(r.id, r)
  for (const d of decisionIds.length ? await db.getRepository(ModerationActionEntity).find({ where: { id: In(decisionIds) } }) : []) {
    decisions.set(d.id, { id: d.id, headline: await m.decisionHeadline(d), reason: d.reason, outcome: m.outcomeText(d) })
  }
  return { labels, reports, decisions }
}

/** How a notification names a shared plume: never more than the reader's view allows. */
function shareText(who: string, type: "share" | "share_reaction", share: ShareView): string {
  const what = !share.plume ? "une plume, désormais indisponible" : share.veiled ? "un contenu voilé" : `« ${share.plume.title} »`
  if (type === "share") return `${who} t'a partagé ${what}`
  if (share.reaction === "thanks") return `${who} te dit merci pour ${what}`
  return `${who} a aimé ${what}`
}

/**
 * The latest notifications of `userId`, newest first. `searchParams` carries
 * the request's NSFW view (`?nsfw=`, the lens), as for any plume.
 */
export async function listNotifications(userId: string, searchParams: URLSearchParams, limit = 50): Promise<NotificationView[]> {
  const db = await getDB()
  const rows = await db.getRepository(NotificationEntity).find({ where: { userId }, order: { updatedAt: "DESC" }, take: limit })
  return render(rows, userId, await resolveNsfwView(userId, searchParams))
}

/** Unread notifications counted as the reader would see them (capped: the badge says 99+). */
export async function unreadCount(userId: string, searchParams: URLSearchParams): Promise<number> {
  const db = await getDB()
  const rows = await db.getRepository(NotificationEntity).find({ where: { userId, readAt: IsNull() }, order: { updatedAt: "DESC" }, take: 100 })
  return (await render(rows, userId, await resolveNsfwView(userId, searchParams))).length
}

/** Mark some (`ids`) or all of `userId`'s notifications read. Returns how many changed. */
export async function markRead(userId: string, ids: string[] | "all"): Promise<number> {
  const db = await getDB()
  const repo = db.getRepository(NotificationEntity)
  if (ids !== "all") ids = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id))
  if (ids !== "all" && !ids.length) return 0
  const where = ids === "all" ? { userId, readAt: IsNull() } : { userId, id: In(ids), readAt: IsNull() }
  const result = await repo.update(where, { readAt: new Date() })
  return result.affected ?? 0
}
