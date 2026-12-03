/**
 * Starting points for a new lens, as in the phone app
 * (mobile/src/lib/lensPresets.ts): each fills the form with sensible
 * values that stay editable before « Créer ». Days follow Date.getDay():
 * 0 is Sunday. Sensitive tags and collections are read from the account,
 * never hard-coded.
 */
export interface LensPresetDraft {
  includeTags?: string[]
  excludeTags?: string[]
  includeCollections?: string[]
  excludeCollections?: string[]
  startHour?: number | null
  endHour?: number | null
  days?: number[]
  nsfwOverride?: string | null
  sort?: string
  theme?: string | null
}
interface Ctx {
  tags: { name: string; nsfw?: boolean }[]
  collections: { id: string; nsfw?: boolean }[]
}
export interface LensPreset {
  key: string
  name: string
  icon: string
  hint: string
  build: (ctx: Ctx) => LensPresetDraft
}

const sensitive = ({ tags, collections }: Ctx) => ({
  excludeTags: tags.filter((t) => t.nsfw).map((t) => t.name),
  excludeCollections: collections.filter((c) => c.nsfw).map((c) => c.id),
})

export const LENS_PRESETS: LensPreset[] = [
  { key: "travail", name: "Travail", icon: "💼", hint: "Du lundi au vendredi, 9 h à 18 h. Rien de sensible.", build: (c) => ({ days: [1, 2, 3, 4, 5], startHour: 9, endHour: 18, nsfwOverride: "hide", ...sensitive(c) }) },
  { key: "public", name: "En public", icon: "lucide:eye-off", hint: "À activer à la main pour montrer ton écran. Rien de sensible.", build: (c) => ({ nsfwOverride: "hide", ...sensitive(c) }) },
  { key: "soiree", name: "Soirée", icon: "lucide:moon", hint: "Tous les jours, 19 h à 23 h, en thème sombre.", build: () => ({ startHour: 19, endHour: 23, days: [], theme: "dark" }) },
  { key: "nuit", name: "Nuit", icon: "lucide:moon-star", hint: "De 23 h à 7 h, thème sombre, rien de sensible.", build: (c) => ({ startHour: 23, endHour: 7, days: [], theme: "dark", nsfwOverride: "hide", ...sensitive(c) }) },
  { key: "weekend", name: "Week-end", icon: "🌿", hint: "Samedi et dimanche, 8 h à 22 h, en thème clair.", build: () => ({ days: [6, 0], startHour: 8, endHour: 22, theme: "light" }) },
  { key: "alphabetique", name: "Classement", icon: "lucide:arrow-down-a-z", hint: "Tout, trié par titre de A à Z.", build: () => ({ sort: "title" }) },
]
