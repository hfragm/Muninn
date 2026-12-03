import { FlexWidget, ListWidget as Scroll, OverlapWidget, SvgWidget, TextWidget } from "react-native-android-widget"
import { listLook, type Tone } from "@/lib/listLook"
import { clearCardSvg } from "./glass"
import { LIST_ICON_SVG } from "./listIconSvg"

/**
 * « Liste sur l'écran d'accueil »: one of the lists, in clear glass. Each
 * entry is a glass pill with a round check that ticks it off without opening
 * the app; tapping an entry opens it, tapping the header opens the list.
 *
 * Clear, not frosted: almost no tint, so the wallpaper stays visible and
 * sharp through the card (Android widgets cannot blur what is behind them
 * anyway). A slight darkening and white text keep it readable; the shape
 * comes from a bright rim, strong at the top left and faint at the bottom
 * right, and a lighter band along the edges where real glass bends the
 * light. The same in light and dark themes: it shows the wallpaper, not the
 * theme.
 *
 * Drawn by Android from this description: only the library's primitives,
 * with SVG strings where the app would use react-native-svg.
 */

export interface WidgetEntry {
  id: string
  title: string
  meta: string
}

export interface WidgetList {
  color?: string | null
  id: string
  name: string
  icon: string | null
  doneLabel: string
  todo: number
  doneCount: number
}

export interface ListWidgetData {
  list: WidgetList | null
  entries: WidgetEntry[]
  message?: string
}

type Hex = `#${string}`

const INK: Hex = "#FFFFFF"
const SUB: Hex = "#E6E7F2"
const HEADER = 70

/** The list's icon on a glossy disc of its colour: the one solid accent on the glass. */
function medallion(tone: Tone, icon: string | null) {
  const body = LIST_ICON_SVG[icon ?? "✨"] ?? LIST_ICON_SVG["✨"]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="38" height="38" viewBox="0 0 38 38">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.45"/><stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient></defs>
<circle cx="19" cy="19" r="18" fill="${tone.base}"/>
<circle cx="19" cy="19" r="18" fill="url(#g)"/>
<circle cx="19" cy="19" r="17.4" fill="none" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="1.2"/>
<g transform="translate(9 9) scale(0.8333)" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</g>
</svg>`
}

/** A clear glass check with a white rim and a highlight. */
const CHECK = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">
<circle cx="15" cy="15" r="12.5" fill="#FFFFFF" fill-opacity="0.10" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="1.8"/>
<path d="M8.6 11.2 A7.4 7.4 0 0 1 14.6 7.6" fill="none" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="1.5" stroke-linecap="round"/>
</svg>`

const plural = (n: number, word: string) => `${n} ${word.toLowerCase()}${n > 1 && !/[sx]$/i.test(word) ? "s" : ""}`

function Card({ data, width, height }: { data: ListWidgetData; width: number; height: number }) {
  const { list, entries } = data
  const { tone } = listLook(list?.icon, list?.name, list?.color)

  const shell = (children: React.ReactNode) => (
    <OverlapWidget clickAction={list ? undefined : "OPEN_APP"} style={{ height: "match_parent", width: "match_parent" }}>
      <SvgWidget svg={clearCardSvg(width, height, tone.base, HEADER + 1)} style={{ height: "match_parent", width: "match_parent" }} />
      {children}
    </OverlapWidget>
  )

  if (!list) {
    return shell(
      <FlexWidget style={{ height: "match_parent", width: "match_parent", padding: 16, justifyContent: "center", alignItems: "center" }}>
        <TextWidget text="Muninn" style={{ fontSize: 16, fontWeight: "700", color: INK }} />
        <TextWidget text={data.message ?? "Liste introuvable."} style={{ fontSize: 12, color: SUB, marginTop: 6, textAlign: "center" }} />
      </FlexWidget>
    )
  }

  return shell(
    <FlexWidget style={{ height: "match_parent", width: "match_parent", flexDirection: "column" }}>
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: `muninn://lists?list=${list.id}` }}
        style={{ height: HEADER, width: "match_parent", flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 8 }}
      >
        <SvgWidget svg={medallion(tone, list.icon)} style={{ height: 38, width: 38 }} />
        <FlexWidget style={{ flex: 1, flexDirection: "column", marginLeft: 11 }}>
          <TextWidget text={list.name} maxLines={1} truncate="END" style={{ fontSize: 18, fontWeight: "700", color: INK }} />
          <TextWidget text={`${list.todo} à faire · ${plural(list.doneCount, list.doneLabel)}`} style={{ fontSize: 11.5, color: SUB }} />
        </FlexWidget>
        <TextWidget text="↻" clickAction="REFRESH" accessibilityLabel="Actualiser" style={{ fontSize: 18, color: INK, paddingHorizontal: 10, paddingVertical: 6 }} />
      </FlexWidget>

      {entries.length === 0 ? (
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: `muninn://lists?list=${list.id}` }}
          style={{ flex: 1, width: "match_parent", justifyContent: "center", alignItems: "center", padding: 12 }}
        >
          <TextWidget text={list.doneCount ? "Tout est fait." : "Rien pour l'instant."} style={{ fontSize: 13, fontWeight: "700", color: INK }} />
        </FlexWidget>
      ) : (
        <Scroll style={{ height: "match_parent", width: "match_parent" }}>
          {entries.map((e) => (
            <FlexWidget key={e.id} style={{ width: "match_parent", paddingHorizontal: 10, paddingBottom: 7 }}>
              <FlexWidget
                clickAction="OPEN_URI"
                clickActionData={{ uri: `muninn://bookmark/${e.id}` }}
                style={{
                  width: "match_parent",
                  flexDirection: "row",
                  alignItems: "center",
                  paddingLeft: 14,
                  paddingRight: 6,
                  paddingVertical: 7,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: "#FFFFFF8C",
                  backgroundGradient: { from: "#FFFFFF2E", to: "#FFFFFF0A", orientation: "TL_BR" },
                }}
              >
                <FlexWidget style={{ flex: 1, flexDirection: "column" }}>
                  <TextWidget text={e.title} maxLines={2} truncate="END" style={{ fontSize: 13.5, fontWeight: "700", color: INK }} />
                  {e.meta ? <TextWidget text={e.meta} maxLines={1} truncate="END" style={{ fontSize: 10.5, color: SUB, marginTop: 2 }} /> : null}
                </FlexWidget>
                <SvgWidget svg={CHECK} clickAction="TOGGLE" clickActionData={{ listId: list.id, itemId: e.id }} style={{ height: 40, width: 40, padding: 5 }} />
              </FlexWidget>
            </FlexWidget>
          ))}
        </Scroll>
      )}
    </FlexWidget>
  )
}

/** The same clear glass whatever the system theme. */
export function ListWidget(props: { data: ListWidgetData; width: number; height: number }) {
  return <Card {...props} />
}
