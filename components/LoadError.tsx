"use client"

import { CloudOff, RotateCw } from "lucide-react"

/**
 * What a page shows when its data never arrived.
 *
 * Pages here fetch on mount. A 500, a dropped connection or a database still
 * starting used to leave the spinner turning for ever, a blank page (/stats),
 * or worse an empty one that reads as "you have nothing" — with no way to tell
 * a broken request from an empty library.
 *
 * Deliberately not a toast: a toast disappears, and the page behind it still
 * has nothing to show. The failure is the state of the page, so it belongs in
 * the page.
 */
export function LoadError({
  onRetry,
  message = "Impossible de charger cette page.",
  className = "",
}: {
  onRetry?: () => void
  message?: string
  className?: string
}) {
  return (
    <div role="alert" className={`flex flex-col items-center justify-center px-6 py-14 text-center ${className}`}>
      <div className="raised mb-4 flex h-14 w-14 items-center justify-center rounded-full">
        <CloudOff className="h-6 w-6 text-muninn-coral" />
      </div>
      <p className="text-sm font-semibold text-muninn-ink">{message}</p>
      <p className="mt-1 text-xs text-muninn-sub">Le serveur n&apos;a pas répondu. Vérifie ta connexion, puis réessaie.</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="raised-sm mt-5 flex h-10 items-center gap-2 rounded-full px-5 text-xs font-bold text-muninn-ink transition-transform hover:scale-[1.03] active:scale-95"
        >
          <RotateCw className="h-3.5 w-3.5" />
          Réessayer
        </button>
      )}
    </div>
  )
}
