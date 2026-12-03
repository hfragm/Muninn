import { getDB } from "./db"
import { BookmarkEntity, type Bookmark } from "./entities/bookmark.entity"
import { WallProgramEntity, type WallProgram } from "./entities/wall-program.entity"
import { excludeNsfw } from "./nsfw"
import {
  applyRelationFilter,
  describeSchedule,
  isScheduledNow,
  parseNames,
  parseSchedule,
} from "./schedule"
import { getSetting } from "./settings"

/**
 * Programme resolution and playlist building for the ambient wall.
 *
 * Everything here is decided server-side. The display is a screen on a wall — it
 * gets a finished playlist, never the rules and never the raw library, so a bug
 * or a stale client cannot put something on it that a programme excluded.
 *
 * Window and relation-filter mechanics come from lib/schedule.ts, shared with
 * lenses.
 */

export function isProgramScheduledNow(p: WallProgram, now: Date): boolean {
  // Unlike a lens, a programme can be switched off without being deleted.
  return p.enabled && isScheduledNow(p, now)
}

/** Human-readable window; "par défaut" for the fallback programme. */
export const describeWallSchedule = (p: WallProgram) => describeSchedule(p) ?? "par défaut"

/**
 * The programme in force.
 *
 * A scheduled programme whose window contains `now` wins, lowest `position`
 * first. Otherwise the first enabled programme with no window acts as the
 * fallback, so a screen is never left blank between slots.
 */
export async function resolveWallProgram(userId: string, now: Date = new Date()): Promise<WallProgram | null> {
  const db = await getDB()
  const programs = await db
    .getRepository(WallProgramEntity)
    .find({ where: { userId }, order: { position: "ASC", name: "ASC" } })

  const scheduled = programs.find((p) => isProgramScheduledNow(p, now))
  if (scheduled) return scheduled

  return programs.find((p) => p.enabled && p.startHour == null) ?? null
}

/** Upper bound on a playlist. See buildPlaylist. */
export const MAX_PLAYLIST = 500

export interface WallSlide {
  id: string
  image: string
  title: string
}

/**
 * How long a built playlist is reused: a minute.
 *
 * Every display polls /api/wall/current once a minute, forever, and each poll
 * rebuilt the playlist: a 500-row query with the NSFW gate and up to three
 * relation filters. The cache is per account (one entry each, never shared),
 * and its key holds everything the playlist is computed from apart from the
 * library itself: the programme's id and updatedAt (so a scheduled switch or
 * an edit applies at the next poll), the legacy wall collection, and whether
 * the account may be shown NSFW at all (the 18+ notice).
 *
 * What can be up to a minute late:
 *   - A plume added, deleted, retagged or moved: at most one TTL.
 *   - NSFW flags: not late. Flagging or unflagging a tag or a collection,
 *     whether from its own route or from the settings, drops the account's
 *     playlist (`forgetWallPlaylist`), as do edits and deletions of a plume.
 * The displays themselves keep the playlist they hold until the programme
 * changes (see app/(app)/wall/page.tsx), so a minute here does not lengthen
 * what a screen already showing shows.
 *
 * With a single display polling every 60 s, a 60 s TTL rarely hits; it pays
 * off with several screens on one account, reloads, and the web and phone
 * walls open together. A longer TTL would raise the hit rate and the delay.
 */
const PLAYLIST_TTL_MS = 60_000

const playlists = new Map<string, { key: string; builtAt: number; slides: WallSlide[] }>()

/** Drop an account's cached playlist: something it is computed from changed. */
export function forgetWallPlaylist(userId: string) {
  playlists.delete(userId)
}

/**
 * Build the playlist for a programme.
 *
 * When `program` is null this falls back to the whole library with NSFW hidden —
 * the safe default for an unconfigured display.
 */
export async function buildPlaylist(userId: string, program: WallProgram | null): Promise<WallSlide[]> {
  // Legacy single-collection setting still applies when no programme exists.
  const legacyCollection = program ? null : await getSetting(userId, "wallCollectionId")

  // Note what is NOT here: the app's nsfwEnabled setting. A wall follows its own
  // programme, never the switch on someone's laptop.
  // The lock still applies (lib/nsfw-lock.ts): with a code or a timeout, a
  // programme showing NSFW shows it only to a screen holding an open window.
  const { isAdult } = await import("./accounts")
  const { showAllowed } = await import("./nsfw-lock")
  const showNsfw = program?.nsfwMode === "show" && (await isAdult(userId)) && (await showAllowed(userId))

  const key = [program?.id ?? "-", program ? new Date(program.updatedAt).getTime() : "-", legacyCollection ?? "-", showNsfw].join("|")
  const now = Date.now()
  const hit = playlists.get(userId)
  // The cached array itself is returned: callers only serialise it.
  if (hit && hit.key === key && now - hit.builtAt < PLAYLIST_TTL_MS) return hit.slides

  const slides = await computePlaylist(userId, program, legacyCollection, showNsfw)

  // One entry per account; sweep the expired ones so accounts that stopped
  // polling don't stay in memory.
  for (const [id, entry] of playlists) if (now - entry.builtAt >= PLAYLIST_TTL_MS) playlists.delete(id)
  playlists.set(userId, { key, builtAt: now, slides })
  return slides
}

async function computePlaylist(
  userId: string,
  program: WallProgram | null,
  legacyCollection: string | null,
  showNsfw: boolean
): Promise<WallSlide[]> {
  const db = await getDB()
  const qb = db
    .getRepository(BookmarkEntity)
    .createQueryBuilder("b")
    .where("b.userId = :userId", { userId })
    .andWhere("b.image IS NOT NULL AND b.image != ''")

  applyRelationFilter(qb, "b", {
    relation: "collections", column: "id", key: "wallCol",
    values: program
      ? (program.includeCollections ?? [])
      : legacyCollection
        ? [legacyCollection]
        : [],
  })
  applyRelationFilter(qb, "b", {
    relation: "tags", column: "name", key: "wallIncTag",
    values: program?.includeTags ?? [],
    matchAll: program?.tagMatch === "all",
  })
  applyRelationFilter(qb, "b", {
    relation: "tags", column: "name", key: "wallExcTag", negate: true,
    values: program?.excludeTags ?? [],
  })

  if (!showNsfw) excludeNsfw(qb, "b")

  // The playlist is held in the display's memory and shuffled there, so it is
  // capped. A wall cycling 500 images at 20s already runs for nearly three hours
  // before repeating; sending tens of thousands would only cost memory.
  const rows = await qb.orderBy("b.createdAt", "ASC").take(MAX_PLAYLIST).getMany()

  return rows
    .filter((b: Bookmark) => !!b.image)
    .map((b: Bookmark) => ({ id: b.id, image: b.image!, title: b.title }))
}

/** Validate and normalise a programme payload from a request body. */
export function parseWallProgramInput(body: Record<string, unknown>) {
  const slide =
    typeof body.slideSeconds === "number" && Number.isFinite(body.slideSeconds)
      ? Math.min(3600, Math.max(3, Math.floor(body.slideSeconds)))
      : 20

  return {
    name: typeof body.name === "string" ? body.name.trim().slice(0, 60) : "",
    enabled: body.enabled !== false,
    includeCollections: parseNames(body.includeCollections),
    includeTags: parseNames(body.includeTags),
    tagMatch: body.tagMatch === "all" ? "all" : "any",
    excludeTags: parseNames(body.excludeTags),
    // Anything that isn't an explicit "show" hides. An unrecognised value must
    // never fail open on a screen other people can see.
    nsfwMode: body.nsfwMode === "show" ? "show" : "hide",
    slideSeconds: slide,
    shuffle: body.shuffle !== false,
    ...parseSchedule(body),
    position: typeof body.position === "number" && Number.isFinite(body.position) ? body.position : 0,
  }
}
