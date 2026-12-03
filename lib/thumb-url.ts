/**
 * Addresses of grid thumbnails (app/api/thumb, made by lib/thumbs.ts).
 * Shared by the browser and the server: no server import here.
 */

/**
 * The widths a thumbnail is made at. Few on purpose: each is a file on disk
 * per image. They cover a card from a phone column (390 px at 3×) down to a
 * four-column desktop grid; the browser picks one from `sizes`.
 */
export const THUMB_WIDTHS = [320, 480, 640, 960, 1280] as const

/**
 * Whether a thumbnail may be asked for `src`: our own uploads, or an absolute
 * address that may be our bucket (the server knows, the browser does not — an
 * image still on its original site is refused there, and the card falls back
 * to it). Data and blob URLs, SVGs and the veil's stand-in are left alone.
 */
export function canThumb(src: string | null | undefined): src is string {
  if (!src) return false
  const bare = src.split("?")[0]
  if (!/\.(jpe?g|png|webp|gif|avif)$/i.test(bare)) return false
  return src.startsWith("/uploads/") || src.startsWith("https://") || src.startsWith("http://")
}

export function thumbUrl(src: string, width: number): string {
  return `/api/thumb?w=${width}&src=${encodeURIComponent(src)}`
}

/** A `srcset` over every width, for the browser to pick by column width and pixel density. */
export function thumbSrcSet(src: string): string {
  return THUMB_WIDTHS.map((w) => `${thumbUrl(src, w)} ${w}w`).join(", ")
}
