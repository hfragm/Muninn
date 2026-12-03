import { router } from "expo-router"
import { Check, EyeOff, Play } from "lucide-react-native"
import { useRecyclingState } from "@shopify/flash-list"
import { memo, useEffect, useState } from "react"
import { Animated, Linking, Pressable, View } from "react-native"
import { Text } from "@/components/Text"
import { usePrefs } from "@/lib/prefs"
import { api } from "@/lib/session"
import { useReveal } from "@/lib/reveal"
import { alpha, fonts, glass, raised } from "@/lib/theme"
import type { Bookmark } from "@/lib/types"
import { TagBadge, Thumb } from "./ui"
import { typeLabel } from "@/lib/labels"
import { ItemIcon } from "./ItemIcon"
import { shortDate } from "@/lib/dates"
import { useVideoTurn } from "@/lib/videoTurn"
import { CardVideo } from "./CardVideo"

/**
 * The web BookmarkCard on a phone. The dominant-colour hairline, which only
 * shows on hover on the web, is always on here — there is no hover.
 */
/** Multi-select on the home grid. Absent: the card just opens its bookmark. */
/**
 * Image ratios already measured, by image URL. A card that is recycled or
 * re-rendered after a refresh starts at its real height instead of 0.75 and
 * jumping once the image loads, which made the whole grid reflow and blink.
 */
const RATIOS = new Map<string, number>()

export interface CardSelection {
  /** Selection mode is on: a tap toggles instead of opening. */
  active: boolean
  isSelected: (id: string) => boolean
  toggle: (id: string) => void
  /** Long press: enter selection mode with this card. */
  start: (id: string) => void
}

export const BookmarkCard = memo(function BookmarkCard({ bookmark: given, selection }: { bookmark: Bookmark; selection?: CardSelection }) {
  const { palette, isVeiled } = usePrefs()
  // « Voilé »: the server sent a placeholder. Holding the eye fetches the
  // plume in clear and letting go forgets it (keyed by id, so a recycled cell
  // never shows another plume's copy).
  const { plume: clear, reveal } = useReveal(given.id)
  const sealed = isVeiled(given)
  const bookmark = clear ?? given
  // Natural aspect ratio, capped, as on the web: a fixed height would defeat
  // the masonry layout.
  // Recycling state: in the home grid FlashList reuses this view for another
  // bookmark, and the image ratio or a lifted veil must not follow it there.
  // The size the server recorded comes first: the card has its real height
  // from the first frame, even for an image never loaded on this phone. The
  // placeholder's own (a veiled card) keeps the box when it is held open.
  const sized = !!given.imageWidth && !!given.imageHeight && given.imageWidth > 0 && given.imageHeight > 0
  const recorded = sized ? given.imageHeight! / given.imageWidth! : undefined
  const known = recorded ?? (bookmark.image ? RATIOS.get(bookmark.image) : undefined)
  const [ratio, setRatio] = useRecyclingState(known ?? 0.75, [bookmark.id])
  const veiled = sealed && !clear

  const selected = !!selection?.isSelected(bookmark.id)

  // A video plays here, silent and in turn with the others on screen
  // (lib/videoTurn). Never for a sensitive plume in « Voilé », even while
  // held open: the veil is the rule, the hold a peek at the photo.
  const turn = useVideoTurn(bookmark.id, !!bookmark.image && !!bookmark.video && !sealed)
  const [videoShown, setVideoShown] = useState(false)
  // The ▶ fades while the video itself plays, and comes back with the poster.
  const [badge] = useState(() => new Animated.Value(1))
  useEffect(() => {
    Animated.timing(badge, { toValue: videoShown ? 0 : 1, duration: 250, useNativeDriver: true }).start()
  }, [videoShown, badge])

  return (
    <Pressable
      onPress={() => (selection?.active ? selection.toggle(bookmark.id) : router.push(`/bookmark/${bookmark.id}`))}
      onLongPress={selection ? () => (selection.active ? selection.toggle(bookmark.id) : selection.start(bookmark.id)) : undefined}
      accessibilityState={selection?.active ? { selected } : undefined}
      style={({ pressed }) => [
        { marginBottom: 14, borderRadius: 24, padding: 7, transform: [{ scale: pressed ? 0.985 : 1 }] },
        raised(palette, 0.8),
        selected ? { borderWidth: 2.5, borderColor: palette.teal, padding: 4.5 } : null,
      ]}
    >
      {bookmark.image ? (
        <View style={{ borderRadius: 18, overflow: "hidden" }}>
          <Thumb
            src={bookmark.image}
            blur={veiled}
            style={{ width: "100%", aspectRatio: 1 / Math.min(1.5, Math.max(0.5, ratio)) }}
            // Measured on load only when the server had no size: the veil's
            // 16 px stand-in, rounded, would otherwise nudge a sized card.
            onRatio={sized ? undefined : (r) => {
              if (bookmark.image) RATIOS.set(bookmark.image, r)
              if (Math.abs(r - ratio) > 0.01) setRatio(r)
            }}
          />
          {bookmark.video && turn !== "idle" ? (
            <CardVideo key={bookmark.id} id={bookmark.id} src={bookmark.video} state={turn} onShown={setVideoShown} />
          ) : null}
          {!veiled && !selection?.active ? (
            <View pointerEvents="none" style={[{ position: "absolute", top: 9, left: 9, height: 24, paddingHorizontal: 10, borderRadius: 12, justifyContent: "center" }, glass]}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: "#fff", textShadowColor: "rgba(0,0,0,0.3)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 }}>{typeLabel(bookmark.type)}</Text>
            </View>
          ) : null}
        </View>
      ) : sealed ? (
        <View style={{ width: "100%", aspectRatio: 1.2, borderRadius: 18, backgroundColor: palette.well }} />
      ) : null}
      {bookmark.image && bookmark.video && !veiled ? (
        <View pointerEvents="none" style={{ position: "absolute", top: 7, left: 7, right: 7, aspectRatio: 1 / Math.min(1.5, Math.max(0.5, ratio)), alignItems: "center", justifyContent: "center" }}>
          <Animated.View accessibilityLabel="Vidéo" style={{ opacity: badge, width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,.45)" }}>
            <Play size={18} color="#fff" fill="#fff" style={{ marginLeft: 2 }} />
          </Animated.View>
        </View>
      ) : null}
      {sealed && !selection?.active ? <VeilHandle onHold={reveal} /> : null}
      {selection?.active ? (
        <View
          style={{
            position: "absolute",
            top: 15,
            // A card without image starts with its title: keep the check off it.
            ...(bookmark.image || sealed ? { left: 15 } : { right: 15 }),
            width: 24,
            height: 24,
            borderRadius: 12,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 2,
            borderColor: "#fff",
            backgroundColor: selected ? palette.teal : "rgba(0,0,0,0.3)",
          }}
        >
          {selected ? <Check size={14} color="#fff" strokeWidth={3} /> : null}
        </View>
      ) : null}
      <View style={{ paddingHorizontal: 8, paddingTop: 10, paddingBottom: 8 }}>
        {/* On a card without image the selection tick sits top right: keep the title clear of it. */}
        <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start", paddingRight: selection?.active && !bookmark.image && !sealed ? 26 : 0 }}>
          {/* The plume's own icon, else its site's favicon. */}
          {veiled ? null : bookmark.icon ? (
            <View style={{ marginTop: 1 }}>
              <ItemIcon icon={bookmark.icon} size={16} color={palette.ink} />
            </View>
          ) : bookmark.favicon ? (
            <Thumb src={bookmark.favicon} style={{ width: 14, height: 14, borderRadius: 4, marginTop: 1.5 }} />
          ) : null}
          <Text numberOfLines={2} style={{ flex: 1, fontSize: 14, fontWeight: "700", lineHeight: 17.5, color: veiled ? alpha(palette.ink, 0.45) : palette.ink }}>
            {veiled ? "Contenu voilé" : bookmark.title}
          </Text>
        </View>
        {!veiled && meta(bookmark) ? (
          <Text
            numberOfLines={1}
            // The site's line opens the site itself, as the website's card does,
            // and counts the visit (Élagage leaves opened plumes alone).
            onPress={
              bookmark.url && !selection?.active
                ? () => {
                    void api(`/api/bookmarks/${bookmark.id}/open`, { method: "POST" }).catch(() => {})
                    void Linking.openURL(bookmark.url!)
                  }
                : undefined
            }
            suppressHighlighting
            style={{ fontFamily: fonts.mono, fontSize: 10.5, color: bookmark.url ? palette.teal : palette.sub, marginTop: 4 }}
          >
            {meta(bookmark)}
            {bookmark.url ? " ↗" : ""}
          </Text>
        ) : null}
        {!veiled && !bookmark.image && bookmark.description ? (
          <Text numberOfLines={3} style={{ marginTop: 5, fontSize: 12, lineHeight: 17, color: palette.sub }}>
            {bookmark.description}
          </Text>
        ) : null}
        {!veiled && bookmark.tags.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 7 }}>
            {bookmark.tags.slice(0, 4).map((t) => (
              <TagBadge key={t.id} name={t.name} color={t.color} />
            ))}
            {/* Beyond four, say how many more instead of dropping them silently. */}
            {bookmark.tags.length > 4 ? (
              <View style={{ height: 24, borderRadius: 12, paddingHorizontal: 9, justifyContent: "center", backgroundColor: alpha(palette.ink, 0.06) }}>
                <Text style={{ fontSize: 11.5, fontWeight: "700", color: palette.sub }}>+{bookmark.tags.length - 4}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  )
})

/** "visitnorway.com · 12 nov": the card's mono line, as in the redesign. */
function meta(b: Bookmark): string {
  let host = ""
  try {
    host = b.url ? new URL(b.url).hostname.replace(/^www\./, "") : ""
  } catch {}
  const date = b.createdAt ? shortDate(b.createdAt) : ""
  return [host, date].filter(Boolean).join(" · ")
}

/**
 * The eye on a veiled card: hold it to see the bookmark, let go to veil it
 * again. Holding the eye, not the card, keeps a long press on the card free
 * for selection.
 */
export function VeilHandle({ onHold, label = "Maintenir pour voir" }: { onHold: (held: boolean) => void; label?: string }) {
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 44, alignItems: "center", justifyContent: "center" }}>
      <Pressable
        onPressIn={() => onHold(true)}
        onPressOut={() => onHold(false)}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={10}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: pressed ? "rgba(0,0,0,0.25)" : "rgba(0,0,0,0.55)" })}
      >
        <EyeOff size={13} color="#fff" />
        <Text style={{ color: "#fff", fontSize: 11, fontWeight: "600" }}>{label}</Text>
      </Pressable>
    </View>
  )
}
