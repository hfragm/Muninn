import { StatusBar } from "expo-status-bar"
import { useVideoPlayer, VideoView } from "expo-video"
import { X } from "lucide-react-native"
import { Modal, Pressable, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { resolveUrl } from "@/lib/session"

/**
 * A video bookmark, full screen, with the platform's own controls (seek,
 * volume, full screen, rotation). Always on black, like the image viewer.
 */
export function VideoPlayer({ src, onClose }: { src: string | null; onClose: () => void }) {
  return (
    <Modal visible={!!src} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {src ? <Player src={src} onClose={onClose} /> : null}
    </Modal>
  )
}

function Player({ src, onClose }: { src: string; onClose: () => void }) {
  const insets = useSafeAreaInsets()
  // Created with the modal and released with it: nothing keeps playing behind.
  const player = useVideoPlayer(resolveUrl(src) ?? src, (p) => {
    p.loop = false
    p.play()
  })
  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <StatusBar style="light" />
      <VideoView player={player} style={{ flex: 1 }} nativeControls fullscreenOptions={{ enable: true }} contentFit="contain" />
      <Pressable
        onPress={onClose}
        accessibilityLabel="Fermer la vidéo"
        hitSlop={12}
        style={{ position: "absolute", top: insets.top + 10, right: 16, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.16)" }}
      >
        <X size={20} color="#fff" />
      </Pressable>
    </View>
  )
}
