/**
 * French labels for the plume types the server stores in English ("link",
 * "article", "image", "note", "video"): shown on chips, card badges and a
 * plume's page. An unknown type is shown as it is.
 */
const TYPE_LABEL: Record<string, string> = { link: "Lien", article: "Article", image: "Image", note: "Note", video: "Vidéo" }

export function typeLabel(type: string | null | undefined): string {
  return type ? (TYPE_LABEL[type] ?? type) : ""
}
