import { domainToUnicode } from "node:url"
import { NextResponse } from "next/server"
import { getDB } from "@/lib/db"
import { NsfwSiteEntity } from "@/lib/entities/nsfw-site.entity"
import { listSensitiveSites, PIN_REQUIRED } from "@/lib/nsfw"
import { mayLoosen } from "@/lib/nsfw-lock"
import { MAX_SITES, normalizeDomain } from "@/lib/nsfw-sites"
import { currentUser, unauthorized } from "@/lib/session"
import { forgetWallPlaylist } from "@/lib/wall"

/**
 * The account's sensitive sites (lib/nsfw-sites.ts): every plume whose link is
 * on one of them, or a subdomain, is sensitive everywhere (lib/nsfw.ts).
 *
 *   GET                       → { sites: [{ domain, unicode }] }
 *   POST   { domain }         → adds it (« OnlyFans.com », a full address, an
 *                               international name: all normalised), { sites }
 *   DELETE ?domain=…          → removes it, { sites } (with a code: inside a window)
 */
export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()
  return NextResponse.json({ sites: await listSensitiveSites(user.id) })
}

export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const body = await request.json().catch(() => ({}))
  const domain = typeof body.domain === "string" ? normalizeDomain(body.domain) : null
  if (!domain) return NextResponse.json({ error: "Ce n'est pas un nom de site (exemple : onlyfans.com)." }, { status: 400 })

  const db = await getDB()
  const repo = db.getRepository(NsfwSiteEntity)
  if (!(await repo.existsBy({ userId: user.id, domain }))) {
    if ((await repo.countBy({ userId: user.id })) >= MAX_SITES) {
      return NextResponse.json({ error: `${MAX_SITES} sites au plus.` }, { status: 400 })
    }
    // The Unicode spelling, for the links stored that way and for reading.
    const unicode = domainToUnicode(domain) || domain
    await repo.createQueryBuilder().insert().values({ userId: user.id, domain, unicode }).orIgnore().execute()
    // The wall keeps a playlist built without this site's plumes being sensitive.
    forgetWallPlaylist(user.id)
  }
  return NextResponse.json({ sites: await listSensitiveSites(user.id) }, { status: 201 })
}

export async function DELETE(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()
  const raw = new URL(request.url).searchParams.get("domain") ?? ""
  const domain = normalizeDomain(raw)
  if (!domain) return NextResponse.json({ error: "Site introuvable." }, { status: 404 })
  // Removing a site brings its plumes out in clear: with a code, only inside
  // a window (lib/nsfw-lock.ts). Adding one is always allowed.
  if (!(await mayLoosen(user.id))) return NextResponse.json(PIN_REQUIRED, { status: 403 })
  const db = await getDB()
  await db.getRepository(NsfwSiteEntity).delete({ userId: user.id, domain })
  forgetWallPlaylist(user.id)
  return NextResponse.json({ sites: await listSensitiveSites(user.id) })
}
