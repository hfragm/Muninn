"use client"

import { BarChart2, CalendarClock, ChevronRight, Code2, FolderOpen, Glasses, Home, ListChecks, LogOut, Monitor, Settings, Shuffle, Sprout, Tag, Users } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { signOut } from "next-auth/react"
import { cn } from "@/lib/utils"
import { ThemeToggle } from "./ThemeToggle"
import { LensSwitcher } from "./LensSwitcher"
import { Logo } from "./Logo"
import { NsfwToggle } from "./NsfwToggle"
import { NotificationBell } from "./NotificationBell"

interface Collection { id: string; name: string; icon?: string | null; coverImage?: string | null; nsfw?: boolean }
interface TagItem { id: string; name: string; color: string }

/**
 * Tag and collection entries link to `/?tag=` / `?collection=` rather than
 * calling back into a parent. The sidebar is rendered by a server layout that
 * cannot pass handlers, so the previous callback props were never supplied and
 * every chip was inert. Driving it from the URL also makes filters shareable
 * and survives the back button.
 */
interface SidebarProps {
  collections: Collection[]
  tags: TagItem[]
}

/** Override via NEXT_PUBLIC_SOURCE_URL if you deploy a fork — see AGPL-3.0 §13. */
const SOURCE_URL = process.env.NEXT_PUBLIC_SOURCE_URL || "https://github.com/hfragm/muninn"

/**
 * The menu in groups of raised cards, as the phone's « Plus » screen: each
 * row an icon on a well tinted in its colour, a bold label, a hairline
 * between rows. Same colours as on the phone.
 */
const LIGHT_TINT: Record<string, string> = { teal: "#0a7d76", ciel: "#2f9bff", orange: "#a86e00", prune: "#6e4bff", sub: "#5b5d7e" }

/** Also the crash fallback's list (SidebarBoundary): one list, so a new page cannot be missing there. */
export const NAV_GROUPS = [
  [
    { href: "/", label: "Plumes", icon: Home, tint: "teal" },
    { href: "/collections", label: "Collections", icon: FolderOpen, tint: "ciel" },
    { href: "/lists", label: "Listes", icon: ListChecks, tint: "orange" },
  ],
  [
    { href: "/review", label: "Élagage", icon: Sprout, tint: "teal" },
    { href: "/discover", label: "Découvrir", icon: Shuffle, tint: "prune" },
    { href: "/tags", label: "Tags", icon: Tag, tint: "orange" },
    { href: "/lenses", label: "Lentilles", icon: Glasses, tint: "ciel" },
    { href: "/stats", label: "Statistiques", icon: BarChart2, tint: "prune" },
  ],
  [
    { href: "/wall", label: "Mur", icon: Monitor, tint: "ciel" },
    { href: "/wall/programs", label: "Programmes", icon: CalendarClock, tint: "ciel" },
    { href: "/friends", label: "Amis", icon: Users, tint: "teal" },
    { href: "/settings", label: "Réglages", icon: Settings, tint: "sub" },
  ],
]

/** `collections` and `tags` are kept for the layout that passes them; the menu no longer lists them. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function Sidebar(_props: SidebarProps) {
  const pathname = usePathname()

  return (
    /*
      No entrance animation.

      This used to be a motion.aside fading in from opacity 0. Framer Motion
      applies `initial` during SSR, so any hitch in hydrating this subtree left
      the entire navigation permanently invisible — which is exactly what
      happened when useSearchParams() was added without a Suspense boundary.

      Persistent chrome shouldn't animate in on every mount anyway, and primary
      navigation must never depend on JavaScript to become visible.
    */
    // Part of the same sheet of paper as the page: no edge, no shadow between them.
    <aside className="relative z-10 flex h-full w-60 shrink-0 flex-col bg-muninn-paper px-4 py-4">
      {/* Fixed header: the paper raven alone, the page title already says MUNINN. */}
      <Link href="/" aria-label="Muninn, accueil" className="mb-2 block shrink-0 px-1">
        <Logo variant="badge" size={96} priority className="flex justify-center" />
      </Link>

      {/* Not a scroll box: the menu fits, and a scroll box clipped the cards' shadows. */}
      <div className="min-h-0 flex-1 py-1">
      {/* As the phone's « Plus » screen: raised cards, roomy rows, a tinted well per
          icon, a hairline inset between rows, a chevron; the open page is marked in teal. */}
      <nav className="space-y-3">
        {NAV_GROUPS.map((group, g) => (
          // The hairline between rows is drawn by each row (above it), so a hovered
          // row can hide its own line and the next row's: the highlight then
          // takes the whole row, edge to edge.
          <div key={g} className="raised rounded-[22px] p-1.5 [&>a:hover+a]:before:opacity-0">
            {group.map(({ href, label, icon: Icon, tint }, i) => {
              const on = pathname === href
              // Fallbacks: Tailwind only emits the theme colours a class uses.
              const color = `var(--color-muninn-${tint}, ${LIGHT_TINT[tint]})`
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-[16px] px-2 py-2 text-[14px] font-bold transition-colors active:bg-muninn-ink/[0.06]",
                    i > 0 && "before:absolute before:left-[52px] before:right-2 before:top-0 before:h-px before:bg-muninn-sub/15 before:transition-opacity hover:before:opacity-0",
                    on ? "text-muninn-teal" : "text-muninn-ink hover:bg-muninn-ink/[0.045]"
                  )}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px]" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}>
                    <Icon className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  <ChevronRight className={cn("h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5", on ? "text-muninn-teal" : "text-muninn-sub/60")} />
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      {/* No collection list here: with the phone's roomy rows it made the menu scroll; the Collections page and the home filters carry them. */}

      </div>

      {/* Pinned footer — always reachable, never pushed off by a long tag list. */}
      <div className="mt-2 shrink-0 space-y-0.5 pt-2">
        {/* One row of raised round buttons, their names in tooltips: the footer stays short and the menu never has to scroll. */}
        {/* The same raised card as the menu, its buttons on tinted wells. No « Tout recharger »
            here: it rewrites every plume, too risky one click away; it lives in Réglages. */}
        {/* The bell first: the one button of the row that brings news. */}
        <div className="raised mb-2 flex items-center justify-around rounded-[22px] p-1.5 [&>*:nth-child(1)]:[--tint:var(--color-muninn-teal,#0a7d76)] [&>*:nth-child(2)]:[--tint:var(--color-muninn-ciel,#2f9bff)] [&>*:nth-child(3)]:[--tint:var(--color-muninn-fuchsia,#d23a78)] [&>*:nth-child(4)]:[--tint:var(--color-muninn-prune,#6e4bff)] [&>*:nth-child(5)]:[--tint:var(--color-muninn-coral,#d2462a)]">
          <NotificationBell />
          <LensSwitcher compact />
          <NsfwToggle compact />
          <ThemeToggle compact />
          <button
            onClick={() => confirm("Se déconnecter ?") && signOut({ callbackUrl: "/login" })}
            title="Se déconnecter"
            aria-label="Se déconnecter"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[color-mix(in_srgb,var(--tint)_14%,transparent)] text-[var(--tint)] transition-transform active:scale-95 disabled:opacity-40"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>

        {/*
          AGPL-3.0 §13: anyone reaching a modified version over a network must be
          offered its source. If you fork this, point SOURCE_URL at your own repo
          rather than deleting the link.
        */}
        {/* One line for the source and the legal pages, so the footer stays short and the menu above keeps its room. */}
        {/* OpenMoji is CC BY-SA 4.0: its credit must be shown where its emojis are used. */}
        <div className="flex w-full flex-wrap items-center gap-x-1.5 px-2.5 text-2xs text-muninn-ink/30">
          <Code2 className="h-3.5 w-3.5 shrink-0" />
          <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="hover:text-muninn-ink/60 transition-colors">
            Source (AGPL)
          </a>
          ·
          <Link href="/legal/mentions" className="hover:text-muninn-ink/60 transition-colors">
            Légal
          </Link>
          ·
          <a href="https://openmoji.org" target="_blank" rel="noopener noreferrer" title="Icônes : OpenMoji (CC BY-SA 4.0), Lucide, Iconoir" className="hover:text-muninn-ink/60 transition-colors">
            OpenMoji CC BY-SA
          </a>
        </div>
      </div>
    </aside>
  )
}

export function SidebarSkeleton() {
  return (
    <aside className="flex h-full w-60 shrink-0 flex-col bg-muninn-paper px-4 py-4">
      <div className="mb-2 px-1">
        <Logo variant="badge" size={160} className="flex justify-center" />
      </div>
      <div className="space-y-1">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-8 rounded-lg bg-muninn-muted animate-pulse" />
        ))}
      </div>
    </aside>
  )
}

export function BookmarkSkeleton() {
  return (
    <div className="raised break-inside-avoid rounded-[24px] p-3 animate-pulse">
      <div className="h-36 rounded-lg bg-muninn-muted mb-3" />
      <div className="h-4 w-3/4 rounded bg-muninn-muted mb-2" />
      <div className="h-3 w-full rounded bg-muninn-muted mb-1" />
      <div className="h-3 w-2/3 rounded bg-muninn-muted" />
    </div>
  )
}
