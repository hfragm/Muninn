"use client"

import { Flag, Loader2, X } from "lucide-react"
import { useState } from "react"
import { useToast } from "@/components/Toaster"
import { DETAILS_MAX, REASON_LABELS, REPORT_REASON_KEYS, type ReportReasonKey } from "@/lib/moderation-labels"
import { useDialog } from "@/lib/use-dialog"

/**
 * « Signaler »: a reason from the short list, a few words if wanted, sent
 * to the moderators (/api/reports). Offers to block the account too, when
 * there is one to block. The server checks the reporter really sees what
 * they report.
 */
export function ReportDialog({
  targetType,
  targetId,
  what,
  block,
  onClose,
  onBlocked,
}: {
  targetType: "share" | "profile" | "list"
  targetId: string
  /** « cette plume », « ce profil », « cette liste ». */
  what: string
  /** The account behind it, to offer blocking it as well. */
  block?: { userId: string; name: string }
  onClose: () => void
  onBlocked?: () => void
}) {
  const toast = useToast()
  const ref = useDialog(true, onClose)
  const [reason, setReason] = useState<ReportReasonKey | null>(null)
  const [details, setDetails] = useState("")
  const [alsoBlock, setAlsoBlock] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function send() {
    if (!reason) return
    setBusy(true)
    setError("")
    const res = await fetch("/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ targetType, targetId, reason, details: details.trim() || undefined }),
    }).catch(() => null)
    const data = await res?.json().catch(() => null)
    if (!res?.ok) {
      setError(data?.error ?? "Envoi impossible, réessaie.")
      setBusy(false)
      return
    }
    if (alsoBlock && block) {
      const b = await fetch("/api/blocks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: block.userId }) }).catch(() => null)
      if (b?.ok) onBlocked?.()
    }
    toast.success(data?.updated ? "Signalement mis à jour. Merci." : "Signalement envoyé. Merci.")
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-muninn-ink/30 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        onClick={(e) => e.stopPropagation()}
        className="raised max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-muninn-paper p-5 sm:rounded-[28px]"
      >
        <div className="mb-3 flex items-center gap-2">
          <Flag className="h-5 w-5 text-muninn-coral" />
          <h2 id="report-title" className="flex-1 text-base font-bold text-muninn-ink">
            Signaler {what}
          </h2>
          <button onClick={onClose} aria-label="Fermer" className="flex h-8 w-8 items-center justify-center rounded-full text-muninn-sub hover:text-muninn-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-3 text-xs leading-relaxed text-muninn-sub">
          Ton signalement est lu par la modération ; la personne concernée ne sait pas qui l&apos;a fait. Tu seras prévenu de la suite.
        </p>
        <fieldset className="space-y-1.5">
          <legend className="mb-1.5 text-xs font-bold text-muninn-sub">Motif</legend>
          {REPORT_REASON_KEYS.map((key) => (
            <label key={key} className={`flex cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm ${reason === key ? "inset text-muninn-ink" : "text-muninn-ink/80 hover:bg-muninn-muted/40"}`}>
              <input type="radio" name="reason" value={key} checked={reason === key} onChange={() => setReason(key)} className="h-4 w-4 accent-muninn-coral" />
              {REASON_LABELS[key]}
            </label>
          ))}
        </fieldset>
        <label htmlFor="report-details" className="mb-1.5 mt-4 block text-xs font-bold text-muninn-sub">
          Précision (facultatif)
        </label>
        <textarea
          id="report-details"
          value={details}
          onChange={(e) => setDetails(e.target.value.slice(0, DETAILS_MAX))}
          rows={3}
          maxLength={DETAILS_MAX}
          className="inset w-full rounded-[16px] p-3 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
        />
        <p className="mt-1 text-right font-mono text-[10.5px] text-muninn-sub">
          {details.length} / {DETAILS_MAX}
        </p>
        {block && (
          <label className="mt-2 flex items-center gap-3 px-1 text-sm text-muninn-ink">
            <input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} className="h-4 w-4 accent-muninn-coral" />
            Bloquer aussi {block.name}
          </label>
        )}
        {error && <p className="mt-2 text-xs text-muninn-coral">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="h-10 rounded-full px-4 text-sm font-bold text-muninn-sub hover:text-muninn-ink">
            Annuler
          </button>
          <button
            onClick={() => void send()}
            disabled={!reason || busy}
            className="flex h-10 items-center gap-2 rounded-full bg-muninn-coral px-5 text-sm font-bold text-white disabled:opacity-40"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Signaler
          </button>
        </div>
      </div>
    </div>
  )
}
