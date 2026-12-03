import { serverMode } from "@/lib/accounts"
import { isBeta } from "@/lib/plan"
import { getSetting } from "@/lib/settings"
import { NextResponse } from "next/server"
import { isSafeWallpaper } from "@/lib/storage"
import { CONTACT_EMAIL, legalConsentRequired, TERMS_VERSION } from "@/lib/legal"

/**
 * Unauthenticated on purpose: /login has to paint the wallpaper before anyone
 * signs in. Only the wallpaper, the server mode, whether sign-up asks to
 * accept the terms (and their version), and on the hosted service its
 * public support address (for « Mot de passe oublié ? ») are exposed: never
 * add anything personal here.
 */
export async function GET() {
  // `legal`: the sign-up forms show the acceptance box, and send this version back.
  // `consent` is true on the hosted service only: the sign-in screens and the
  // app link its legal pages only then.
  const legal = { consent: legalConsentRequired(), version: TERMS_VERSION }
  // Where a forgotten password is asked about: the hosted service's support.
  // A self-hosted server has none to give: its administrator is the way.
  const support = legalConsentRequired() ? CONTACT_EMAIL : null
  try {
    const stored = await getSetting(null, "loginBackground")
    // Checked again on read, so a value saved before the check existed is never served.
    const loginBackground = stored && (await isSafeWallpaper(stored)) ? stored : null
    return NextResponse.json(
      // `mode` tells the sign-in screens whether to offer sign-up.
      { loginBackground, mode: serverMode(), beta: isBeta(), legal, support },
      { headers: { "Cache-Control": "public, max-age=60" } }
    )
  } catch {
    return NextResponse.json({ loginBackground: null, mode: serverMode(), beta: isBeta(), legal, support })
  }
}
