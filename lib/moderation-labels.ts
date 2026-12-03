/**
 * The words of moderation, shared by the server (lib/moderation.ts) and the
 * website's screens. Pure: no database, safe in a client component. The
 * phone app keeps its own copy (mobile/src/lib/moderation.ts).
 */

export const REPORT_REASON_KEYS = ["illegal", "hate", "sexual", "spam", "rights", "other"] as const
export type ReportReasonKey = (typeof REPORT_REASON_KEYS)[number]

export const REASON_LABELS: Record<ReportReasonKey | "appeal", string> = {
  illegal: "Contenu illégal",
  hate: "Haine ou harcèlement",
  sexual: "Contenu sexuel non marqué sensible",
  spam: "Spam ou arnaque",
  rights: "Atteinte à mes droits (droit d'auteur, vie privée)",
  other: "Autre",
  appeal: "Contestation d'une décision",
}

export type TargetKind = "share" | "profile" | "list" | "account"

export const TARGET_LABELS: Record<TargetKind, string> = {
  share: "Plume partagée",
  profile: "Profil",
  list: "Liste",
  account: "Compte",
}

export type ActionKind = "hide" | "restore" | "warn" | "suspend" | "ban" | "reinstate" | "dismiss"

export const ACTION_LABELS: Record<ActionKind, string> = {
  hide: "Contenu masqué",
  restore: "Contenu rétabli",
  warn: "Avertissement",
  suspend: "Compte suspendu",
  ban: "Compte banni",
  reinstate: "Compte rétabli",
  dismiss: "Classé sans suite",
}

/** Free text a reporter may add. */
export const DETAILS_MAX = 1000
