"use client"

import { useId, useLayoutEffect, useRef, useState } from "react"

/** Strata from the centre of the letters (deepest) to their edge, as on the boards. */
export const LIGHT = { base: "#BDC1D4", layers: ["#BBC0D4", "#C2C6D9", "#C9CDDE", "#D0D3E3", "#D7DAE7", "#DEE0EC", "#E5E7F1"] }
// Same strata as the app (mobile PaperTitle), lighter toward the top sheet so the word stands out on the dark page.
/** The page colour of each theme: the top sheet the word is cut from. */
const PAGE = { light: "#FFFFFF", dark: "#0F1020" }
export const DARK = { base: "#14162B", layers: ["#1C1F3A", "#262A49", "#323759", "#3F456A", "#4D547C", "#5C648F", "#6C75A3"] }

/** Size of a section title inside a card or a page (the page title stays at 44). */
export const SECTION_TITLE = 28

/** The boards draw their titles at 80 px; every distance scales from there. */
const BOARD = 80

/**
 * A page title cut into paper, with the redesign boards' own SVG filters
 * (the phone app draws the same with Skia, mobile/src/components/PaperTitle).
 *
 * The letters are engraved: six sheets, each the ring between the glyph and
 * an erosion of it whose edge wanders with fractal noise, drawn deepest and
 * darkest first, each casting a short shadow. The top sheet is the page
 * itself, in the page colour, with the first wandering erosion cut out: the
 * word has no coloured band and no straight-edged outline around it, only
 * the soft edge of the page casting its shadow into the hole. In capitals, as on the boards. Dark mode is read from
 * the page (html[data-theme]).
 *
 * The word is measured once rendered so the SVG fits it; a visually hidden
 * <h1> carries the text for screen readers and search.
 */
export function PaperTitle({ children, size = 44, as: Tag = "h1", className = "" }: { children: string; size?: number; as?: "h1" | "h2"; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  const textRef = useRef<SVGTextElement>(null)
  const [width, setWidth] = useState(0)
  const [dark, setDark] = useState(false)
  const word = children.toLocaleUpperCase("fr-FR")
  const k = size / BOARD
  const spacing = size * 0.025
  const baseline = size * 0.97
  const height = Math.ceil(size * 1.18)
  const tone = dark ? DARK : LIGHT

  useLayoutEffect(() => {
    const read = () => setDark(document.documentElement.getAttribute("data-theme") === "dark")
    read()
    const obs = new MutationObserver(read)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
    return () => obs.disconnect()
  }, [])

  useLayoutEffect(() => {
    const measure = () => setWidth(Math.ceil((textRef.current?.getComputedTextLength() ?? 0) + spacing + 6))
    measure()
    // The face may still be loading on first paint.
    void document.fonts?.ready.then(measure)
  }, [word, size, spacing])

  const text = (props: React.SVGProps<SVGTextElement>) => (
    <text x={2} y={baseline} style={{ fontFamily: "var(--font-display)", fontSize: size, letterSpacing: spacing }} {...props}>
      {word}
    </text>
  )
  const w = width || Math.ceil(size * 0.8 * word.length)

  return (
    <Tag className={`relative min-w-0 max-w-full leading-none ${className}`}>
      <span className="sr-only">{children}</span>
      <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} aria-hidden="true" // Shrinks with its box on a narrow screen instead of running off it.
        style={{ display: "block", overflow: "visible", maxWidth: "100%", height: "auto" }}>
        <defs>
          <clipPath id={`c${id}`}>{text({})}</clipPath>
          <filter id={`sh${id}`} x="-5%" y="-20%" width="110%" height="140%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation={1 * k} result="b" />
            <feOffset in="b" dx={1.5 * k} dy={2 * k} result="o1" />
            <feFlood floodColor={dark ? "#000000" : "#2A2F62"} floodOpacity={dark ? 0.7 : 0.42} />
            <feComposite in2="o1" operator="in" result="d" />
            <feOffset in="SourceAlpha" dx={-0.5 * k} dy={-0.6 * k} result="o2" />
            <feFlood floodColor="#FFFFFF" floodOpacity={dark ? 0.1 : 0.85} />
            <feComposite in2="o2" operator="in" result="l" />
            <feMerge>
              <feMergeNode in="d" />
              <feMergeNode in="l" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {/* The page sheet: its shadow only, no light edge (that would tint the whole sheet). */}
          <filter id={`ps${id}`} x="-5%" y="-20%" width="110%" height="140%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation={1 * k} result="b" />
            <feOffset in="b" dx={1.5 * k} dy={2 * k} result="o1" />
            <feFlood floodColor={dark ? "#000000" : "#2A2F62"} floodOpacity={dark ? 0.7 : 0.42} />
            <feComposite in2="o1" operator="in" result="d" />
            <feMerge>
              <feMergeNode in="d" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {/* The page sheet covers the glyph's own edge (the word fattened by 2 k); what is
              kept of it stops at 1 k, inside the sheet: its edge and outward shadow never show. */}
          <mask id={`o${id}`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={height}>
            {text({ fill: "#fff", stroke: "#fff", strokeWidth: 2 * k, strokeLinejoin: "round" })}
          </mask>
          <mask id={`p${id}`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={height}>
            {text({ fill: "#fff", stroke: "#fff", strokeWidth: 4 * k, strokeLinejoin: "round" })}
            {text({ fill: "#000", filter: `url(#e${id}1)` })}
          </mask>
          {tone.layers.map((_, j) => {
            const i = j + 1
            return (
              <filter key={i} id={`e${id}${i}`} x="-5%" y="-30%" width="110%" height="160%" colorInterpolationFilters="sRGB">
                <feMorphology in="SourceGraphic" operator="erode" radius={1.9 * i * k} result="m" />
                <feTurbulence type="fractalNoise" baseFrequency={0.05 / k} numOctaves={3} seed={10 + 7 * (i - 1)} result="n" />
                <feDisplacementMap in="m" in2="n" scale={(1.49 + 1.047 * i) * k} xChannelSelector="R" yChannelSelector="G" result="d" />
                <feGaussianBlur in="d" stdDeviation={1.72 * k} result="b" />
                <feComponentTransfer in="b">
                  <feFuncA type="linear" slope={9} intercept={-4} />
                </feComponentTransfer>
              </filter>
            )
          })}
          {tone.layers.map((_, j) => {
            const i = j + 1
            return (
              <mask key={i} id={`m${id}${i}`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={height}>
                <rect x={0} y={0} width={w} height={height} fill="#000" />
                {text({ fill: "#fff" })}
                {text({ fill: "#000", filter: `url(#e${id}${i})` })}
              </mask>
            )
          })}
        </defs>
        <g clipPath={`url(#c${id})`}>
          <rect x={0} y={0} width={w} height={height} fill={tone.base} />
          {/* Deepest sheet first (stratum 7) up to stratum 2; stratum 1 is the page, below. */}
          {tone.layers.map((color, j) => {
            const i = tone.layers.length - j
            if (i === 1) return null
            return (
              <g key={i} filter={`url(#sh${id})`}>
                <rect x={0} y={0} width={w} height={height} fill={color} mask={`url(#m${id}${i})`} />
              </g>
            )
          })}
        </g>
        <g mask={`url(#o${id})`}>
          <g filter={`url(#ps${id})`}>
            <rect x={0} y={0} width={w} height={height} fill={dark ? PAGE.dark : PAGE.light} mask={`url(#p${id})`} />
          </g>
        </g>
        {/* Rendered but invisible: only rendered text can be measured. */}
        {text({ ref: textRef, fill: "transparent" })}
      </svg>
    </Tag>
  )
}
