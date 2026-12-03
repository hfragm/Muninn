import { ArchivoBlack_400Regular } from "@expo-google-fonts/archivo-black"
import { JetBrainsMono_400Regular, JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono"
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans"
import { useFonts } from "expo-font"
import * as Notifications from "expo-notifications"
import * as ScreenCapture from "expo-screen-capture"
import { Redirect, router, Stack, useSegments } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { Lock } from "lucide-react-native"
import { useCallback, useEffect, useRef, useState } from "react"
import { AppState, Platform, View } from "react-native"
import { SafeAreaProvider } from "react-native-safe-area-context"
// Loaded first on purpose: see the module for why the order matters.
import "@/lib/backGuard"
import { ConsentGate } from "@/components/ConsentGate"
import { TermsGate } from "@/components/TermsGate"
import { PasswordGate } from "@/components/PasswordGate"
import { DialogHost } from "@/components/Dialog"
import { PinHost } from "@/components/PinSheet"
import { Button, Muted, Title } from "@/components/ui"
import { isAway } from "@/lib/away"
import { verifyOwner } from "@/lib/biometric"
import { PrefsProvider, usePrefs } from "@/lib/prefs"
import { SessionProvider, useSession } from "@/lib/session"

void SplashScreen.preventAutoHideAsync()

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    ArchivoBlack_400Regular,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  })
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <PrefsProvider>
          <Gate fontsLoaded={fontsLoaded} />
          <DialogHost />
          <PinHost />
        </PrefsProvider>
      </SessionProvider>
    </SafeAreaProvider>
  )
}

/** How long the app may stay in the background before asking to unlock again. */
const LOCK_AFTER = 30_000

function Gate({ fontsLoaded }: { fontsLoaded: boolean }) {
  const session = useSession()
  const prefs = usePrefs()
  const segments = useSegments()
  const ready = fontsLoaded && session.ready && prefs.ready
  const [unlocked, setUnlocked] = useState(false)
  // Stable, so the lock screen's prompt doesn't fire again on every render.
  const unlockApp = useCallback(() => setUnlocked(true), [])

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync()
  }, [ready])

  // "Masquer dans les apps récentes": FLAG_SECURE blanks the recents preview
  // (and, Android being what it is, blocks screenshots too).
  const hideInRecents = prefs.ready && prefs.panic.hideInRecents
  useEffect(() => {
    if (Platform.OS !== "android") return
    if (hideInRecents) void ScreenCapture.preventScreenCaptureAsync("muninn-recents")
    else void ScreenCapture.allowScreenCaptureAsync("muninn-recents")
  }, [hideInRecents])

  // Re-lock when the app comes back after a real absence. Android sends the
  // app to the background for the notification shade, a permission dialog,
  // even the fingerprint prompt itself: locking on each of those asked again
  // and again. Only an absence longer than LOCK_AFTER counts, and never a
  // trip the app started itself (picker, camera, share sheet).
  useEffect(() => {
    let leftAt: number | null = null
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background" && !isAway()) leftAt = Date.now()
      if (s === "active") {
        if (leftAt !== null && Date.now() - leftAt > LOCK_AFTER) setUnlocked(false)
        leftAt = null
      }
    })
    return () => sub.remove()
  }, [])

  if (!ready) return null

  const onLogin = segments[0] === "login" || segments[0] === "register"
  const locked = session.signedIn && prefs.appLock && !unlocked

  return (
    <View style={{ flex: 1, backgroundColor: prefs.palette.paper }}>
      <StatusBar style={prefs.isDark ? "light" : "dark"} />
      {Platform.OS !== "web" && session.signedIn && !locked ? <NotificationRouter /> : null}
      {!session.signedIn && !onLogin ? <Redirect href="/login" /> : null}
      {session.signedIn && onLogin ? <Redirect href="/" /> : null}
      {locked ? (
        <LockScreen onUnlock={unlockApp} />
      ) : (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: prefs.palette.paper },
            animation: "slide_from_right",
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="login" options={{ animation: "fade" }} />
          <Stack.Screen name="register" options={{ animation: "slide_from_right" }} />
          <Stack.Screen name="add" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
          <Stack.Screen name="capture" options={{ animation: "slide_from_bottom" }} />
        </Stack>
      )}
      {/* The 18+ notice, until the account has answered it. */}
      {session.signedIn && !locked ? <ConsentGate /> : null}
      {/* The terms to accept again (hosted service), above the rest. */}
      {session.signedIn && !locked ? <TermsGate /> : null}
      {/* A temporary password from an administrator: a new one first. */}
      {session.signedIn && !locked ? <PasswordGate /> : null}
    </View>
  )
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const { palette } = usePrefs()
  // One prompt at a time: the biometric dialog itself can make the app's state
  // flicker, and that must not open a second one.
  const prompting = useRef(false)
  const unlock = useCallback(async () => {
    if (prompting.current) return
    prompting.current = true
    try {
      if (await verifyOwner("Déverrouiller Muninn")) onUnlock()
    } finally {
      prompting.current = false
    }
  }, [onUnlock])

  // Ask only when the app is in front. The lock goes up as the app leaves for
  // the background; prompting right then flashed the fingerprint dialog on
  // the way out. Now it waits for the app to come back.
  useEffect(() => {
    if (AppState.currentState === "active") void unlock()
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void unlock()
    })
    return () => sub.remove()
  }, [unlock])
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 32, backgroundColor: palette.paper }}>
      <Lock size={28} color={palette.teal} />
      <Title style={{ textAlign: "center" }}>Verrouillé</Title>
      <Muted style={{ textAlign: "center" }}>Déverrouille avec ton empreinte, ton visage ou ton code.</Muted>
      <Button label="Déverrouiller" onPress={unlock} style={{ alignSelf: "stretch", marginTop: 8 }} />
    </View>
  )
}

/** A tapped notification (the Élagage reminder) opens the screen it points to. */
function NotificationRouter() {
  const response = Notifications.useLastNotificationResponse()
  useEffect(() => {
    const url = response?.notification.request.content.data?.url
    if (typeof url === "string") router.push(url as never)
  }, [response])
  return null
}
