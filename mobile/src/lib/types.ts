/** Shapes returned by the Muninn web API. Kept in step with lib/entities/* there. */

export interface Tag {
  id: string
  name: string
  color: string
  nsfw?: boolean
  bookmarkCount?: number
}

export interface Collection {
  id: string
  name: string
  icon?: string | null
  nsfw?: boolean
  /** Who sees it: only me, friends, or every account. */
  visibility?: "private" | "friends" | "public"
  bookmarkCount?: number
  coverImage?: string | null
  /** Up to three newest images, for the folder view. Absent on older servers. */
  previewImages?: string[]
  /** Which preview images are sensitive (blurred in « Voilé »). */
  previewNsfw?: boolean[]
  coverNsfw?: boolean
  /** A sensitive collection in « Voilé »: the server sent « Collection voilée » for its name. */
  veiled?: boolean
  lastAddedAt?: string | null
}

export interface Bookmark {
  id: string
  /** Someone else's plume met in a shared list: read only, and whose it is. */
  readOnly?: boolean
  owner?: PublicUser | null
  /** Kept out of « Reçues »: the friend it came from. */
  keptFrom?: PublicUser | null
  /**
   * Marked sensitive on its own (« Sensible ») for my plumes; for someone
   * else's, sensitive, told by the server when the tags that make it so aren't sent.
   */
  nsfw?: boolean
  /** Sensitive for any reason (mark, tag, collection, site), flagged by the server in « Visible ». */
  sensitive?: boolean
  /**
   * Redacted by the server (« Voilé »): a placeholder titled « Contenu voilé »,
   * its image the blurred /api/veil stand-in. The real plume is fetched on reveal.
   */
  veiled?: boolean
  url?: string | null
  title: string
  description?: string | null
  notes?: string | null
  image?: string | null
  /** For a video: its /media/... path; `image` is then the poster frame. */
  video?: string | null
  /** Where it was taken, when kept (photos from the camera session). */
  latitude?: number | null
  longitude?: number | null
  place?: string | null
  favicon?: string | null
  /** Chosen by its owner: emoji, « lucide:… », « iconoir:… » or « openmoji:… ». */
  icon?: string | null
  type: string
  /**
   * Size of `image` in pixels, recorded by the server when it was saved (or
   * measured later). Null: not measured yet; 0×0: unreadable.
   */
  imageWidth?: number | null
  imageHeight?: number | null
  dominantColor?: string | null
  colorHue?: number | null
  colorSat?: number | null
  openCount?: number
  lastOpenedAt?: string | null
  createdAt: string
  updatedAt?: string
  tags: Tag[]
  collections?: Collection[]
  /** Hamming distance, only on `?similar=` results. */
  similarity?: number
}

/** A lens: a saved way of looking at the library (same fields as the website). */
export interface Lens {
  id: string
  name: string
  icon?: string | null
  includeTags?: string[]
  excludeTags?: string[]
  includeCollections?: string[]
  excludeCollections?: string[]
  startHour?: number | null
  endHour?: number | null
  days?: number[]
  nsfwOverride?: "show" | "hide" | null
  sort?: "createdAt" | "title"
  theme?: "light" | "dark" | null
  /** From the list route: the hours and days, in words. */
  scheduleLabel?: string
}

export interface Settings {
  nsfwEnabled: boolean
  nsfwTags: string[]
  nsfwCollections: string[]
  nsfwLockedBy: { lens: string; mode: "show" | "hide" } | null
  /** The account's sensitive sites, ASCII (lib/nsfwSites.ts). Absent on older servers. */
  nsfwSites?: string[]
  /** Offer « Marquer comme sensible ? » on known adult sites. */
  nsfwSuggest?: boolean
  /** Minutes of inactivity before « Visible » closes on the server; 0: never. */
  nsfwTimeout?: number
  /** The code and the timeout guarding « Visible », and this phone's window. Absent on older servers. */
  nsfwLock?: NsfwLock
  /** Sent once by the PATCH that opened a window: the token to send as X-Muninn-Nsfw. */
  grant?: string
  /** The lens in effect now (chosen or scheduled). Absent on older servers. */
  activeLens?: { id: string; name: string; icon: string | null; theme: string | null; sort: string } | null
}

export interface Meta {
  title?: string
  description?: string
  image?: string
  favicon?: string
  type?: string
}

/** A checklist (À acheter, À cuisiner…), with its counts. */
export interface List {
  id: string
  name: string
  icon?: string | null
  /** Chosen background tone of the icon (a TONES key). */
  color?: string | null
  /** What "done" is called here: "Acheté", "Cuisiné"… */
  doneLabel: string
  position: number
  todo: number
  doneCount: number
  /** Only when asked about one bookmark (?bookmark=): is it in this list, and done? */
  contains?: boolean
  done?: boolean
  /** Mine (owner), or shared with me by a friend to read or to edit. */
  role?: "owner" | "edit" | "read"
  /** Whose list it is, when it isn't mine. */
  owner?: PublicUser | null
  /** How many friends one of my lists is open to. */
  sharedWith?: number
  /** Who sees it on my profile, read only. */
  visibility?: "private" | "friends" | "public"
}

/** Someone else's account, as it shows: handle, name, photo. */
export interface PublicUser {
  id: string
  username: string
  displayName: string | null
  avatar: string | null
}

/** A bookmark as an entry of a list. */
export type ListEntry = Bookmark & { done: boolean; doneAt: string | null; addedAt: string }

/** The server's lock on « Visible » (lib/nsfw-lock.ts on the server). */
export interface NsfwLock {
  pin: boolean
  timeout: number
  unlocked: boolean
  expiresAt: string | null
}
