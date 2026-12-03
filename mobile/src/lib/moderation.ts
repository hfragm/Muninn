/**
 * The words of moderation, as the website has them (lib/moderation-labels.ts
 * on the server). The app only reports and blocks; deciding happens on the
 * website's moderation page.
 */

export const REPORT_REASONS = [
  { key: "illegal", label: "Contenu illégal" },
  { key: "hate", label: "Haine ou harcèlement" },
  { key: "sexual", label: "Contenu sexuel non marqué sensible" },
  { key: "spam", label: "Spam ou arnaque" },
  { key: "rights", label: "Atteinte à mes droits (droit d'auteur, vie privée)" },
  { key: "other", label: "Autre" },
] as const

export type ReportReason = (typeof REPORT_REASONS)[number]["key"]

/** Free text a reporter may add. */
export const DETAILS_MAX = 1000

/** What a moderation decision hid from others, as shown to its author. */
export interface Moderation {
  decisionId: string
  reason: string
}
