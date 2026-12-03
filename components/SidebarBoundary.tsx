"use client"

import { Component, type ReactNode } from "react"
import Link from "next/link"
import { NAV_GROUPS } from "./Sidebar"

/**
 * Keeps the navigation on screen when the sidebar's client code throws.
 *
 * React unmounts a subtree whose render fails, so a single bad value in the
 * sidebar — an unexpected shape from /api/settings, a tag without a colour —
 * deleted the entire menu the moment hydration ran. Server-rendered markup
 * appeared, then vanished once the page finished loading.
 *
 * Losing a tag chip is acceptable. Losing every route out of the current page is
 * not, so this falls back to a plain list of links that needs no state at all.
 */

/**
 * The sidebar's own list, flattened: it used to be a copy, and every page
 * added since (Listes, Programmes, Amis) was missing from it (dev dffb344).
 */
const FALLBACK_NAV = NAV_GROUPS.flat().map(({ href, label }) => ({ href, label }))

interface Props {
  children: ReactNode
}

interface State {
  failed: boolean
}

export class SidebarBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    // Surfaced rather than swallowed: this is the class of failure that is
    // invisible in tsc, eslint and next build, and only shows up in a browser.
    console.error("[sidebar] crashed, falling back to plain navigation:", error)
  }

  render() {
    if (!this.state.failed) return this.props.children

    return (
      <aside className="flex h-full w-56 shrink-0 flex-col gap-0.5 overflow-y-auto bg-muninn-paper px-3 py-4">
        {FALLBACK_NAV.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="rounded-2xl px-2.5 py-2 text-sm font-medium text-muninn-ink/70 hover:raised-sm hover:text-muninn-ink"
          >
            {label}
          </Link>
        ))}
        <p className="mt-auto px-2.5 text-2xs text-muninn-ink/30">
          Barre latérale en mode dégradé (voir la console).
        </p>
      </aside>
    )
  }
}
