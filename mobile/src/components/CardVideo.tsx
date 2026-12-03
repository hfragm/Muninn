import { useEventListener } from "expo"
import { useVideoPlayer, VideoView } from "expo-video"
import { useEffect, useState } from "react"
import { View } from "react-native"
import { resolveUrl } from "@/lib/session"
import { dropTurn, finishTurn, hasCompany, TURN_CAP, type TurnState } from "@/lib/videoTurn"

/**
 * A card's video while the card has the turn (lib/videoTurn): muted, without
 * controls, laid over the poster, which stays until the first frame plays.
 * Mounted only for the card whose turn it is: its player is created here and
 * released when the turn moves on or the card leaves the screen.
 *
 * It takes no touches: a tap goes through to the card.
 */
export function CardVideo({
  id,
  src,
  state,
  onShown,
}: {
  id: string
  src: string
  state: Exclude<TurnState, "idle">
  /** True once a frame is on screen, false again when the video goes. */
  onShown: (shown: boolean) => void
}) {
  const [shown, setShown] = useState(false)
  const player = useVideoPlayer(resolveUrl(src) ?? src, (p) => {
    p.muted = true
    p.loop = false
    // A silent preview must never pause the music someone is listening to.
    p.audioMixingMode = "mixWithOthers"
    p.timeUpdateEventInterval = 0.5
  })

  useEffect(() => {
    if (state === "play") player.play()
    else player.pause()
  }, [state, player])

  useEffect(() => () => onShown(false), [onShown])

  useEventListener(player, "playingChange", ({ isPlaying }) => {
    if (isPlaying && !shown) {
      setShown(true)
      onShown(true)
    }
  })
  useEventListener(player, "playToEnd", () => {
    if (finishTurn(id) === "again") player.replay()
  })
  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    if (currentTime >= TURN_CAP && hasCompany(id)) finishTurn(id)
  })
  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error") dropTurn(id)
  })

  // The touches are refused by a wrapper: VideoView does not pass
  // pointerEvents on to its element on every platform.
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, opacity: shown ? 1 : 0 }}
    >
      <VideoView
        player={player}
        nativeControls={false}
        contentFit="cover"
        allowsPictureInPicture={false}
        playsInline
        // Android: a TextureView composes with the views around it (radius,
        // badges, scrolling); a SurfaceView punches a hole through them.
        surfaceType="textureView"
        useExoShutter={false}
        // Sized, not just pinned: on the web the view is the <video> itself,
        // which keeps its own size between four zero offsets.
        style={{ width: "100%", height: "100%" }}
      />
    </View>
  )
}
