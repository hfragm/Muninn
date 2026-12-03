import { ArchivoBlack_400Regular } from "@expo-google-fonts/archivo-black"
import {
  BlendMode,
  Canvas,
  ClipOp,
  FillType,
  ColorChannel,
  Image as SkiaImage,
  Skia,
  TileMode,
  useTypeface,
  type SkFont,
  type SkImage,
  type SkPath,
  type SkTypeface,
} from "@shopify/react-native-skia"
import { useMemo, useState } from "react"
import { PixelRatio, View, type TextStyle } from "react-native"
import { usePrefs } from "@/lib/prefs"
import { fonts } from "@/lib/theme"
import { Text } from "./Text"

/**
 * Strata of the redesign's titles, from the deepest sheet to the top one:
 * engraved, so the edge of each letter is the lightest.
 */
const LIGHT = {
  base: "#BDC1D4",
  layers: ["#BBC0D4", "#C2C6D9", "#C9CDDE", "#D0D3E3", "#D7DAE7", "#DEE0EC", "#E5E7F1"],
  shadow: "rgba(42,47,98,0.42)",
  light: "rgba(255,255,255,0.85)",
  inner: "rgba(38,43,92,0.6)",
  lip: "rgba(255,255,255,0.6)",
}
// Lighter toward the top sheet than before: the old strata stayed close to
// the dark page and the word faded into it (audit c18).
const DARK = {
  base: "#14162B",
  layers: ["#1C1F3A", "#262A49", "#323759", "#3F456A", "#4D547C", "#5C648F", "#6C75A3"],
  shadow: "rgba(0,0,0,0.75)",
  light: "rgba(255,255,255,0.18)",
  inner: "rgba(0,0,0,0.55)",
  lip: "rgba(255,255,255,0.24)",
}
type Tone = typeof LIGHT

/**
 * The reference is the « Clear » design board's title (« LISTES »): Archivo
 * Black at 80 px, letter spacing 2, baseline at 80 in a 92 px band, and SVG
 * filters whose values are in those pixels. Everything below is that recipe,
 * scaled by size / 80.
 */
const REF = 80
const BAND = 92
const BASELINE = 80
const SPACING = 2

/** Glyph outlines of the word with the reference letter spacing, baseline at `y`. */
function wordPath(word: string, font: SkFont, x0: number, y: number, spacing: number): SkPath {
  const path = Skia.PathBuilder.Make()
  let x = x0
  for (const ch of word) {
    const glyph = Skia.Path.MakeFromText(ch, x, y, font)
    if (glyph) path.addPath(glyph)
    const [w] = font.getGlyphWidths(font.getGlyphIDs(ch))
    x += (w ?? 0) + spacing
  }
  return path.detach()
}

/**
 * The cut of sheet i (1 = top sheet at the edge, 7 = deepest), the board's
 * filter « le{i} » line for line: erode by 1.9·i, make the outline wander with
 * fractal noise (frequency 0.05, 3 octaves, seed 10 + 7·(i − 1)), displace by
 * 1.49 + 1.047·i, blur 1.72, then alpha × 9 − 4 to get a crisp rounded edge.
 * `s` converts reference pixels to the pixels of the bitmap being drawn.
 */
function cutPaint(i: number, s: number) {
  const noise = Skia.Shader.MakeFractalNoise(0.05 / s, 0.05 / s, 3, 10 + 7 * (i - 1), 0, 0)
  const eroded = Skia.ImageFilter.MakeErode(1.9 * i * s, 1.9 * i * s, null)
  const wander = Skia.ImageFilter.MakeDisplacementMap(ColorChannel.R, ColorChannel.G, (1.49 + 1.047 * i) * s, Skia.ImageFilter.MakeShader(noise), eroded)
  const soft = Skia.ImageFilter.MakeBlur(1.72 * s, 1.72 * s, TileMode.Decal, wander)
  const threshold = Skia.ColorFilter.MakeMatrix([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 9, -4])
  const paint = Skia.Paint()
  paint.setImageFilter(Skia.ImageFilter.MakeColorFilter(threshold, soft))
  paint.setBlendMode(BlendMode.DstOut)
  return paint
}

/** The board's « lsh » filter: a soft shadow down-right, a light edge up-left, then the sheet itself. */
function sheetPaint(s: number, tone: Tone) {
  const paint = Skia.Paint()
  paint.setImageFilter(
    Skia.ImageFilter.MakeMerge([
      Skia.ImageFilter.MakeDropShadowOnly(1.5 * s, 2 * s, 1 * s, 1 * s, Skia.Color(tone.shadow), null),
      Skia.ImageFilter.MakeDropShadowOnly(-0.5 * s, -0.6 * s, 0, 0, Skia.Color(tone.light), null),
      null,
    ])
  )
  return paint
}

/**
 * Draw the title once, off screen, at the real pixel size of the device, and
 * keep the bitmap. Working in device pixels with no transform is what makes
 * the filters behave exactly as the browser draws the board's SVG: every
 * erosion, blur and noise frequency is in the same pixels as the glyphs.
 */
const cache = new Map<string, { image: SkImage; width: number; height: number; pad: number }>()

function renderTitle(word: string, typeface: SkTypeface, sizeDp: number, dark: boolean) {
  const ratio = PixelRatio.get()
  const key = `${word}|${sizeDp}|${ratio}|${dark ? 1 : 0}`
  const hit = cache.get(key)
  if (hit) return hit

  const px = sizeDp * ratio
  const s = px / REF
  const tone = dark ? DARK : LIGHT
  const font = Skia.Font(typeface, px)
  // Room around the word for the light lip, which falls just outside the cut.
  const pad = Math.ceil(2 * s)
  const path = wordPath(word, font, pad, pad + BASELINE * s, SPACING * s)
  const bounds = path.computeTightBounds()
  const width = Math.ceil(bounds.x + bounds.width + 2 * pad)
  const height = Math.ceil(BAND * s + 2 * pad)

  const surface = Skia.Surface.MakeOffscreen(width, height) ?? Skia.Surface.Make(width, height)
  if (!surface) return null
  const canvas = surface.getCanvas()
  const fill = (color: string) => {
    const p = Skia.Paint()
    p.setColor(Skia.Color(color))
    return p
  }
  const ink = fill("#000000")
  const withBlend = (p: ReturnType<typeof fill>, mode: BlendMode) => {
    p.setBlendMode(mode)
    return p
  }

  const all = Skia.XYWHRect(0, 0, width, height)
  canvas.save()
  canvas.clipPath(path, ClipOp.Intersect, true)
  canvas.drawRect(all, fill(tone.base))
  // Deepest sheet first (7, the darkest and widest), up to the top sheet (1) at the edge.
  for (let i = 7; i >= 1; i--) {
    canvas.saveLayer(sheetPaint(s, tone))
    canvas.drawRect(all, fill(tone.layers[7 - i]))
    canvas.saveLayer(cutPaint(i, s))
    canvas.drawPath(path, ink)
    canvas.restore()
    canvas.restore()
  }

  // « linner »: the page outside the letters, shifted down-right and blurred,
  // seen through them: the shadow where the knife went in, at the top left.
  const outside = Skia.PathBuilder.MakeFromPath(path).setFillType(FillType.InverseWinding).detach()
  const inner = fill(tone.inner)
  inner.setImageFilter(Skia.ImageFilter.MakeBlur(1.4 * s, 1.4 * s, TileMode.Decal, null))
  canvas.save()
  canvas.translate(2 * s, 2.6 * s)
  canvas.drawPath(outside, inner)
  canvas.restore()
  canvas.restore()

  // « llip »: the ring just outside the letters (dilated by 0.6), shifted
  // down-right, in white: the light catching the far edge of the cut.
  const grow = Skia.Paint()
  grow.setImageFilter(Skia.ImageFilter.MakeDilate(0.6 * s, 0.6 * s, null))
  const hole = Skia.Paint()
  hole.setBlendMode(BlendMode.DstOut)
  const lip = fill(tone.lip)
  canvas.save()
  canvas.translate(0.6 * s, 0.8 * s)
  canvas.saveLayer()
  canvas.drawPath(path, grow)
  canvas.save()
  canvas.translate(-0.6 * s, -0.8 * s)
  canvas.drawPath(path, hole)
  canvas.restore()
  canvas.drawRect(Skia.XYWHRect(-width, -height, width * 3, height * 3), withBlend(lip, BlendMode.SrcIn))
  canvas.restore()
  canvas.restore()
  surface.flush()

  // A CPU copy: a GPU texture can't be shared with the canvases that show it.
  const snapshot = surface.makeImageSnapshot()
  const image = snapshot.makeNonTextureImage() ?? snapshot
  const out = { image, width: width / ratio, height: height / ratio, pad: pad / ratio }
  if (cache.size > 60) cache.clear()
  cache.set(key, out)
  return out
}

/**
 * A title cut into paper, exactly as on the showcase site (« MUNINN »,
 * « LISTES »): seven sheets, each the ring between the outline and an erosion
 * of it whose edge wanders with fractal noise, darkest in the depth and
 * lightest at the edge, each with a short shadow and a light lip.
 *
 * Titles are set in capitals, centred, and as large as the width allows (up
 * to `size`), down to `minSize`. An invisible Text of the same size keeps the
 * layout, the tap and the screen-reader label.
 */
export function PaperTitle({
  children,
  size: maxSize = 30,
  minSize = 24,
  style,
  onPress,
}: {
  children: string
  size?: number
  minSize?: number
  style?: TextStyle
  onPress?: () => void
}) {
  const { isDark } = usePrefs()
  const typeface = useTypeface(ArchivoBlack_400Regular)
  const [avail, setAvail] = useState(0)
  const word = children.toLocaleUpperCase("fr-FR")
  const spacing = (sz: number) => (sz * SPACING) / REF

  // The word's width at the largest size, measured by the same engine that
  // draws it. A Text measure followed Android's font size setting while the
  // drawing did not, and a long title overflowed the screen on a phone set
  // to larger text.
  const natural = useMemo(() => {
    if (!typeface) return 0
    const b = wordPath(word, Skia.Font(typeface, maxSize), 0, maxSize, spacing(maxSize)).computeTightBounds()
    return Math.ceil(b.x + b.width)
  }, [typeface, word, maxSize])
  const fit = avail && natural ? Math.max(minSize, Math.min(maxSize, (maxSize * avail) / natural)) : 0
  // Whole dp sizes keep the cache small while the layout settles.
  const size = Math.floor(fit || maxSize)

  const title = useMemo(() => (typeface && fit ? renderTitle(word, typeface, size, isDark) : null), [typeface, fit, word, size, isDark])
  const height = (size * BAND) / REF

  return (
    <View style={[{ alignSelf: "stretch", alignItems: "center" }, style]} onLayout={(e) => setAvail(Math.floor(e.nativeEvent.layout.width) - 6)}>
      {/* Laid out, tappable and read aloud, never drawn: the paper bitmap sits on top. */}
      <Text
        numberOfLines={1}
        onPress={onPress}
        suppressHighlighting
        allowFontScaling={false}
        accessibilityRole="header"
        accessibilityLabel={children}
        style={{ fontFamily: fonts.display, fontSize: size, letterSpacing: spacing(size), lineHeight: height, height, opacity: 0, alignSelf: "stretch", textAlign: "center" }}
      >
        {word}
      </Text>
      {title ? (
        // Centred on the space the title is given.
        <Canvas style={{ position: "absolute", left: (avail + 6 - title.width) / 2, top: -title.pad, width: title.width, height: title.height }} pointerEvents="none">
          <SkiaImage image={title.image} x={0} y={0} width={title.width} height={title.height} fit="fill" />
        </Canvas>
      ) : null}
    </View>
  )
}
