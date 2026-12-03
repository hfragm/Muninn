import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { CollectionEntity } from "@/lib/entities/collection.entity"
import { TagEntity } from "@/lib/entities/tag.entity"
import { isAdult } from "@/lib/accounts"
import { resolveLens } from "@/lib/lenses"
import { listSensitiveSites } from "@/lib/nsfw"
import {
  closeAllGrants,
  currentGrant,
  grantCookie,
  GRANT_COOKIE,
  isBearer,
  isProtected,
  lockState,
  mayLoosen,
  openGrant,
  protectionOf,
  TIMEOUTS,
  touchGrant,
  verifyPin,
  type LockState,
} from "@/lib/nsfw-lock"
import type { NsfwGrant } from "@/lib/entities/nsfw-grant.entity"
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
  /** The code and the timeout guarding « Visible », and this device's window (lib/nsfw-lock.ts). */
  nsfwLock: LockState
  /** « Visible » chosen, but this device's window is closed: the code (or a new switch) opens it again. */
  nsfwExpired: boolean
}

/**
 * `grant`: the window this request just opened (null: just closed every
 * window), which the request's own cookie does not carry yet.
 */
async function readState(userId: string, grant?: NsfwGrant | null): Promise<SettingsPayload> {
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

  // « Visible » is effective only where the lock lets it through: the
  // stored setting (or a lens) asks for it, the window must be open.
  const lock = await lockState(userId, scope, grant)
  const wants = (await isAdult(userId)) && (override ? override === "show" : settings.nsfwEnabled)
  const open = !isProtected(lock) || lock.unlocked

  return {
    ...settings,
    nsfwEnabled: wants && open,
    nsfwLock: lock,
    nsfwExpired: wants && !open,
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
  // A window this request opens (« Visible » with the code), or closes.
  let opened: { token: string; grant: NsfwGrant } | null = null
  let closedAll = false

  const names: string[] | null = Array.isArray(body.nsfwTags)
    ? body.nsfwTags.filter((n: unknown): n is string => typeof n === "string" && n.length > 0)
    : null
  const ids: string[] | null = Array.isArray(body.nsfwCollections)
    ? body.nsfwCollections.filter((n: unknown): n is string => typeof n === "string" && UUID.test(n))
    : null

  // Loosening the gate (unmarking a tag or a collection, a longer timeout) is
  // for someone who may see what it hides: with a code, inside a window.
  // Checked before anything is written.
  const protection = await protectionOf(user.id)
  const timeout = typeof body.nsfwTimeout === "number" && TIMEOUTS.includes(body.nsfwTimeout as never) ? (body.nsfwTimeout as number) : null
  const db = await getDB()
  const unmarksTag = names ? (await db.getRepository(TagEntity).find({ where: { userId: user.id, nsfw: true }, select: { name: true } })).some((t) => !names.includes(t.name)) : false
  const unmarksCollection = ids ? (await db.getRepository(CollectionEntity).find({ where: { userId: user.id, nsfw: true }, select: { id: true } })).some((c) => !ids.includes(c.id)) : false
  const longerTimeout = timeout !== null && protection.timeout > 0 && (timeout === 0 || timeout > protection.timeout)
  if ((unmarksTag || unmarksCollection || longerTimeout) && !(await mayLoosen(user.id))) {
    return NextResponse.json({ error: "Code requis pour retirer une protection.", pinRequired: true }, { status: 403 })
  }
  if (timeout !== null) patch.nsfwTimeout = timeout

  // Showing sensitive content needs the 18+ notice answered first, and, on an
  // account with a code or a timeout, a window (lib/nsfw-lock.ts): the code
  // opens one, a timeout alone opens one at the switch.
  if (body.nsfwEnabled === true && (await isAdult(user.id))) {
    const lock = { ...protection, ...(timeout !== null ? { timeout } : {}) }
    if (isProtected(lock)) {
      const existing = await currentGrant(user.id)
      if (existing) await touchGrant(existing)
      else {
        if (lock.pin) {
          if (typeof body.pin !== "string" || !body.pin) {
            return NextResponse.json({ error: "Entre ton code pour afficher le contenu sensible.", pinRequired: true }, { status: 403 })
          }
          const check = await verifyPin(user.id, body.pin)
          if (!check.ok) return NextResponse.json({ error: check.error, pinRequired: true, waitMs: check.waitMs, remaining: check.remaining }, { status: 403 })
        }
        opened = await openGrant(user.id)
      }
    }
    patch.nsfwEnabled = true
  } else if (typeof body.nsfwEnabled === "boolean") {
    // « Masqué », or a panic: hidden everywhere, every window closed.
    patch.nsfwEnabled = false
    await closeAllGrants(user.id)
    closedAll = true
  }
  // The login wallpaper is the server's, seen before anyone signs in.
  // Only an image from our own storage: anything else would be shown, unchecked, to every visitor.
  if (user.role === "admin" && (typeof body.loginBackground === "string" || body.loginBackground === null)) {
    if (body.loginBackground !== null && !(await isSafeWallpaper(body.loginBackground))) {
      return NextResponse.json({ error: "Cette image n'est pas dans ton stockage : envoie-la d'abord." }, { status: 400 })
    }
    patch.loginBackground = body.loginBackground
  }
  if (typeof body.nsfwSuggest === "boolean") patch.nsfwSuggest = body.nsfwSuggest
  // Échap ×3 and the stealth mode (components/StealthGuard.tsx).
  if (typeof body.nsfwEscape === "boolean") patch.nsfwEscape = body.nsfwEscape
  if (body.nsfwPanicPage === "home" || body.nsfwPanicPage === "neutral") patch.nsfwPanicPage = body.nsfwPanicPage
  if (typeof body.nsfwStealth === "boolean") patch.nsfwStealth = body.nsfwStealth
  if (typeof body.nsfwNeutralUrl === "string") {
    // An address the tab is sent to: http or https only, never javascript: or data:.
    let ok = false
    try {
      const u = new URL(body.nsfwNeutralUrl.trim())
      ok = (u.protocol === "https:" || u.protocol === "http:") && body.nsfwNeutralUrl.length <= 500
    } catch {}
    if (!ok) return NextResponse.json({ error: "Adresse invalide : elle doit commencer par https://." }, { status: 400 })
    patch.nsfwNeutralUrl = body.nsfwNeutralUrl.trim()
  }
  if (typeof body.wallCollectionId === "string" || body.wallCollectionId === null) {
    patch.wallCollectionId = body.wallCollectionId || null
  }
  if (Object.keys(patch).length > 0) await setSettings(user.id, patch)

  if (names || ids) {
    // One transaction, and flag before clearing: the columns must never pass
    // through a state where a sensitive tag or collection is unmarked. Cleared
    // then re-flagged in two statements, they did, for every reader (the grid,
    // the widgets, the wall) between the two.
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

  const state = await readState(user.id, opened ? opened.grant : closedAll ? null : undefined)
  // The phone keeps the token in memory and sends it as a header; the web
  // gets it as an httpOnly cookie its scripts never see.
  const res = NextResponse.json(opened && isBearer(request) ? { ...state, grant: opened.token } : state)
  if (opened && !isBearer(request)) res.cookies.set(grantCookie(request, opened.token))
  if (closedAll && !isBearer(request)) res.cookies.delete(GRANT_COOKIE)
  return res
}

