import { In, MoreThan } from "typeorm"
import { getDB } from "./db"
import { BookmarkEntity } from "./entities/bookmark.entity"
import { ListEntity, ListItemEntity } from "./entities/list.entity"
import {
  MODERATION_ACTIONS,
  ModerationActionEntity,
  REPORT_REASONS,
  ReportEntity,
  type ModerationAction,
  type ModerationActionKind,
  type Report,
  type ReportReason,
  type ReportTargetType,
} from "./entities/moderation.entity"
import { BookmarkShareEntity } from "./entities/social.entity"
import { UserEntity, type User } from "./entities/user.entity"
import { ACTION_LABELS, DETAILS_MAX, REASON_LABELS, TARGET_LABELS } from "./moderation-labels"
import { sendModerationAlert } from "./moderation-webhook"
import { notify } from "./notifications"
import { sensitiveIds } from "./nsfw"
import { billingEnabled, isSubscribed } from "./plan"
import type { SessionUser } from "./session"
import { forgetUser } from "./session"
import { publicFace, shareAccess, type SharedPlume } from "./shares"
import { canSeeProfile, listAccess } from "./social"
import { isRestricted, restrictionOf } from "./standing"

/**
 * Moderation: reports, the moderators' queue, their decisions and the
 * authors' appeals. Every rule in one place; the routes only ask.
 *
 * Who reports what. A plume a friend shared with me, someone's profile, a
 * list opened to me: only what the reporter really sees, checked here with
 * the same rules that decide what they see (shareAccess, canSeeProfile,
 * listAccess). Anything else answers as not found. One report per reporter
 * and target: sending again updates it. At most REPORTS_PER_HOUR new
 * reports an hour, and SUBMISSIONS_PER_HOUR sendings, updates included.
 *
 * Who is told. Every administrator, by a notification in Muninn, and the
 * optional Discord channel (lib/moderation-webhook.ts). Neither carries the
 * content: the queue shows it, to administrators only, sensitive content
 * behind a warning and a click.
 *
 * What a decision does. Each one has written reasons, is journaled
 * (moderation_actions: who, when, what, why) and is sent to the author, who
 * may contest it once: the appeal puts the case back in the queue. The
 * reporters hear that their report was examined, nothing about the other
 * account.
 *   hide     the shared plume, the list or the profile (photo, display name,
 *            bio) is shown to nobody but its author, who sees why
 *   restore  shown again
 *   warn     nothing changes but the author is told
 *   suspend  no sign-in until a date, every session and token refused, the
 *            account's public content hidden (lib/standing.ts)
 *   ban      the same, for good, and the Stripe subscription cancelled
 *   reinstate lifts a suspension or a ban (old sessions stay refused)
 *   dismiss  no action (« classé sans suite »)
 * Nobody can suspend or ban themselves, nor the last administrator.
 */

export const REPORTS_PER_HOUR = 10
/** Submissions an hour, updates included (per server process). */
export const SUBMISSIONS_PER_HOUR = 20
const submissions = new Map<string, number[]>()

/** Counts this submission; true when the reporter is over the limit. */
function tooMany(reporterId: string): boolean {
  const now = Date.now()
  const recent = (submissions.get(reporterId) ?? []).filter((t) => now - t < 3_600_000)
  recent.push(now)
  submissions.set(reporterId, recent)
  if (submissions.size > 10_000) submissions.clear()
  return recent.length > SUBMISSIONS_PER_HOUR
}
export { DETAILS_MAX }
export const REASON_MIN = 10
export const REASON_MAX = 2000
export const APPEAL_MAX = 1000
export const SUSPEND_MAX_DAYS = 365

export { ACTION_LABELS, REASON_LABELS, TARGET_LABELS }

/** Decisions the author may contest. */
const APPEALABLE = new Set<ModerationActionKind>(["hide", "warn", "suspend", "ban"])

type Result = { status: number; body: Record<string, unknown> }
const fail = (status: number, error: string): Result => ({ status, body: { error } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const frenchDate = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })

/* ------------------------------------------------------------------ reports */

/**
 * The target as `reporterId` sees it, with its author, or null when they
 * do not see it (or it is theirs). A profile may be named by handle.
 */
export async function reportableTarget(reporterId: string, type: unknown, rawId: unknown): Promise<{ targetType: ReportTargetType; targetId: string; authorId: string } | null> {
  if (typeof rawId !== "string" || !rawId) return null
  const db = await getDB()
  if (type === "share") {
    const access = await shareAccess(reporterId, rawId)
    // Only the recipient reports a share: the sender is its author.
    if (!access || access.role !== "recipient" || access.share.moderationId) return null
    return { targetType: "share", targetId: access.share.id, authorId: access.share.senderId }
  }
  if (type === "profile") {
    const repo = db.getRepository(UserEntity)
    const user = UUID.test(rawId) ? await repo.findOne({ where: { id: rawId } }) : await repo.findOne({ where: { username: rawId.trim().replace(/^@/, "").toLowerCase() } })
    if (!user || user.id === reporterId || !(await canSeeProfile(reporterId, user))) return null
    return { targetType: "profile", targetId: user.id, authorId: user.id }
  }
  if (type === "list") {
    const access = await listAccess(reporterId, rawId)
    if (!access || access.role === "owner" || !access.list.userId) return null
    return { targetType: "list", targetId: access.list.id, authorId: access.list.userId }
  }
  return null
}

/**
 * `{ targetType, targetId, reason, details? }` from `reporterId`. 201 for a
 * new report, 200 when it updated the reporter's earlier one, 404 for
 * anything they do not see, 429 past the hourly limit.
 */
export async function submitReport(reporterId: string, input: Record<string, unknown>): Promise<Result> {
  const reason = input.reason
  if (typeof reason !== "string" || !(REPORT_REASONS as readonly string[]).includes(reason)) return fail(400, "Choisis un motif.")
  const details = typeof input.details === "string" ? input.details.trim() : ""
  if (details.length > DETAILS_MAX) return fail(400, `Précision : ${DETAILS_MAX} caractères au plus.`)

  const tooFast = fail(429, "Trop de signalements en peu de temps. Réessaie dans une heure.")
  if (tooMany(reporterId)) return tooFast
  const db = await getDB()
  const repo = db.getRepository(ReportEntity)
  const since = new Date(Date.now() - 3_600_000)
  const recent = await repo.count({ where: { reporterId, kind: "report", createdAt: MoreThan(since) } })
  if (recent >= REPORTS_PER_HOUR) return tooFast

  const target = await reportableTarget(reporterId, input.targetType, input.targetId)
  if (!target) return fail(404, "Introuvable.")

  const now = new Date()
  const existing = await repo.findOne({ where: { reporterId, targetType: target.targetType, targetId: target.targetId, kind: "report" } })
  let report: Report
  let fresh: boolean
  if (existing) {
    fresh = existing.status !== "open"
    await repo.update(
      { id: existing.id },
      { reason, details: details || null, updatedAt: now, status: "open", ...(fresh ? { decisionId: null, closedAt: null, createdAt: now } : {}) }
    )
    report = { ...existing, reason, details: details || null, status: "open" }
  } else {
    fresh = true
    report = await repo.save(repo.create({ reporterId, ...target, targetUserId: target.authorId, kind: "report", reason, details: details || null, status: "open", updatedAt: now }))
  }
  if (fresh) await alertModerators(report)
  return { status: existing ? 200 : 201, body: { reported: true, updated: !!existing } }
}

/** Every administrator hears of a new report or appeal, in Muninn and on Discord. Never throws. */
async function alertModerators(report: Report): Promise<void> {
  try {
    const db = await getDB()
    const admins = await db.getRepository(UserEntity).find({ where: { role: "admin" }, select: { id: true, suspendedUntil: true, bannedAt: true } })
    for (const a of admins) if (!isRestricted(a) && a.id !== report.reporterId) await notify(a.id, "moderation_report", { reportId: report.id })
    const count = await db.getRepository(ReportEntity).count({ where: { targetType: report.targetType, targetId: report.targetId, status: "open" } })
    await sendModerationAlert({
      kind: report.kind,
      target: TARGET_LABELS[report.targetType],
      reason: report.kind === "appeal" ? null : REASON_LABELS[report.reason as ReportReason] ?? null,
      count,
    })
  } catch (err) {
    console.error("[moderation] alert", err instanceof Error ? err.message : err)
  }
}

/* -------------------------------------------------------------------- queue */

export interface Preview {
  kind: "share" | "list" | "profile"
  /** Held back: sensitive, or reported as sexual. The clear version comes from `reveal`. */
  veiled: boolean
  /** Gone since it was reported. */
  missing: boolean
  plume?: SharedPlume | null
  message?: string | null
  list?: { name: string; icon: string | null; visibility: string; count: number; items: { title: string; image: string | null; sensitive: boolean }[] }
  profile?: { username: string; displayName: string | null; bio: string | null; avatar: string | null }
}

/**
 * What a moderator sees of a target. Veiled when it is sensitive (an NSFW
 * tag or collection of its author) or someone reported it as sexual: then
 * nothing of it is sent until `reveal`.
 */
export async function preview(targetType: ReportTargetType, targetId: string, { reveal = false, sexual = false } = {}): Promise<Preview> {
  const db = await getDB()
  if (targetType === "share") {
    const share = await db.getRepository(BookmarkShareEntity).findOne({ where: { id: targetId } })
    const plume = share?.bookmarkId
      ? await db.getRepository(BookmarkEntity).findOne({ where: { id: share.bookmarkId }, select: ["id", "title", "url", "description", "image", "video", "type", "favicon", "dominantColor"] })
      : null
    const sensitive = !!plume && (await sensitiveIds([plume.id])).has(plume.id)
    const veiled = !reveal && (sensitive || sexual)
    if (!share) return { kind: "share", veiled: false, missing: true }
    if (veiled) return { kind: "share", veiled, missing: !plume }
    return { kind: "share", veiled: false, missing: !plume, plume: plume ? publicFace(plume) : null, message: share.message ?? null }
  }
  if (targetType === "list") {
    const list = await db.getRepository(ListEntity).findOne({ where: { id: targetId } })
    if (!list) return { kind: "list", veiled: false, missing: true }
    const items = await db.getRepository(ListItemEntity).find({ where: { listId: list.id }, order: { createdAt: "DESC" }, take: 8, relations: { bookmark: true } })
    const sensitive = await sensitiveIds(items.map((i) => i.bookmarkId))
    const count = await db.getRepository(ListItemEntity).count({ where: { listId: list.id } })
    const veiled = !reveal && (sexual || sensitive.size > 0)
    if (veiled) return { kind: "list", veiled, missing: false }
    return {
      kind: "list",
      veiled: false,
      missing: false,
      list: {
        name: list.name,
        icon: list.icon ?? null,
        visibility: list.visibility,
        count,
        items: items.map((i) => ({ title: i.bookmark?.title ?? "", image: i.bookmark?.image ?? null, sensitive: sensitive.has(i.bookmarkId) })),
      },
    }
  }
  const user = await db.getRepository(UserEntity).findOne({ where: { id: targetId } })
  if (!user) return { kind: "profile", veiled: false, missing: true }
  // A photo can be anything: reported as sexual, it waits for the click.
  if (!reveal && sexual) return { kind: "profile", veiled: true, missing: false }
  return { kind: "profile", veiled: false, missing: false, profile: { username: user.username, displayName: user.displayName ?? null, bio: user.bio ?? null, avatar: user.avatar ?? null } }
}

const authorFace = (u: User) => ({
  id: u.id,
  username: u.username,
  role: u.role,
  suspendedUntil: u.suspendedUntil && u.suspendedUntil.getTime() > Date.now() ? u.suspendedUntil : null,
  banned: !!u.bannedAt,
  profileHidden: !!u.profileModerationId,
})

/** Whether the target is currently hidden by a decision. */
async function hiddenState(targetType: ReportTargetType, targetId: string): Promise<boolean> {
  const db = await getDB()
  if (targetType === "share") return !!(await db.getRepository(BookmarkShareEntity).findOne({ where: { id: targetId }, select: { id: true, moderationId: true } }))?.moderationId
  if (targetType === "list") return !!(await db.getRepository(ListEntity).findOne({ where: { id: targetId }, select: { id: true, moderationId: true } }))?.moderationId
  if (targetType === "profile") return !!(await db.getRepository(UserEntity).findOne({ where: { id: targetId }, select: { id: true, profileModerationId: true } }))?.profileModerationId
  return false
}

/**
 * The open cases, oldest first: reports and appeals grouped by target, with
 * the reporters, the author, the author's history and a preview.
 */
export async function moderationQueue() {
  const db = await getDB()
  const open = await db.getRepository(ReportEntity).find({ where: { status: "open" }, order: { createdAt: "ASC" }, take: 500 })
  const groups = new Map<string, Report[]>()
  for (const r of open) {
    const key = `${r.targetType}:${r.targetId}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const userIds = [...new Set(open.flatMap((r) => [r.reporterId, r.targetUserId]).filter((x): x is string => !!x))]
  const users = new Map((userIds.length ? await db.getRepository(UserEntity).find({ where: { id: In(userIds) } }) : []).map((u) => [u.id, u]))
  const appealIds = open.map((r) => r.appealOfId).filter((x): x is string => !!x)
  const appealed = new Map((appealIds.length ? await db.getRepository(ModerationActionEntity).find({ where: { id: In(appealIds) } }) : []).map((a) => [a.id, a]))

  const cases = []
  for (const [key, reports] of groups) {
    const first = reports[0]
    const authorId = first.targetUserId ?? null
    const author = authorId ? users.get(authorId) : undefined
    const sexual = reports.some((r) => r.reason === "sexual")
    const appealReport = reports.find((r) => r.kind === "appeal")
    const contested = appealReport?.appealOfId ? appealed.get(appealReport.appealOfId) : undefined
    cases.push({
      key,
      targetType: first.targetType,
      targetId: first.targetId,
      author: author ? authorFace(author) : null,
      hidden: await hiddenState(first.targetType, first.targetId),
      reportCount: reports.filter((r) => r.kind === "report").length,
      firstAt: first.createdAt,
      reports: reports.map((r) => ({
        id: r.id,
        kind: r.kind,
        reason: r.reason,
        reasonLabel: REASON_LABELS[r.reason as ReportReason | "appeal"] ?? r.reason,
        details: r.details ?? null,
        at: r.updatedAt,
        reporter: users.get(r.reporterId)?.username ?? null,
      })),
      appeal: contested && appealReport
        ? { actionId: contested.id, action: contested.action, actionLabel: ACTION_LABELS[contested.action], reason: contested.reason, decidedAt: contested.createdAt, message: appealReport.details ?? null }
        : null,
      history: authorId ? await authorHistory(authorId) : null,
      preview: await preview(first.targetType, first.targetId, { sexual }),
    })
  }
  return cases
}

/** What the author was reported for and decided about before. */
async function authorHistory(userId: string) {
  const db = await getDB()
  const decisions = await db.getRepository(ModerationActionEntity).find({ where: { targetUserId: userId }, order: { createdAt: "DESC" }, take: 10 })
  const reportsReceived = await db.getRepository(ReportEntity).count({ where: { targetUserId: userId, kind: "report" } })
  return {
    reportsReceived,
    decisions: decisions.map((d) => ({ id: d.id, action: d.action, label: ACTION_LABELS[d.action], targetType: d.targetType, reason: d.reason, at: d.createdAt, until: d.until ?? null })),
  }
}

/** The journal, newest first. */
export async function moderationLog(limit = 100) {
  const db = await getDB()
  const rows = await db.getRepository(ModerationActionEntity).find({ order: { createdAt: "DESC" }, take: Math.min(limit, 500) })
  const ids = [...new Set(rows.flatMap((r) => [r.moderatorId, r.targetUserId]).filter((x): x is string => !!x))]
  const users = new Map((ids.length ? await db.getRepository(UserEntity).find({ where: { id: In(ids) }, select: { id: true, username: true } }) : []).map((u) => [u.id, u.username]))
  return rows.map((r) => ({
    id: r.id,
    at: r.createdAt,
    moderator: r.moderatorId ? users.get(r.moderatorId) ?? null : null,
    author: r.targetUserId ? users.get(r.targetUserId) ?? null : null,
    authorId: r.targetUserId ?? null,
    targetType: r.targetType,
    targetId: r.targetId,
    target: TARGET_LABELS[r.targetType],
    action: r.action,
    label: ACTION_LABELS[r.action],
    reason: r.reason,
    until: r.until ?? null,
    reportCount: r.reportCount,
    appealedAt: r.appealedAt ?? null,
    appealMessage: r.appealMessage ?? null,
  }))
}

/* ------------------------------------------------------------------ actions */

export interface ActionDeps {
  /** Cancels a Stripe subscription; injected by the checks so nothing reaches Stripe. */
  cancelSubscription?: (subscriptionId: string) => Promise<void>
}

/** The author of a target, or null when it no longer exists. */
async function authorOf(targetType: ReportTargetType, targetId: string): Promise<User | null> {
  const db = await getDB()
  const users = db.getRepository(UserEntity)
  if (targetType === "share") {
    const share = await db.getRepository(BookmarkShareEntity).findOne({ where: { id: targetId }, select: { id: true, senderId: true } })
    return share ? users.findOne({ where: { id: share.senderId } }) : null
  }
  if (targetType === "list") {
    const list = await db.getRepository(ListEntity).findOne({ where: { id: targetId }, select: { id: true, userId: true } })
    return list?.userId ? users.findOne({ where: { id: list.userId } }) : null
  }
  return users.findOne({ where: { id: targetId } })
}

/** Administrators who can still act, other than `except`. */
async function otherActiveAdmins(except: string): Promise<number> {
  const db = await getDB()
  const admins = await db.getRepository(UserEntity).find({ where: { role: "admin" }, select: { id: true, suspendedUntil: true, bannedAt: true } })
  return admins.filter((a) => a.id !== except && !isRestricted(a)).length
}

/**
 * A moderator's decision: `{ targetType, targetId, action, reason, days? }`.
 * The target is the case's (a share, a list, a profile, or an account for
 * an appeal of a suspension); suspend, ban and reinstate act on its author's
 * account. Closes the open reports on the target.
 */
export async function applyAction(moderator: SessionUser, input: Record<string, unknown>, deps: ActionDeps = {}): Promise<Result> {
  if (moderator.role !== "admin") return fail(403, "Réservé aux administrateurs.")
  const action = input.action as ModerationActionKind
  if (!(MODERATION_ACTIONS as readonly string[]).includes(action)) return fail(400, "Action inconnue.")
  const targetType = input.targetType as ReportTargetType
  if (!["share", "list", "profile", "account"].includes(targetType)) return fail(400, "Cible inconnue.")
  const targetId = typeof input.targetId === "string" && UUID.test(input.targetId) ? input.targetId : null
  if (!targetId) return fail(400, "Cible inconnue.")
  const reason = typeof input.reason === "string" ? input.reason.trim() : ""
  if (reason.length < REASON_MIN) return fail(400, `Écris l'exposé des motifs (${REASON_MIN} caractères au moins) : il est envoyé à l'auteur.`)
  if (reason.length > REASON_MAX) return fail(400, `Exposé des motifs : ${REASON_MAX} caractères au plus.`)
  if ((action === "hide" || action === "restore") && targetType === "account") return fail(400, "Un compte se suspend ou se bannit ; il ne se masque pas.")

  const author = await authorOf(targetType, targetId)
  if (!author) return fail(404, "Ce contenu n'existe plus.")

  let until: Date | null = null
  if (action === "suspend") {
    const days = Number(input.days)
    if (!Number.isInteger(days) || days < 1 || days > SUSPEND_MAX_DAYS) return fail(400, `Durée : de 1 à ${SUSPEND_MAX_DAYS} jours.`)
    until = new Date(Date.now() + days * 86_400_000)
  }
  if (action === "suspend" || action === "ban") {
    if (author.id === moderator.id) return fail(409, "On ne peut pas se suspendre ni se bannir soi-même.")
    if (author.role === "admin" && (await otherActiveAdmins(author.id)) < 1) return fail(409, "C'est le dernier administrateur : il ne peut pas être suspendu ni banni.")
  }

  const db = await getDB()
  const reports = db.getRepository(ReportEntity)
  const openReports = await reports.find({ where: { targetType, targetId, status: "open" } })
  const journal = db.getRepository(ModerationActionEntity)
  const decision: ModerationAction = await journal.save(
    journal.create({
      moderatorId: moderator.id,
      targetType,
      targetId,
      targetUserId: author.id,
      action,
      reason,
      until,
      reportCount: openReports.filter((r) => r.kind === "report").length,
    })
  )

  // The effect.
  const users = db.getRepository(UserEntity)
  const now = new Date()
  if (action === "hide" || action === "restore") {
    const moderationId = action === "hide" ? decision.id : null
    if (targetType === "share") await db.getRepository(BookmarkShareEntity).update({ id: targetId }, { moderationId })
    else if (targetType === "list") await db.getRepository(ListEntity).update({ id: targetId }, { moderationId })
    else await users.update({ id: targetId }, { profileModerationId: moderationId })
  } else if (action === "suspend" || action === "ban") {
    await users.update(
      { id: author.id },
      action === "ban"
        ? { bannedAt: now, suspendedUntil: null, standingActionId: decision.id, tokensValidAfter: now }
        : { suspendedUntil: until, standingActionId: decision.id, tokensValidAfter: now }
    )
    forgetUser(author.id)
    if (action === "ban") await cancelOnBan(author, deps)
  } else if (action === "reinstate") {
    await users.update({ id: author.id }, { bannedAt: null, suspendedUntil: null, standingActionId: null })
    forgetUser(author.id)
  }

  // The reports it answers close; the people involved hear of it.
  if (openReports.length) {
    await reports.update({ id: In(openReports.map((r) => r.id)) }, { status: "closed", decisionId: decision.id, closedAt: now })
  }
  const appealed = openReports.some((r) => r.kind === "appeal")
  if (action !== "dismiss" || appealed) await notify(author.id, "moderation_decision", { moderationId: decision.id })
  const reporters = [...new Set(openReports.filter((r) => r.kind === "report").map((r) => r.reporterId))]
  for (const r of reporters) if (r !== author.id) await notify(r, "moderation_outcome", { moderationId: decision.id })

  return { status: 201, body: { id: decision.id, action, closed: openReports.length } }
}

/**
 * A ban ends the paid subscription too: Stripe stops charging at once. On
 * a server without billing, or an account without a live subscription,
 * nothing is asked of Stripe. A failure is logged for the administrator to
 * finish by hand in Stripe's dashboard; the ban stands.
 */
export async function cancelOnBan(user: Pick<User, "id" | "stripeSubscriptionId" | "subscriptionStatus">, deps: ActionDeps = {}): Promise<"cancelled" | "none" | "failed"> {
  if (!billingEnabled() && !deps.cancelSubscription) return "none"
  if (!user.stripeSubscriptionId || !isSubscribed(user)) return "none"
  try {
    const cancel = deps.cancelSubscription ?? (async (id: string) => (await import("./stripe")).cancelSubscription(id))
    await cancel(user.stripeSubscriptionId)
    return "cancelled"
  } catch (err) {
    console.error("[moderation] ban: subscription not cancelled, do it in Stripe:", user.id, err instanceof Error ? err.message : err)
    return "failed"
  }
}

/* --------------------------------------------------- decisions and appeals */

/** How a decision names what it is about, to its author. No plume title: it may be sensitive. */
async function whatLabel(d: ModerationAction): Promise<string> {
  if (d.targetType === "list") {
    const db = await getDB()
    const list = await db.getRepository(ListEntity).findOne({ where: { id: d.targetId }, select: { id: true, name: true } })
    return list ? `Ta liste « ${list.name} »` : "Une de tes listes"
  }
  if (d.targetType === "share") return "Une plume que tu as partagée"
  if (d.targetType === "profile") return "Ton profil (photo, nom affiché, bio)"
  return "Ton compte"
}

/** The sentence of a decision, for its author (notifications, the decision page). */
export async function decisionHeadline(d: ModerationAction): Promise<string> {
  const label = await whatLabel(d)
  const what = label.charAt(0).toLowerCase() + label.slice(1)
  switch (d.action) {
    case "hide":
      return `Masqué par la modération : ${what}`
    case "restore":
      return `De nouveau visible : ${what}`
    case "warn":
      return `Avertissement de la modération (${what})`
    case "suspend":
      return `Ton compte est suspendu${d.until ? ` jusqu'au ${frenchDate(d.until)}` : ""}`
    case "ban":
      return "Ton compte est banni"
    case "reinstate":
      return "Ton compte est rétabli"
    case "dismiss":
      return "Ta contestation a été examinée : la décision est maintenue"
  }
}

/** What a reporter is told: that it was examined, and whether anything was done. Nothing about the other account. */
export function outcomeText(d: Pick<ModerationAction, "action">): string {
  return d.action === "dismiss" || d.action === "restore" || d.action === "reinstate"
    ? "Ton signalement a été examiné : aucune mesure n'a été jugée nécessaire."
    : "Ton signalement a été examiné : des mesures ont été prises. Merci."
}

/** A decision as its author sees it, or null when it is not about them. */
export async function decisionFor(userId: string, id: string) {
  if (!UUID.test(id)) return null
  const db = await getDB()
  const d = await db.getRepository(ModerationActionEntity).findOne({ where: { id, targetUserId: userId } })
  if (!d) return null
  const pending = d.appealedAt
    ? await db.getRepository(ReportEntity).exists({ where: { appealOfId: d.id, kind: "appeal", status: "open" } })
    : false
  return {
    id: d.id,
    action: d.action,
    label: ACTION_LABELS[d.action],
    headline: await decisionHeadline(d),
    targetType: d.targetType,
    targetId: d.targetType === "list" ? d.targetId : null,
    reason: d.reason,
    until: d.until ?? null,
    at: d.createdAt,
    appealable: APPEALABLE.has(d.action) && !d.appealedAt,
    appealedAt: d.appealedAt ?? null,
    appealMessage: d.appealMessage ?? null,
    appealPending: pending,
  }
}

/**
 * The author contests decision `id`: `message` (required). Once per
 * decision. Puts the case back in the queue (a report of kind « appeal »)
 * and tells the moderators.
 */
export async function appeal(userId: string, id: string, message: unknown): Promise<Result> {
  if (!UUID.test(id)) return fail(404, "Introuvable.")
  const text = typeof message === "string" ? message.trim() : ""
  if (text.length < 5) return fail(400, "Explique en quelques mots pourquoi tu contestes cette décision.")
  if (text.length > APPEAL_MAX) return fail(400, `Message : ${APPEAL_MAX} caractères au plus.`)
  const db = await getDB()
  const journal = db.getRepository(ModerationActionEntity)
  const d = await journal.findOne({ where: { id, targetUserId: userId } })
  if (!d) return fail(404, "Introuvable.")
  if (!APPEALABLE.has(d.action)) return fail(400, "Cette décision ne se conteste pas.")
  if (d.appealedAt) return fail(409, "Tu as déjà contesté cette décision.")

  const now = new Date()
  // Only the first appeal counts, even when two arrive at once.
  const claimed = await journal
    .createQueryBuilder()
    .update()
    .set({ appealedAt: now, appealMessage: text })
    .where(`id = :id AND "appealedAt" IS NULL`, { id })
    .execute()
  if (!claimed.affected) return fail(409, "Tu as déjà contesté cette décision.")

  // A suspension or a ban is about the account; anything else, about its target.
  const targetType: ReportTargetType = d.action === "suspend" || d.action === "ban" ? "account" : d.targetType
  const targetId = targetType === "account" ? userId : d.targetId
  const repo = db.getRepository(ReportEntity)
  const existing = await repo.findOne({ where: { reporterId: userId, targetType, targetId, kind: "appeal" } })
  let report: Report
  if (existing) {
    await repo.update({ id: existing.id }, { details: text, appealOfId: d.id, status: "open", decisionId: null, closedAt: null, createdAt: now, updatedAt: now })
    report = { ...existing, details: text, appealOfId: d.id, status: "open" }
  } else {
    report = await repo.save(repo.create({ reporterId: userId, targetType, targetId, targetUserId: userId, kind: "appeal", reason: "appeal", details: text, appealOfId: d.id, status: "open", updatedAt: now }))
  }
  await alertModerators(report)
  return { status: 201, body: { appealed: true } }
}

/**
 * Why an account may not sign in, with the decision's reasons, for the
 * sign-in screens. Null when it may.
 */
export async function standingFor(user: User) {
  const r = restrictionOf(user)
  if (!r) return null
  const db = await getDB()
  const d = r.actionId ? await db.getRepository(ModerationActionEntity).findOne({ where: { id: r.actionId } }) : null
  return {
    kind: r.kind,
    until: r.until,
    reason: d?.reason ?? null,
    decisionId: d?.id ?? null,
    appealable: !!d && APPEALABLE.has(d.action) && !d.appealedAt,
    appealedAt: d?.appealedAt ?? null,
    message:
      r.kind === "banned"
        ? "Ton compte a été banni par la modération."
        : `Ton compte est suspendu jusqu'au ${frenchDate(r.until!)}.`,
  }
}

/** For the author's own screens: why a list, a share or their profile is hidden. */
export async function hiddenBecause(moderationId: string | null | undefined): Promise<{ decisionId: string; reason: string; at: Date } | null> {
  if (!moderationId) return null
  const db = await getDB()
  const d = await db.getRepository(ModerationActionEntity).findOne({ where: { id: moderationId }, select: { id: true, reason: true, createdAt: true } })
  return d ? { decisionId: d.id, reason: d.reason, at: d.createdAt } : null
}
