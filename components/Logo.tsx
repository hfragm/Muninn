import Image from "next/image"
import { PaperTitle } from "./PaperTitle"

/**
 * The Muninn lockup of the « Clear » redesign, as in the phone app: the
 * raven cut from paper, over MUNINN engraved into the page (PaperTitle).
 * The raven comes in two prints: the light one, and a dark one recoloured
 * to the dark titles' strata (public/raven-paper-dark.png), switched with the theme.
 *
 * `variant="badge"` drops the wordmark and shows only the raven, which is
 * what survives at small sizes.
 */

interface LogoProps {
  variant?: "lockup" | "badge"
  /** Rendered width in px. */
  size?: number
  className?: string
  priority?: boolean
}

/** The paper raven, in the strata of the current theme (as the titles). */
export function PaperRaven({ size, alt = "", priority = false }: { size: number; alt?: string; priority?: boolean }) {
  return (
    <>
      <Image src="/raven-paper.png" alt={alt} width={size} height={size} priority={priority} className="dark:hidden" />
      <Image src="/raven-paper-dark.png" alt={alt} width={size} height={size} priority={priority} className="hidden dark:block" />
    </>
  )
}

export function Logo({ variant = "lockup", size = 128, className = "", priority = false }: LogoProps) {
  const raven = <PaperRaven size={Math.round(size * 0.62)} alt={variant === "badge" ? "Muninn" : ""} priority={priority} />
  if (variant === "badge") return <span className={className}>{raven}</span>
  return (
    <span className={`flex flex-col items-center ${className}`}>
      {raven}
      <PaperTitle as="h2" size={Math.round(size * 0.24)} className="mt-1">
        Muninn
      </PaperTitle>
    </span>
  )
}
