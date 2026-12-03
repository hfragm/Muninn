"use client"

import { Folder, Home, ListChecks, MoreHorizontal, X } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense, useState } from "react"
import { Sidebar, SidebarSkeleton } from "./Sidebar"
import { CreateButtonFace } from "./CreateButton"
import { UnreadBadge } from "./NotificationBell"
import { useUnread } from "@/lib/use-unread"

type SidebarProps = React.ComponentProps<typeof Sidebar>

const TABS = [
  { href: "/", label: "Plumes", Icon: Home },
  { href: "/collections", label: "Collections", Icon: Folder },
  { href: "/lists", label: "Listes", Icon: ListChecks },
]

/**
 * The phone layout of the website, as in the app's tab bar: under 768 px the
 * sidebar goes away and a raised bar sits at the bottom (Plumes, Collections,
 * the + in the middle, Listes, Plus). « Plus » slides the whole sidebar in
 * as a drawer, so every page stays one tap away.
 */
export function MobileNav(props: SidebarProps) {
  const pathname = usePathname()
  // The bell lives in the drawer's footer: « Plus » carries its count meanwhile.
  const unread = useUnread()
  // The page the drawer was opened on: navigating anywhere closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const drawer = openOn === pathname
  const setDrawer = (v: boolean) => setOpenOn(v ? pathname : null)

  // The wall is a full-screen projection: no bar over it.
  if (pathname === "/wall") return null
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href))
  const tab = (t: (typeof TABS)[number]) => (
    <Link
      key={t.href}
      href={t.href}
      aria-label={t.label}
      aria-current={active(t.href) ? "page" : undefined}
      className={`flex h-12 w-14 items-center justify-center rounded-full transition-transform active:scale-90 ${active(t.href) ? "inset text-muninn-teal" : "text-muninn-ink/70"}`}
    >
      <t.Icon className="h-[22px] w-[22px]" strokeWidth={2} />
    </Link>
  )

  return (
    <>
      <nav aria-label="Navigation" className="fixed inset-x-4 bottom-[max(14px,env(safe-area-inset-bottom))] z-[80] md:hidden">
        <div className="raised relative flex h-16 items-center justify-around rounded-full bg-muninn-paper px-2">
          {tab(TABS[0])}
          {tab(TABS[1])}
          <span className="w-14" aria-hidden="true" />
          {tab(TABS[2])}
          <button
            type="button"
            onClick={() => setDrawer(true)}
            aria-label={unread ? `Plus, ${unread} notification${unread > 1 ? "s" : ""} non lue${unread > 1 ? "s" : ""}` : "Plus"}
            aria-expanded={drawer}
            className={`relative flex h-12 w-14 items-center justify-center rounded-full transition-transform active:scale-90 ${drawer ? "inset text-muninn-teal" : "text-muninn-ink/70"}`}
          >
            <MoreHorizontal className="h-6 w-6" strokeWidth={2} />
            {unread > 0 ? <UnreadBadge count={unread} className="absolute right-1 top-1" /> : null}
          </button>
          <Link
            href="/?add=1"
            aria-label="Nouvelle plume"
            className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-[62%] rounded-full transition-transform active:scale-90"
          >
            <CreateButtonFace size={62} />
          </Link>
        </div>
      </nav>

      {drawer ? (
        <div className="fixed inset-0 z-[95] md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button aria-label="Fermer le menu" onClick={() => setDrawer(false)} className="absolute inset-0 bg-muninn-ink/25" />
          <div className="absolute inset-y-0 left-0 flex w-[min(300px,85vw)] animate-[slidein_.25s_cubic-bezier(.34,1.2,.5,1)] shadow-2xl">
            <Suspense fallback={<SidebarSkeleton />}>
              <Sidebar {...props} />
            </Suspense>
            <button
              type="button"
              onClick={() => setDrawer(false)}
              aria-label="Fermer le menu"
              className="raised-sm absolute -right-14 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-muninn-paper text-muninn-ink"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}
