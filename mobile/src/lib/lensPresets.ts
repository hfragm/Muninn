import type { Collection, Lens, Tag } from "./types"

type Draft = Required<Omit<Lens, "id" | "scheduleLabel">>

export interface LensPreset {
  key: string
  name: string
  icon: string
  /** One line under the chips: what the model sets, in plain words. */
  hint: string
  build: (ctx: { tags: Tag[]; collections: Collection[] }) => Partial<Draft>
}

/** My tags and collections marked sensitive, by the keys a lens stores (tag names, collection ids). */
const sensitive = ({ tags, collections }: { tags: Tag[]; collections: Collection[] }) => ({
  excludeTags: tags.filter((t) => t.nsfw).map((t) => t.name),
  excludeCollections: collections.filter((c) => c.nsfw).map((c) => c.id),
})

/**
 * Starting points for a new lens: each fills the form with sensible values
 * that stay editable before « Créer ». Same list as the website
 * (lib/lens-presets.ts). Days follow Date.getDay(): 0 is Sunday.
 */
export const LENS_PRESETS: LensPreset[] = [
  {
    key: "travail",
    name: "Travail",
    icon: "💼",
    hint: "Du lundi au vendredi, 9 h à 18 h. Rien de sensible.",
    build: (ctx) => ({ days: [1, 2, 3, 4, 5], startHour: 9, endHour: 18, nsfwOverride: "hide", ...sensitive(ctx) }),
  },
  {
    key: "public",
    name: "En public",
    icon: "lucide:eye-off",
    hint: "À activer à la main pour montrer ton écran. Rien de sensible.",
    build: (ctx) => ({ nsfwOverride: "hide", ...sensitive(ctx) }),
  },
  {
    key: "soiree",
    name: "Soirée",
    icon: "lucide:moon",
    hint: "Tous les jours, 19 h à 23 h, en thème sombre.",
    build: () => ({ startHour: 19, endHour: 23, days: [], theme: "dark" }),
  },
  {
    key: "nuit",
    name: "Nuit",
    icon: "lucide:moon-star",
    hint: "De 23 h à 7 h, thème sombre, rien de sensible.",
    build: (ctx) => ({ startHour: 23, endHour: 7, days: [], theme: "dark", nsfwOverride: "hide", ...sensitive(ctx) }),
  },
  {
    key: "weekend",
    name: "Week-end",
    icon: "🌿",
    hint: "Samedi et dimanche, 8 h à 22 h, en thème clair.",
    build: () => ({ days: [6, 0], startHour: 8, endHour: 22, theme: "light" }),
  },
  {
    key: "alphabetique",
    name: "Classement",
    icon: "lucide:arrow-down-a-z",
    hint: "Tout, trié par titre de A à Z.",
    build: () => ({ sort: "title" }),
  },
]
