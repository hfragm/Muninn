import sharp from "sharp"

/**
 * Visual fingerprinting for colour navigation and "visually similar" lookups.
 *
 * Two things are extracted per image, both cheap and both computed once at
 * fetch time from the buffer we already hold:
 *
 *   - dominant colour, stored as hex plus HSL. Hue is what the spectrum filter
 *     queries, so it lives in its own indexed column.
 *   - a 64-bit dHash (difference hash). Perceptual, not cryptographic: two
 *     visually similar images produce hashes a few bits apart. Compared with
 *     Hamming distance, which needs no model and no external service.
 *
 * dHash rather than a DCT pHash on purpose — for a personal collection the
 * accuracy difference is negligible and this has no extra dependency.
 */

/** Width/height of the greyscale grid used for the hash. 9x8 → 8x8 comparisons → 64 bits. */
const HASH_W = 9
const HASH_H = 8

const HEX_RE = /^[0-9a-f]+$/

/**
 * A flat image (solid colour, blank placeholder) produces a hash with no
 * variation. Every such image then sits at distance 0 from every other, so a
 * plain grey placeholder would be reported as "visually identical" to a solid
 * red one. Those hashes carry no structure and are discarded.
 */
function hasStructure(hex: string): boolean {
  return !/^(0{16}|f{16})$/.test(hex)
}

export interface ImageAnalysis {
  /** Dominant colour as `#rrggbb`. */
  dominantColor: string
  /** Hue in degrees, 0–360. */
  colorHue: number
  /** Saturation, 0–100. */
  colorSat: number
  /** Lightness, 0–100. */
  colorLight: number
  /**
   * Every colour that covers a real part of the image, strongest first (at
   * most three hues, 0–360). Empty for a grey, black or white image. The hue
   * filter matches any of them, so a red bag on a white table or an orange
   * fox under a blue sky is found under its own colour.
   */
  colorHues: number[]
  /** 64-bit dHash as 16 lowercase hex chars, or null for a structureless image. */
  phash: string | null
  /**
   * Size of the picture as displayed (EXIF rotation applied), in pixels. A
   * card reserves its box from it before the bytes arrive. Null when the
   * decoder cannot say.
   */
  imageWidth: number | null
  imageHeight: number | null
}

/** Beyond this a "dimension" is a decoder artefact, not a picture. */
const MAX_DIMENSION = 100_000

function saneDimension(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_DIMENSION ? value : null
}

/**
 * Width and height as displayed. A rotated JPEG reports its stored size;
 * orientations 5–8 are the quarter turns, where what is seen is the
 * transpose. Both or neither: one alone gives no shape.
 */
export function displayedSize(meta: { width?: number; height?: number; orientation?: number; pageHeight?: number; pages?: number }): {
  imageWidth: number | null
  imageHeight: number | null
} {
  // An animated image's metadata height is every frame stacked: one frame is pageHeight.
  const height = meta.pages && meta.pages > 1 && meta.pageHeight ? meta.pageHeight : meta.height
  const swap = typeof meta.orientation === "number" && meta.orientation >= 5
  const w = saneDimension(swap ? height : meta.width)
  const h = saneDimension(swap ? meta.width : height)
  return w !== null && h !== null ? { imageWidth: w, imageHeight: h } : { imageWidth: null, imageHeight: null }
}

/** Only the size, from the header: for images whose colours are already known. */
export async function measureImage(buffer: Buffer): Promise<{ imageWidth: number; imageHeight: number } | null> {
  try {
    const size = displayedSize(await sharp(buffer).metadata())
    return size.imageWidth !== null && size.imageHeight !== null ? { imageWidth: size.imageWidth, imageHeight: size.imageHeight } : null
  } catch {
    return null
  }
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0")
  return `#${h(r)}${h(g)}${h(b)}`
}

/** Standard RGB→HSL. Returns hue in degrees, saturation and lightness as percentages. */
export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const d = max - min

  if (d === 0) return { h: 0, s: 0, l: l * 100 }

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)

  let h: number
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
  else if (max === gn) h = ((bn - rn) / d + 2) / 6
  else h = ((rn - gn) / d + 4) / 6

  return { h: h * 360, s: s * 100, l: l * 100 }
}

/**
 * dHash: resize to 9x8 greyscale, then for each row compare each pixel to its
 * right-hand neighbour. 1 if brighter. Row-major, MSB first.
 */
async function differenceHash(buffer: Buffer): Promise<string> {
  const raw = await sharp(buffer)
    .greyscale()
    .resize(HASH_W, HASH_H, { fit: "fill" })
    .raw()
    .toBuffer()

  let hex = ""
  let nibble = 0
  let bitsInNibble = 0

  for (let y = 0; y < HASH_H; y++) {
    for (let x = 0; x < HASH_W - 1; x++) {
      const left = raw[y * HASH_W + x]
      const right = raw[y * HASH_W + x + 1]
      nibble = (nibble << 1) | (left > right ? 1 : 0)
      bitsInNibble++
      if (bitsInNibble === 4) {
        hex += nibble.toString(16)
        nibble = 0
        bitsInNibble = 0
      }
    }
  }

  return hex
}

/** Side of the thumbnail the palette is read from: plenty for colour shares. */
const PALETTE_SIDE = 64
/**
 * Chroma (max − min channel, 0–1) under which a pixel reads as grey. HSL
 * saturation is useless near black and white: a near-black brown has an HSL
 * saturation of 50 % and would land under "yellow". Chroma does not.
 */
const MIN_CHROMA = 0.12
/** Share of the image a colour must cover to count as one of its colours. */
const MIN_SHARE = 0.06
const HUE_BINS = 36
const MAX_HUES = 3

interface Peak {
  hue: number
  share: number
  r: number
  g: number
  b: number
}

/**
 * The image's colours: a hue histogram of its colourful pixels, peaks taken
 * strongest first, each with its neighbouring bins so a colour split across a
 * bin edge is still one colour.
 */
async function colourPeaks(buffer: Buffer): Promise<Peak[]> {
  const { data, info } = await sharp(buffer)
    .flatten({ background: "#ffffff" })
    .resize(PALETTE_SIDE, PALETTE_SIDE, { fit: "inside" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const total = info.width * info.height
  const bins = Array.from({ length: HUE_BINS }, () => ({ n: 0, r: 0, g: 0, b: 0, x: 0, y: 0 }))
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    if ((max - min) / 255 < MIN_CHROMA) continue
    const { h } = rgbToHsl(r, g, b)
    const bin = bins[Math.floor(h / (360 / HUE_BINS)) % HUE_BINS]
    bin.n++
    bin.r += r
    bin.g += g
    bin.b += b
    // Hue is circular: average it as an angle, or 355° and 5° make 180°.
    bin.x += Math.cos((h * Math.PI) / 180)
    bin.y += Math.sin((h * Math.PI) / 180)
  }

  const peaks: Peak[] = []
  while (peaks.length < MAX_HUES) {
    let top = 0
    for (let i = 1; i < HUE_BINS; i++) if (bins[i].n > bins[top].n) top = i
    const group = [top - 1, top, top + 1].map((i) => bins[(i + HUE_BINS) % HUE_BINS])
    const sum = group.reduce(
      (a, c) => ({ n: a.n + c.n, r: a.r + c.r, g: a.g + c.g, b: a.b + c.b, x: a.x + c.x, y: a.y + c.y }),
      { n: 0, r: 0, g: 0, b: 0, x: 0, y: 0 }
    )
    if (sum.n === 0 || sum.n / total < MIN_SHARE) break
    peaks.push({
      hue: ((Math.atan2(sum.y, sum.x) * 180) / Math.PI + 360) % 360,
      share: sum.n / total,
      r: sum.r / sum.n,
      g: sum.g / sum.n,
      b: sum.b / sum.n,
    })
    for (const c of group) Object.assign(c, { n: 0, r: 0, g: 0, b: 0, x: 0, y: 0 })
  }
  return peaks
}

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * Analyse image bytes. Returns null when the buffer isn't a decodable image —
 * SVGs without intrinsic dimensions and truncated downloads both land here, and
 * neither should fail the surrounding fetch.
 */
export async function analyzeImage(buffer: Buffer): Promise<ImageAnalysis | null> {
  try {
    const [peaks, hash, meta] = await Promise.all([colourPeaks(buffer), differenceHash(buffer), sharp(buffer).metadata()])
    // The main colour is the strongest *colour*, not the biggest area: on a
    // product shot that is the product, not the white backdrop. A truly grey
    // image falls back to its dominant tone (from a 4096-bin histogram, so a
    // colour that occupies area rather than a muddy average).
    const main = peaks[0] ?? (await sharp(buffer).stats()).dominant
    const { h, s, l } = rgbToHsl(main.r, main.g, main.b)

    return {
      dominantColor: rgbToHex(main.r, main.g, main.b),
      colorHue: round1(peaks[0]?.hue ?? h),
      colorSat: round1(s),
      colorLight: round1(l),
      colorHues: peaks.map((p) => round1(p.hue)),
      phash: hasStructure(hash) ? hash : null,
      ...displayedSize(meta),
    }
  } catch {
    return null
  }
}

/**
 * Hamming distance between two hex dHashes, 0–64. Lower is more similar;
 * under ~10 is a strong visual match. Returns null if either hash is unusable.
 */
export function hammingDistance(a: string, b: string): number | null {
  if (!a || !b || a.length !== b.length) return null
  // Validate up front: NaN coerces to 0 under `^`, so a per-nibble NaN check
  // silently scores garbage as a near-perfect match instead of rejecting it.
  if (!HEX_RE.test(a) || !HEX_RE.test(b)) return null

  let distance = 0
  for (let i = 0; i < a.length; i++) {
    const xor = parseInt(a[i], 16) ^ parseInt(b[i], 16)
    // 4 bits per hex char
    distance += ((xor >> 3) & 1) + ((xor >> 2) & 1) + ((xor >> 1) & 1) + (xor & 1)
  }
  return distance
}

/**
 * Validate an analysis object arriving from a request body. The keys line up
 * with the bookmark columns, so the result can be Object.assign'd straight onto
 * an entity — which is exactly why it must not be trusted unchecked.
 */
export function parseAnalysis(
  input: unknown
): (Omit<ImageAnalysis, "colorHues" | "imageWidth" | "imageHeight"> & {
  colorHues: number[] | null
  imageWidth?: number | null
  imageHeight?: number | null
}) | null {
  if (!input || typeof input !== "object") return null
  const a = input as Record<string, unknown>

  const hex = typeof a.dominantColor === "string" ? a.dominantColor : null
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return null

  // A missing hash is legitimate (flat image); a malformed one is not.
  const rawHash = typeof a.phash === "string" ? a.phash.toLowerCase() : null
  if (rawHash !== null && !/^[0-9a-f]{16}$/.test(rawHash)) return null
  const phash = rawHash && hasStructure(rawHash) ? rawHash : null

  const clamp = (v: unknown, max: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0

  return {
    dominantColor: hex.toLowerCase(),
    // Hue is circular: 400° is 40°, not 360°.
    colorHue:
      typeof a.colorHue === "number" && Number.isFinite(a.colorHue)
        ? ((a.colorHue % 360) + 360) % 360
        : 0,
    colorSat: clamp(a.colorSat, 100),
    colorLight: clamp(a.colorLight, 100),
    // Absent from an analysis made before it existed: null, so the bookmark is
    // matched on its main hue until it is analysed again.
    colorHues: Array.isArray(a.colorHues)
      ? a.colorHues
          .filter((v): v is number => typeof v === "number" && Number.isFinite(v))
          .slice(0, MAX_HUES)
          .map((v) => ((v % 360) + 360) % 360)
      : null,
    phash,
    // The size decides how much room a card reserves: only a sane pair is
    // taken. Absent (an older app, a client that never measured), the keys are
    // left out rather than set to null, so they cannot wipe a measured size;
    // the background fill (lib/image-dimensions.ts) measures the image.
    ...(() => {
      const size = displayedSize({ width: a.imageWidth as number, height: a.imageHeight as number })
      return size.imageWidth !== null ? size : {}
    })(),
  }
}

/** Shortest distance between two hues on the colour wheel, 0–180 degrees. */
export function hueDistance(a: number, b: number): number {
  const d = Math.abs(((a % 360) + 360) % 360 - ((b % 360) + 360) % 360)
  return d > 180 ? 360 - d : d
}
