import { serverMode } from "@/lib/accounts"
import { isBeta } from "@/lib/plan"
import { getSetting } from "@/lib/settings"
import { NextResponse } from "next/server"
import { isSafeWallpaper } from "@/lib/storage"
import { legalConsentRequired, TERMS_VERSION } from "@/lib/legal"

/**
 * Unauthenticated on purpose: /login has to paint the wallpaper before anyone
 * signs in. Only the wallpaper, the server mode and whether sign-up asks to
 * accept the terms (and their version) are exposed: never add anything
 * personal here.
 */
export async function GET() {
  // `legal`: the sign-up forms show the acceptance box, and send this version back.
  const legal = { consent: legalConsentRequired(), version: TERMS_VERSION }
  try {
    const stored = await getSetting(null, "loginBackground")
    // Checked again on read, so a value saved before the check existed is never served.
    const loginBackground = stored && (await isSafeWallpaper(stored)) ? stored : null
    return NextResponse.json(
      // `mode` tells the sign-in screens whether to offer sign-up.
      { loginBackground, mode: serverMode(), beta: isBeta(), legal },
      { headers: { "Cache-Control": "public, max-age=60" } }
    )
  } catch {
    return NextResponse.json({ loginBackground: null, mode: serverMode(), beta: isBeta(), legal })
  }
}
