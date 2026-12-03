import { EntitySchema } from "typeorm"

/**
 * An open « Visible » window on one device (lib/nsfw-lock.ts). The device
 * holds the token; only its SHA-256 is kept here.
 */
export interface NsfwGrant {
  id: string
  userId: string
  tokenHash: string
  /** The sign-in it belongs to (ms), as the session or the phone token carries it. */
  authAt?: string | null
  createdAt: Date
  /** Last sign of life: the inactivity timeout counts from here. */
  lastActiveAt: Date
}

export const NsfwGrantEntity = new EntitySchema<NsfwGrant>({
  name: "NsfwGrant",
  tableName: "nsfw_grants",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    userId: { type: "uuid" },
    tokenHash: { type: "varchar", length: 64, unique: true },
    // bigint comes back from pg as a string.
    authAt: { type: "bigint", nullable: true },
    createdAt: { type: "timestamp", createDate: true },
    lastActiveAt: { type: "timestamp", default: () => "now()" },
  },
  indices: [{ name: "IDX_nsfw_grants_user", columns: ["userId"] }],
})
