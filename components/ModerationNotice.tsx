import { ShieldAlert } from "lucide-react"
import Link from "next/link"

/**
 * To the author only: this content is hidden from everyone else by a
 * moderation decision, why, and the way to the decision (to contest it).
 */
export function ModerationNotice({ title, moderation }: { title: string; moderation: { decisionId: string; reason: string } }) {
  return (
    <div className="inset flex gap-3 rounded-[18px] px-4 py-3 text-sm" role="note">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-muninn-coral" />
      <div className="min-w-0 flex-1">
        <p className="font-bold text-muninn-ink">{title}</p>
        <p className="mt-1 line-clamp-3 whitespace-pre-line text-muninn-ink/75">{moderation.reason}</p>
        <Link href={`/decisions/${moderation.decisionId}`} className="mt-1.5 inline-block text-xs font-bold text-muninn-teal hover:underline">
          Voir la décision et la contester
        </Link>
      </div>
    </div>
  )
}
