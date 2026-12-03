import { EntitySchema } from "typeorm"

/**
 * A sensitive site of one account: every plume whose link is on `domain`,
 * or one of its subdomains, is sensitive (lib/nsfw.ts, lib/nsfw-sites.ts).
 */
export interface NsfwSite {
  id: string
  userId: string
  /** ASCII form, lower case, without « www. »: « onlyfans.com », « xn--bcher-kva.example ». */
  domain: string
  /** The same name as read: « bücher.example ». Equal to `domain` for an ASCII name. */
  unicode: string
  createdAt: Date
}

export const NsfwSiteEntity = new EntitySchema<NsfwSite>({
  name: "NsfwSite",
  tableName: "nsfw_sites",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    userId: { type: "uuid" },
    domain: { type: "varchar", length: 253 },
    unicode: { type: "varchar", length: 253 },
    createdAt: { type: "timestamp", createDate: true },
  },
  indices: [{ name: "UQ_nsfw_sites_user_domain", columns: ["userId", "domain"], unique: true }],
})
