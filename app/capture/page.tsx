import type { Metadata } from "next"
import { CaptureClient } from "./CaptureClient"

/**
 * /capture: the small window the « + Muninn » bookmarklet opens. Outside the
 * (app) group on purpose — no sidebar or tab bar in a 440 px popup — and let
 * through proxy.ts signed out, so that it can keep what the page sent before
 * asking to sign in (the page itself holds no data; it asks /api/capture,
 * which checks the session).
 */
export const metadata: Metadata = {
  title: "Enregistrer dans Muninn",
  robots: { index: false },
}

export default function CapturePage() {
  return <CaptureClient />
}
