import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { TagEntity } from "@/lib/entities/tag.entity"
import { isAdult } from "@/lib/accounts"
import { resolveLens } from "@/lib/lenses"
import { listSensitiveSites } from "@/lib/nsfw"
import { getSettings, setSettings, type AppSettings } from "@/lib/settings"
import { isSafeWallpaper } from "@/lib/storage"
import { forgetWallPlaylist } from "@/lib/wall"
import { In, Not } from "typeorm"
import { NextResponse } from "next/server"

export interface SettingsPayload extends AppSettings {
  /** Names of every tag flagged NSFW — derived from tags.nsfw, not stored here. */
  nsfwTags: string[]
  /** Ids of every collection flagged NSFW — derived from collections.nsfw. */
  nsfwCollections: string[]
  /** The account's sensitive sites, ASCII (lib/nsfw-sites.ts): clients match links against them locally. */
  nsfwSites: string[]
  /** Set when a lens is forcing the gate, so the UI can explain the locked toggle. */
  nsfwLockedBy: { lens: string; mode: "show" | "hide" } | null
  /** The lens in effect now, chosen or scheduled: the app applies its theme and shows it on the home screen. */
  activeLens: { id: string; name: string; icon: string | null; theme: string | null; sort: string } | null
}

async function readState(userId: string): Promise<SettingsPayload> {
  const db = await getDB()
  // One scope for this read, so the lens shares the settings it needs. Built
  // here, after any write of the request, so nothing stale is reused.
  const scope = new URLSearchParams()
  const [settings, nsfwTags, nsfwCollections, lens, sites] = await Promise.all([
    getSettings(userId, scope),
    db.getRepository(TagEntity).find({ where: { userId, nsfw: true }, order: { name: "ASC" } }),
    db.getRepository(CollectionEntity).find({ where: { userId, nsfw: true }, order: { name: "ASC" } }),
    resolveLens(userId, scope),
    listSensitiveSites(userId),
  ])

  // A lens can force the gate on a schedule. Report the *effective* value so the
  // client filters correctly, and name what's overriding it so the toggle can say
  // so instead of appearing broken.
  const override = lens?.nsfwOverride === "show" || lens?.nsfwOverride === "hide"
    ? lens.nsfwOverride
    : null

  return {
    ...settings,
    nsfwEnabled: (await isAdult(userId)) && (override ? override === "show" : settings.nsfwEnabled),
    nsfwTags: nsfwTags.map((t) => t.name),
    nsfwCollections: nsfwCollections.map((c) => c.id),
    nsfwSites: sites.map((s) => s.domain),
    nsfwLockedBy: override ? { lens: lens!.name, mode: override } : null,
    activeLens: lens ? { id: lens.id, name: lens.name, icon: lens.icon ?? null, theme: lens.theme ?? null, sort: lens.sort } : null,
  }
}

export async function GET() {
  const user = await currentUser()
  if (!user) return unauthorized()

  return NextResponse.json(await readState(user.id))
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function PATCH(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const body = await request.json()

  const patch: Partial<AppSettings> = {}
  // Showing sensitive content needs the 18+ notice answered first.
  if (typeof body.nsfwEnabled === "boolean") patch.nsfwEnabled = body.nsfwEnabled && (await isAdult(user.id))
  // The login wallpaper is the server's, seen before anyone signs in.
  // Only an image from our own storage: anything else would be shown, unchecked, to every visitor.
  if (user.role === "admin" && (typeof body.loginBackground === "string" || body.loginBackground === null)) {
    if (body.loginBackground !== null && !(await isSafeWallpaper(body.loginBackground))) {
      return NextResponse.json({ error: "Cette image n'est pas dans ton stockage : envoie-la d'abord." }, { status: 400 })
    }
    patch.loginBackground = body.loginBackground
  }
  if (typeof body.nsfwSuggest === "boolean") patch.nsfwSuggest = body.nsfwSuggest
  if (typeof body.wallCollectionId === "string" || body.wallCollectionId === null) {
    patch.wallCollectionId = body.wallCollectionId || null
  }
  if (Object.keys(patch).length > 0) await setSettings(user.id, patch)

  const names: string[] | null = Array.isArray(body.nsfwTags)
    ? body.nsfwTags.filter((n: unknown): n is string => typeof n === "string" && n.length > 0)
    : null
  const ids: string[] | null = Array.isArray(body.nsfwCollections)
    ? body.nsfwCollections.filter((n: unknown): n is string => typeof n === "string" && UUID.test(n))
    : null

  if (names || ids) {
    // One transaction, and flag before clearing: the columns must never pass
    // through a state where a sensitive tag or collection is unmarked. Cleared
    // then re-flagged in two statements, they did, for every reader (the grid,
    // the widgets, the wall) between the two.
    const db = await getDB()
    await db.transaction(async (m) => {
      if (names) {
        const repo = m.getRepository(TagEntity)
        if (names.length > 0) await repo.update({ userId: user.id, name: In(names) }, { nsfw: true })
        await repo.update(
          names.length > 0 ? { userId: user.id, nsfw: true, name: Not(In(names)) } : { userId: user.id, nsfw: true },
          { nsfw: false }
        )
      }
      if (ids) {
        const repo = m.getRepository(CollectionEntity)
        if (ids.length > 0) await repo.update({ userId: user.id, id: In(ids) }, { nsfw: true })
        await repo.update(
          ids.length > 0 ? { userId: user.id, nsfw: true, id: Not(In(ids)) } : { userId: user.id, nsfw: true },
          { nsfw: false }
        )
      }
    })
    // The wall's cached playlist depends on these flags.
    forgetWallPlaylist(user.id)
  }

  return NextResponse.json(await readState(user.id))
}

