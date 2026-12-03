"use client"

import { Pencil } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { ItemIcon } from "./ItemIcon"
import { shortDate } from "@/lib/dates"

export interface FolderCollection {
  id: string
  name: string
  icon?: string | null
  nsfw?: boolean
  bookmarkCount?: number
  coverImage?: string | null
  previewImages?: string[]
  previewNsfw?: boolean[]
  coverNsfw?: boolean
  lastAddedAt?: string | null
}

/** The folder's front pocket, from the redesign (158 x 108 units), same path as the phone. */
const POCKET = "M17 0L52 0C66 0 70 14 90 14L141 14Q158 14 158 31L155 91Q154 108 138 108L20 108Q4 108 3 91L0 17Q0 0 17 0Z"
/** Resting place of the three images on the paper sheet. */
const FAN = [
  { left: 6, top: 11, rotate: -3 },
  { left: 44, top: 5, rotate: 1 },
  { left: 79, top: 12, rotate: 4 },
]
/** Where each image goes when the folder opens: up and fanned out. */
const OPEN = [
  { x: -10, y: -14, rotate: -6 },
  { x: 0, y: -22, rotate: 0 },
  { x: 10, y: -14, rotate: 6 },
]
/** The board's curve: a quick move that overshoots a little, as the phone's spring does. */
const EASE = "cubic-bezier(.34,1.56,.64,1)"
/** A press held this long edits instead of opening, like the phone's long press. */
const LONG_PRESS_MS = 480

/** « 19 août » (with the year when not this one), the date in the folder's mono line. */
function folderDate(iso?: string | null) {
  return iso ? shortDate(iso) : null
}

/**
 * A collection as a clear-glass folder, as in the phone app
 * (mobile/src/components/GlassFolder.tsx): a paper sheet at the back, the
 * three newest images fanned on it, and a glass pocket in front carrying the
 * name and a mono line (« 128 · 19 août »). The glass has no blur, so images
 * stay sharp behind it; only a sensitive image in « Voilé » is blurred.
 *
 * Every distance is in the board's units (the folder is 158 wide), turned
 * into pixels through container query units so the folder scales with its
 * grid cell. Hover or press opens it: the images rise and fan out, the pocket
 * tips back on its bottom edge.
 */
export function GlassFolder({
  collection,
  dot,
  active,
  controls,
  veiled,
  veilMode,
  onOpen,
  onEdit,
}: {
  collection: FolderCollection
  /** Colour of the little dot drawn when the collection has no icon. */
  dot: string
  /** The folder whose plumes are listed below. */
  active?: boolean
  /** The id of what opening the folder shows (aria-controls). */
  controls?: string
  /** An NSFW collection in « Voilé »: name masked, every preview blurred. */
  veiled?: boolean
  /** « Voilé » is on: a sensitive preview is blurred even in an ordinary folder. */
  veilMode?: boolean
  onOpen: () => void
  onEdit: () => void
}) {
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "")
  const [hover, setHover] = useState(false)
  const [pressed, setPressed] = useState(false)
  const [focus, setFocus] = useState(false)
  const open = hover || pressed || focus
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Set when a long press already opened the editor, so the click that follows does not also open the folder.
  const longFired = useRef(false)
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const images = (collection.previewImages?.length ? collection.previewImages : collection.coverImage ? [collection.coverImage] : []).slice(0, 3)
  // An empty folder has only pale glass behind its name: ink reads there, white vanished.
  const ink = images.length === 0
  const blurAt = (i: number) =>
    !!veiled || (!!veilMode && (collection.previewImages?.length ? !!collection.previewNsfw?.[i] : !!collection.coverNsfw))
  const count = collection.bookmarkCount ?? 0
  const meta = [collection.nsfw ? "NSFW" : null, String(count), folderDate(collection.lastAddedAt)].filter(Boolean).join(" · ")
  const label = veiled ? "la collection voilée" : collection.name

  const cancelLong = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }

  return (
    // The container query makes 1 unit = 1/158 of the folder's width, at any grid size.
    // Hover is tracked here, not on the button, so moving onto the pencil keeps the folder open.
    <div className="@container relative w-full" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div
        className="relative w-full"
        style={{
          ["--u" as string]: "calc(100cqw / 158)",
          aspectRatio: "158 / 160",
          transform: `scale(${open ? 1.03 : 1})`,
          transition: `transform 360ms ${EASE}`,
        }}
      >
        {/* The paper sheet at the back. */}
        <div
          aria-hidden="true"
          className="absolute bg-linear-to-b from-white to-[#E4E7F1] shadow-[0_6px_18px_rgba(30,27,58,0.14)] dark:from-[#2A2D4A] dark:to-[#1C1F38]"
          style={{ top: "calc(8 * var(--u))", left: "calc(7 * var(--u))", width: "calc(144 * var(--u))", height: "calc(128 * var(--u))", borderRadius: "calc(15 * var(--u))" }}
        />

        {images.map((src, i) => {
          const o = open ? 1 - i * 0.04 : 0
          return (
            <div
              key={src + i}
              aria-hidden="true"
              className="absolute overflow-hidden bg-muninn-muted shadow-[0_2px_10px_rgba(30,27,58,0.25)]"
              style={{
                left: `calc(${FAN[i].left} * var(--u))`,
                top: `calc(${FAN[i].top} * var(--u))`,
                width: "calc(72 * var(--u))",
                height: "calc(118 * var(--u))",
                borderRadius: "calc(7 * var(--u))",
                transform: `translate(calc(${OPEN[i].x * o} * var(--u)), calc(${OPEN[i].y * o} * var(--u))) rotate(${FAN[i].rotate + OPEN[i].rotate * o}deg)`,
                // The second and third follow 40 and 80 ms behind, as on the board.
                transition: `transform 420ms ${EASE} ${i * 40}ms`,
              }}
            >
              {/*
                A veiled image is drawn blurred from its first frame: no
                transition on the filter, so it can never show sharp, even
                for an instant. The scale hides the blur's soft edge.
              */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt=""
                loading="lazy"
                draggable={false}
                // A dead link leaves the bare paper card rather than the browser's broken-image glyph.
                onError={(e) => {
                  e.currentTarget.style.visibility = "hidden"
                }}
                className="h-full w-full object-cover"
                style={blurAt(i) ? { filter: "blur(24px)", transform: "scale(1.1)" } : undefined}
              />
            </div>
          )
        })}

        {/* The glass pocket in front, tipping back on its bottom edge when open. */}
        <div
          // Above the folder's click target, but transparent to the pointer except for the pencil.
          className="pointer-events-none absolute z-10"
          style={{
            left: 0,
            top: "calc(36 * var(--u))",
            width: "calc(158 * var(--u))",
            height: "calc(108 * var(--u))",
            transformOrigin: "bottom",
            transform: `perspective(700px) rotateX(${open ? -28 : 0}deg)`,
            transition: `transform 420ms ${EASE}`,
          }}
        >
          <svg viewBox="0 0 158 108" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id={`glass${gid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FFFFFF" stopOpacity={0.34} />
                <stop offset="0.45" stopColor="#B9BEDA" stopOpacity={0.3} />
                <stop offset="1" stopColor="#141628" stopOpacity={0.62} />
              </linearGradient>
              <linearGradient id={`sheen${gid}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FFFFFF" stopOpacity={0.35} />
                <stop offset="0.3" stopColor="#FFFFFF" stopOpacity={0} />
                <stop offset="1" stopColor="#FFFFFF" stopOpacity={0.12} />
              </linearGradient>
            </defs>
            <path d={POCKET} fill={`url(#glass${gid})`} />
            <path
              d={POCKET}
              fill={`url(#sheen${gid})`}
              stroke={active ? "var(--color-muninn-teal)" : "#FFFFFF"}
              strokeOpacity={active ? 1 : 0.75}
              strokeWidth={active ? 2.4 : 1.2}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="absolute" style={{ left: "calc(15 * var(--u))", right: "calc(12 * var(--u))", bottom: "calc(9 * var(--u))" }}>
            <div className="flex items-center gap-[7px]">
              {collection.icon && !veiled ? (
                <ItemIcon icon={collection.icon} className={`text-[15px] leading-none ${ink ? "text-muninn-ink" : "text-white"}`} />
              ) : (
                <span className="h-[7px] w-[7px] shrink-0 rounded-full border-[1.5px] border-white/80" style={{ backgroundColor: dot }} />
              )}
              <span className={`min-w-0 flex-1 truncate text-sm font-bold ${ink ? "text-muninn-ink" : "text-white [text-shadow:0_1px_3px_rgba(20,22,40,0.45)]"}`}>
                {veiled ? "Collection voilée" : collection.name}
              </span>
            </div>
            <p className={`mt-[3px] font-mono text-[10px] ${ink ? "text-muninn-ink/60" : "text-white/90"}`}>{meta}</p>
          </div>
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Modifier ${label}`}
            title="Modifier"
            className="glass pointer-events-auto absolute flex h-[26px] w-[26px] items-center justify-center rounded-full text-white transition-transform active:scale-90"
            style={{ right: "calc(6 * var(--u))", top: "calc(8 * var(--u))" }}
          >
            <Pencil className="h-3 w-3 drop-shadow-[0_1px_2px_rgba(20,22,40,0.55)]" strokeWidth={2.4} />
          </button>
        </div>

        {/*
          The whole folder is one button under the pocket; the pencil on the
          pocket is its own button above it (a button cannot hold another).
          Right-click or a long press edits too.
        */}
        <button
          type="button"
          // A disclosure: it opens the folder's plumes below the grid rather than
          // navigating, so it says whether it is open and what it opens.
          aria-label={veiled ? "Collection voilée" : collection.name}
          aria-expanded={!!active}
          aria-controls={active ? controls : undefined}
          className="absolute inset-0 cursor-pointer rounded-[16px] outline-none [-webkit-touch-callout:none]"
          onMouseLeave={() => {
            setPressed(false)
            cancelLong()
          }}
          onFocus={(e) => setFocus(e.currentTarget.matches(":focus-visible"))}
          onBlur={() => setFocus(false)}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            setPressed(true)
            longFired.current = false
            cancelLong()
            timer.current = setTimeout(() => {
              longFired.current = true
              setPressed(false)
              onEdit()
            }, LONG_PRESS_MS)
          }}
          onPointerUp={() => {
            setPressed(false)
            cancelLong()
          }}
          onPointerCancel={() => {
            setPressed(false)
            cancelLong()
          }}
          onContextMenu={(e) => {
            e.preventDefault()
            cancelLong()
            onEdit()
          }}
          onClick={() => {
            if (longFired.current) {
              longFired.current = false
              return
            }
            onOpen()
          }}
        />
      </div>
    </div>
  )
}
