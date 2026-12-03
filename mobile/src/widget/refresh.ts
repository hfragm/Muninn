import { Platform } from "react-native"
import { requestWidgetUpdate } from "react-native-android-widget"
import { GalleryWidget } from "./GalleryWidget"
import { GALLERY_WIDGET, loadGalleryWidget } from "./gallery-widget-data"
import { refreshListWidgets } from "./list-widget-data"

/**
 * Redraw every home-screen widget after the app changed plumes (a delete, a
 * prune): otherwise a widget keeps showing a deleted plume until its next
 * timed update, and tapping it leads nowhere.
 */
export function refreshWidgets() {
  if (Platform.OS !== "android") return
  refreshListWidgets()
  void requestWidgetUpdate({
    widgetName: GALLERY_WIDGET,
    renderWidget: async (info) => GalleryWidget({ data: await loadGalleryWidget(info.widgetId, info.width, info.height), width: info.width, height: info.height }),
  }).catch(() => {})
}
