"use client"

import { Bell } from "lucide-react"
import Link from "next/link"
import { useUnread } from "@/lib/use-unread"

/**
 * The bell of the sidebar's footer row: opens « Notifications », with the
 * unread count on it. Same raised round button as its neighbours (lens,
 * NSFW, theme), on a well tinted by the row (`--tint`).
 */
export function NotificationBell() {
  const unread = useUnread()
  const label = unread ? `Notifications, ${unread} non lue${unread > 1 ? "s" : ""}` : "Notifications"
  return (
    <Link
      href="/notifications"
      title={label}
      aria-label={label}
      className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[color-mix(in_srgb,var(--tint)_14%,transparent)] text-[var(--tint)] transition-transform active:scale-95"
    >
      <Bell className="h-4 w-4" />
      {unread > 0 ? <UnreadBadge count={unread} className="absolute -right-1.5 -top-1.5" /> : null}
    </Link>
  )
}

/** The count in a small coral pill, as the phone's tab badge. */
export function UnreadBadge({ count, className = "" }: { count: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-muninn-coral px-1 font-mono text-[10px] font-bold leading-none text-white shadow-sm ${className}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  )
}
