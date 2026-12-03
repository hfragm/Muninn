"use client"

import { useEffect, useRef, useState } from "react"
import { dropTurn, finishTurn, hasCompany, TURN_CAP, type TurnState } from "@/lib/video-autoplay"

/**
 * A card's video while the card has the turn (lib/video-autoplay): muted,
 * inline, without controls, laid over the poster, which stays visible until
 * the first frame plays. Mounted only for the card whose turn it is, so no
 * other card loads its file; unmounting it stops the download.
 *
 * It takes no pointer events: a click goes through to the card's link.
 */
export function CardVideo({
  src,
  turn,
  state,
  onShown,
}: {
  src: string
  turn: string
  state: Exclude<TurnState, "idle">
  /** True once a frame is on screen, false again when the video goes. */
  onShown: (shown: boolean) => void
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const video = ref.current
    if (!video) return
    if (state === "play") {
      // Set as a property too: autoplay policies read `muted`, and React
      // does not always reflect the attribute.
      video.muted = true
      video.play().catch(() => {})
    } else {
      video.pause()
    }
  }, [state])

  useEffect(() => () => onShown(false), [onShown])

  return (
    <video
      ref={ref}
      src={src}
      muted
      playsInline
      preload="auto"
      disablePictureInPicture
      disableRemotePlayback
      aria-hidden
      tabIndex={-1}
      data-shown={shown}
      onPlaying={() => {
        setShown(true)
        onShown(true)
      }}
      onEnded={(e) => {
        const video = e.currentTarget
        if (finishTurn(turn) === "again") {
          video.currentTime = 0
          video.play().catch(() => {})
        }
      }}
      onTimeUpdate={(e) => {
        if (e.currentTarget.currentTime >= TURN_CAP && hasCompany(turn)) finishTurn(turn)
      }}
      onError={() => dropTurn(turn)}
      className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-0 transition-[opacity,transform] duration-300 group-hover:scale-[1.02] data-[shown=true]:opacity-100"
    />
  )
}
