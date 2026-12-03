import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { getToken } from "next-auth/jwt"
import { readBearer } from "@/lib/mobile-token"

/** Anything served straight off disk: images, fonts, manifests, icons. */
const STATIC_ASSET = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|woff2?|ttf|otf|txt|xml|webmanifest)$/i

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname.startsWith("/api/auth")) return NextResponse.next()
  // The container health check, which has no session.
  if (pathname === "/api/health") return NextResponse.next()
  // The phone app exchanges credentials for a bearer token here.
  if (pathname === "/api/mobile/token") return NextResponse.next()
  // Stripe calls it without a session; the route checks Stripe's signature.
  if (pathname === "/api/stripe/webhook") return NextResponse.next()
  // Sign-up: open on a multi-user server, refused by the route otherwise.
  if (pathname === "/api/register") return NextResponse.next()
  // A suspended or banned account, which has no session: the reasons and the
  // appeal, against its credentials (the route checks them).
  if (pathname === "/api/account/standing") return NextResponse.next()
  // Legal notice, terms, privacy: readable before signing up.
  if (pathname.startsWith("/legal/")) return NextResponse.next()
  // The showcase page, its screenshots and the APK download.
  if (pathname === "/bienvenue" || pathname.startsWith("/vitrine/") || pathname.startsWith("/download/")) return NextResponse.next()
  // The bookmarklet's window: it keeps what the page sent before asking to
  // sign in, which a redirect to /login would lose. It holds no data itself.
  if (pathname === "/capture") return NextResponse.next()
  // Icons of collections and plumes: public, the widgets fetch them without a session.
  if (pathname.startsWith("/api/icons/")) return NextResponse.next()
  // Login wallpaper must be readable before sign-in
  if (pathname === "/api/settings/public") return NextResponse.next()
  if (pathname.startsWith("/_next") || pathname.startsWith("/uploads")) return NextResponse.next()

  /*
    Static assets must never be gated.

    The matcher below only excluded /_next and favicon.ico, so everything else in
    public/ — the logo, the app icon — was redirected to /login when signed out.
    That broke the login page's own artwork and the favicon, and made every image
    request answer with an HTML redirect.

    Gating a PNG buys nothing: these files ship in the image and are readable by
    anyone who can reach the container.
  */
  if (STATIC_ASSET.test(pathname)) return NextResponse.next()

  /*
    Over HTTPS (AUTH_URL in https, or X-Forwarded-Proto: https from the reverse
    proxy) Auth.js names the cookie `__Secure-authjs.session-token`; over plain
    HTTP, `authjs.session-token`. getToken() only reads the one its
    `secureCookie` names and defaults to the plain one, so behind an HTTPS proxy
    every signed-in request looked signed out. Read the secure one first, then
    the plain one: a browser only ever stores a __Secure- cookie set over HTTPS.
  */
  // The same secret as auth.ts and lib/mobile-token.ts: AUTH_SECRET, or the older NEXTAUTH_SECRET.
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET
  const token =
    (await getToken({ req: request, secret, secureCookie: true })) ??
    (await getToken({ req: request, secret, secureCookie: false }))
  const authorization = request.headers.get("authorization")
  const bearer = token ? null : await readBearer(authorization)
  const isLoggedIn = !!token || !!bearer

  // A client that sent a bearer token is the phone app: it needs a 401 it can
  // act on, not a redirect to an HTML login page.
  if (!isLoggedIn && authorization?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  if (pathname.startsWith("/login") || pathname.startsWith("/register")) {
    // ?ended: the app layout found this cookie's session refused (account
    // suspended, banned, deleted, or signed in before a moderator cut it
    // off). The page clears it; sending it back to / would loop.
    if (isLoggedIn && !request.nextUrl.searchParams.has("ended")) return NextResponse.redirect(new URL("/", request.url))
    return NextResponse.next()
  }

  if (!isLoggedIn) {
    // Visitors land on the showcase page; everything else asks to sign in.
    if (pathname === "/") return NextResponse.rewrite(new URL("/bienvenue", request.url))
    return NextResponse.redirect(new URL("/login", request.url))
  }

  return NextResponse.next()
}

export const config = {
  // media/ and api/upload/video stay out: the proxy buffers request bodies in
  // memory (10 MB by default), and videos are far bigger. Both routes check
  // what they need themselves — see their headers.
  // api/capture stays out too: it answers the extension's CORS preflight (no
  // credentials, by definition) and its 401s must carry CORS headers to be
  // readable. It checks the caller itself (lib/capture.ts) and bounds its body.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|uploads|media/|api/upload/video|api/capture$).*)"],
}
