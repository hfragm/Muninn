import { FlexWidget, ImageWidget, TextWidget } from "react-native-android-widget"
import { dark, light, type Palette } from "@/lib/theme"

/**
 * "Souvenir du jour", the home-screen widget: one old bookmark you had
 * forgotten, image on top, title and age below. Tapping it opens the bookmark
 * in the app; ↻ draws another.
 *
 * Widgets are drawn by Android from this description, not by React Native, so
 * only the library's Flex/Image/Text primitives are available here.
 */

export interface Memory {
  id: string
  title: string
  /** Absolute http(s) URL, or null for a bookmark without image. */
  image: string | null
  savedAgo: string
}

type Hex = `#${string}`

function Card({ memory, message, p, width, height }: { memory: Memory | null; message?: string; p: Palette; width: number; height: number }) {
  const ink = p.ink as Hex
  const paper = p.paper as Hex
  const muted = p.muted as Hex
  const imageHeight = Math.max(60, height - 76)

  if (!memory) {
    return (
      <FlexWidget
        clickAction="OPEN_APP"
        style={{ height: "match_parent", width: "match_parent", backgroundColor: paper, borderRadius: 18, padding: 16, justifyContent: "center", alignItems: "center" }}
      >
        <TextWidget text="Muninn" style={{ fontSize: 16, fontWeight: "700", color: ink }} />
        <TextWidget text={message ?? "Aucun souvenir pour l'instant."} style={{ fontSize: 12, color: ink, marginTop: 6, textAlign: "center" }} />
      </FlexWidget>
    )
  }

  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: `muninn://bookmark/${memory.id}` }}
      style={{ height: "match_parent", width: "match_parent", backgroundColor: paper, borderRadius: 18, flexDirection: "column" }}
    >
      {memory.image ? (
        <ImageWidget
          image={memory.image as `https:${string}`}
          imageWidth={width}
          imageHeight={imageHeight}
          resizeMode="cover"
          radius={18}
          style={{ height: imageHeight, width: "match_parent", backgroundColor: muted }}
        />
      ) : (
        <FlexWidget style={{ height: imageHeight, width: "match_parent", backgroundColor: muted, borderRadius: 18 }} />
      )}
      <FlexWidget style={{ width: "match_parent", flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8 }}>
        <FlexWidget style={{ flex: 1, flexDirection: "column" }}>
          <TextWidget text={memory.title} maxLines={2} truncate="END" style={{ fontSize: 13, fontWeight: "600", color: ink }} />
          <TextWidget text={memory.savedAgo} style={{ fontSize: 10.5, color: ink, marginTop: 2 }} />
        </FlexWidget>
        <TextWidget
          text="↻"
          clickAction="REFRESH"
          accessibilityLabel="Un autre souvenir"
          style={{ fontSize: 18, color: ink, paddingLeft: 10, paddingVertical: 4 }}
        />
      </FlexWidget>
    </FlexWidget>
  )
}

/** Light and dark versions; Android picks the one matching the system theme. */
export function MemoryWidget(props: { memory: Memory | null; message?: string; width: number; height: number }) {
  return { light: <Card {...props} p={light} />, dark: <Card {...props} p={dark} /> }
}
