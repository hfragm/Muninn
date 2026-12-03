/**
 * The shape of a grid card's photo, known before the picture arrives.
 * Shared by BookmarkCard (which reserves the box) and MasonryGrid (which
 * places cards by their expected height), so the two agree.
 */

/** A card's photo is never taller than this (Tailwind max-h-80). Taller pictures are cropped. */
export const PHOTO_MAX_HEIGHT = 320

/**
 * Not measured yet, or unreadable (0×0): the commonest shape of a page's
 * preview image. The box is still reserved, and the picture cropped to it.
 */
const FALLBACK_RATIO = 4 / 3

/** Width over height of the photo box. */
export function photoRatio(width?: number | null, height?: number | null): number {
  if (!width || !height || width <= 0 || height <= 0) return FALLBACK_RATIO
  return width / height
}

