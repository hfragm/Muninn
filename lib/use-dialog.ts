"use client"

import { useEffect, useRef } from "react"

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * The three things a dialog owes a keyboard: escape closes it, Tab stays
 * inside it, focus comes back afterwards.
 *
 * Every overlay in the app had implemented a different subset of that. The
 * capture modal had escape and nothing else; the palette and the shortcut sheet
 * had a role and a label but no trap; the delete confirmation had none of it.
 * The shared symptom is the same one: Tab walks straight out of the open dialog
 * and into the page behind the scrim, which is still there and still focusable,
 * only invisible. From there the only way back to the dialog's own buttons is to
 * tab through the entire page, blind.
 *
 * Pass the returned ref to the dialog element and give it `role="dialog"`,
 * `aria-modal="true"` and a label; this covers the rest. Focus is left alone if
 * something inside already claimed it, so an `autoFocus` field still wins;
 * otherwise it goes to the element marked `data-autofocus`, or the first one.
 *
 * From dev f56275d.
 */
export function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null)

  // onClose is usually an inline arrow, so it is a different function on every
  // render of the caller. Reading it through a ref keeps it out of the effect's
  // dependencies — otherwise the effect would tear down and set up on every
  // render, and its cleanup would hand focus back to the page underneath while
  // the dialog is still open.
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })

  useEffect(() => {
    if (!open) return
    const dialog = ref.current
    // Whatever had focus when this opened — the button that opened it, usually.
    const opener = document.activeElement as HTMLElement | null

    if (dialog && !dialog.contains(document.activeElement)) {
      const first = dialog.querySelector<HTMLElement>("[data-autofocus]") ?? dialog.querySelector<HTMLElement>(FOCUSABLE)
      if (first) first.focus()
      else {
        // Nothing focusable inside: the shortcut sheet is all text. Focus the
        // dialog itself so Tab starts from in here rather than from the top of
        // the document.
        dialog.tabIndex = -1
        dialog.focus()
      }
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") { e.preventDefault(); closeRef.current(); return }
      if (e.key !== "Tab" || !dialog) return

      // Recomputed on every Tab rather than captured once: tag suggestions,
      // image tiles and collection chips come and go while the dialog is open,
      // so a list taken at open time is stale within seconds.
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter((el) => el.offsetWidth > 0 || el.offsetHeight > 0)
      if (items.length === 0) { e.preventDefault(); return }

      const inside = dialog.contains(document.activeElement)
      const edge = e.shiftKey ? items[0] : items[items.length - 1]
      if (!inside || document.activeElement === edge) {
        e.preventDefault()
        ;(e.shiftKey ? items[items.length - 1] : items[0]).focus()
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      // Back where they came from. focus() on a node that has since been removed
      // is a no-op, so an opener that unmounted meanwhile costs nothing.
      opener?.focus?.()
    }
  }, [open])

  return ref
}
