// App entry. Expo Router starts the app; on Android, the widget task handler
// lets the system draw the "souvenir du jour" home-screen widget even when the
// app is closed.
import "expo-router/entry"
import { Platform } from "react-native"
import { registerWidgetTaskHandler } from "react-native-android-widget"
import { widgetTaskHandler } from "@/widget/task-handler"
// Defines the Élagage reminder task at startup, as Android requires.
import "@/lib/reviewReminder"

if (Platform.OS === "android") registerWidgetTaskHandler(widgetTaskHandler)
