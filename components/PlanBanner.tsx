"use client"

import { Sparkles, X } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import { daysLeft, longDate, MANAGE_PATH, type Billing } from "@/lib/billing-client"

/**
 * One line at the top of the app about the plan, when there is something to
 * say, on the hosted service only (nothing on a self-hosted server, nothing
 * during the beta, nothing for the administrator or a subscriber):
 *
 * - an account from the beta, in its offered period: until when it keeps
 *   everything, and what comes after;
 * - the free plan nearly full (ten plumes left or fewer), or full.
 *
 * Read again on each page change, so it follows plumes added or deleted.
 * Closing it hides that message for a day, in this browser.
 */
type Notice = { key: string; tone: "info" | "warn"; text: string; cta: string }

function noticeOf(b: Billing): Notice | null {
  if (!b.required || b.admin || b.subscription?.active) return null
  if (b.exempt === "grace" && b.graceUntil) {
    const left = daysLeft(b.graceUntil)
    return {
      key: `grace:${b.graceUntil}`,
      tone: "info",
      text: `La bêta est terminée : tu gardes tout, sans limite, jusqu'au ${longDate(b.graceUntil)} (${left} jour${left > 1 ? "s" : ""}). Ensuite, formule gratuite jusqu'à ${b.limit} plumes, ou Muninn Cloud.`,
      cta: "Voir les formules",
    }
  }
  if (b.remaining === null) return null
  if (b.remaining <= 0) {
    return {
      key: "full",
      tone: "warn",
      text: `Tu as atteint les ${b.limit} plumes de la formule gratuite. Tout reste consultable ; pour en ajouter, passe à Muninn Cloud.`,
      cta: "Passer à Muninn Cloud",
    }
  }
  if (b.remaining <= 10) {
    return {
      key: "near",
      tone: "info",
      text: `Plus que ${b.remaining} plume${b.remaining > 1 ? "s" : ""} dans la formule gratuite (${b.count} / ${b.limit}).`,
      cta: "Passer à Muninn Cloud",
    }
  }
  return null
}

const dismissKey = (key: string) => `muninn-plan-banner:${key}`

function dismissed(key: string): boolean {
  try {
    const at = Number(localStorage.getItem(dismissKey(key)) ?? 0)
    return Date.now() - at < 86_400_000
  } catch {
    return false
  }
}

export function PlanBanner() {
  const pathname = usePathname()
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => {
    let live = true
    fetch("/api/billing")
      .then((r) => (r.ok ? r.json() : null))
      .then((b: Billing | null) => {
        if (!live || !b) return
        const n = noticeOf(b)
        setNotice(n && !dismissed(n.key) ? n : null)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [pathname])

  // Not on the page it points to, nor on the ambient wall.
  if (!notice || pathname === MANAGE_PATH || pathname.startsWith("/wall")) return null

  function close() {
    try {
      localStorage.setItem(dismissKey(notice!.key), String(Date.now()))
    } catch {
      // Not stored: it comes back on the next page.
    }
    setNotice(null)
  }

  return (
    <div role="status" className="shrink-0 px-3 pt-3 md:px-6">
      <div className={`raised-sm flex items-center gap-3 rounded-[20px] px-4 py-2.5 text-sm ${notice.tone === "warn" ? "text-muninn-coral" : "text-muninn-ink"}`}>
        <Sparkles className={`h-4 w-4 shrink-0 ${notice.tone === "warn" ? "text-muninn-coral" : "text-muninn-prune"}`} />
        <p className="min-w-0 flex-1 text-xs font-semibold leading-snug sm:text-sm">{notice.text}</p>
        <Link href={MANAGE_PATH} className="shrink-0 rounded-full bg-muninn-teal px-3 py-1.5 text-xs font-bold text-white">
          {notice.cta}
        </Link>
        <button onClick={close} aria-label="Masquer" className="shrink-0 rounded-full p-1 text-muninn-sub hover:text-muninn-ink">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
