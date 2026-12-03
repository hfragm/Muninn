import { FlexWidget, ImageWidget, OverlapWidget, SvgWidget, TextWidget } from "react-native-android-widget"
import { clearCardSvg } from "./glass"

/**
 * « Galerie »: a mosaic of plume images on the home screen, from one
 * collection or from all of them, in clear glass like the list widget.
 * Tapping an image opens its plume; ↻ draws another set; the title opens the
 * collection in the app.
 */

export interface GalleryTile {
  id: string
  image: string
}

export interface GalleryWidgetData {
  /** Null for « Toutes les plumes ». */
  collection: { id: string; name: string } | null
  tiles: GalleryTile[]
  message?: string
}

type Hex = `#${string}`
const INK: Hex = "#FFFFFF"
const SUB: Hex = "#E6E7F2"
const HEADER = 46
const PAD = 10
const GAP = 6
/** Prune, the app's accent: the glow at the top right. */
const ACCENT = "#6E4BFF"

/** How many columns and rows fit: about 3 columns on a 4-cell-wide widget, square-ish tiles. */
export function galleryGrid(width: number, height: number) {
  const cols = width >= 300 ? 3 : 2
  const cell = (width - PAD * 2 - GAP * (cols - 1)) / cols
  const rows = Math.max(1, Math.floor((height - HEADER - PAD + GAP) / (cell + GAP)))
  const tileHeight = Math.floor((height - HEADER - PAD - GAP * (rows - 1)) / rows)
  return { cols, rows, cell: Math.floor(cell), tileHeight }
}

export function GalleryWidget({ data, width, height }: { data: GalleryWidgetData; width: number; height: number }) {
  const { cols, rows, cell, tileHeight } = galleryGrid(width, height)
  const title = data.collection?.name ?? "Toutes les plumes"
  // Open that folder, or all the plumes with no filter left over from the app.
  const open = data.collection ? `muninn://?folder=${data.collection.id}` : "muninn://?all=1"

  return (
    <OverlapWidget style={{ height: "match_parent", width: "match_parent" }}>
      <SvgWidget svg={clearCardSvg(width, height, ACCENT)} style={{ height: "match_parent", width: "match_parent" }} />
      <FlexWidget style={{ height: "match_parent", width: "match_parent", flexDirection: "column" }}>
        <FlexWidget style={{ height: HEADER, width: "match_parent", flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 6 }}>
          <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: open }} style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
            <TextWidget text={title} maxLines={1} truncate="END" style={{ fontSize: 15, fontWeight: "700", color: INK }} />
            <TextWidget text="  Muninn" style={{ fontSize: 11, color: SUB }} />
          </FlexWidget>
          <TextWidget text="↻" clickAction="REFRESH" accessibilityLabel="D'autres images" style={{ fontSize: 18, color: INK, paddingHorizontal: 10, paddingVertical: 6 }} />
        </FlexWidget>

        {data.tiles.length === 0 ? (
          <FlexWidget clickAction="OPEN_APP" style={{ flex: 1, width: "match_parent", justifyContent: "center", alignItems: "center", padding: 12 }}>
            <TextWidget text={data.message ?? "Aucune image pour l'instant."} style={{ fontSize: 12.5, color: SUB, textAlign: "center" }} />
          </FlexWidget>
        ) : (
          <FlexWidget style={{ width: "match_parent", flexDirection: "column", paddingHorizontal: PAD }}>
            {Array.from({ length: rows }, (_, r) => (
              <FlexWidget key={r} style={{ width: "match_parent", flexDirection: "row", marginTop: r ? GAP : 0 }}>
                {Array.from({ length: cols }, (_, c) => {
                  const t = data.tiles[r * cols + c]
                  const box = { width: cell, height: tileHeight, marginLeft: c ? GAP : 0 }
                  return t ? (
                    <FlexWidget
                      key={c}
                      clickAction="OPEN_URI"
                      clickActionData={{ uri: `muninn://bookmark/${t.id}` }}
                      style={{ ...box, borderRadius: 16, borderWidth: 1, borderColor: "#FFFFFFA6", padding: 1 }}
                    >
                      <ImageWidget
                        image={t.image as `https:${string}`}
                        imageWidth={cell - 2}
                        imageHeight={tileHeight - 2}
                        resizeMode="cover"
                        radius={15}
                        style={{ width: cell - 2, height: tileHeight - 2 }}
                      />
                    </FlexWidget>
                  ) : (
                    <FlexWidget key={c} style={{ ...box, borderRadius: 16, backgroundColor: "#FFFFFF14" }} />
                  )
                })}
              </FlexWidget>
            ))}
          </FlexWidget>
        )}
      </FlexWidget>
    </OverlapWidget>
  )
}
