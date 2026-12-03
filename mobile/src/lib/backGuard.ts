import { router } from "expo-router"
import { BackHandler, Platform } from "react-native"
import { toast } from "@/components/Dialog"

/**
 * Android: a back press with nowhere left to go (home, sign-in) no longer
 * closes the app at once. The first press says so, a second one within two
 * seconds leaves.
 *
 * Registered when this module loads, before any screen: Android calls the
 * most recent listener first, so screens that handle back themselves
 * (selection mode, list tabs) keep priority and this one only sees the
 * presses nobody else wanted. Sheets are RN Modals and close through their
 * own onRequestClose, never reaching here.
 */
const WINDOW = 2000
let armedAt = 0

if (Platform.OS === "android") {
  BackHandler.addEventListener("hardwareBackPress", () => {
    if (router.canGoBack()) return false
    const now = Date.now()
    if (now - armedAt < WINDOW) return false
    armedAt = now
    toast("Appuie encore une fois pour quitter")
    return true
  })
}
