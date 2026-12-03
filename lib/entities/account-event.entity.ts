import { EntitySchema } from "typeorm"

/**
 * The accounts journal: a password changed by its owner, or reset by an
 * administrator (lib/password-reset.ts). Never the password, nor where the
 * request came from. Kept when the account goes: the handle is copied.
 */
export type AccountEventKind = "password_changed" | "password_reset"

export interface AccountEvent {
  id: string
  /** The account concerned; null once deleted. */
  userId?: string | null
  username: string
  /** Who did it: the account itself, or the administrator. */
  actorId?: string | null
  kind: AccountEventKind
  createdAt: Date
}

export const AccountEventEntity = new EntitySchema<AccountEvent>({
  name: "AccountEvent",
  tableName: "account_events",
  columns: {
    id: { type: "uuid", primary: true, generated: "uuid" },
    userId: { type: "uuid", nullable: true },
    username: { type: "varchar", length: 32 },
    actorId: { type: "uuid", nullable: true },
    kind: { type: "varchar", length: 30 },
    createdAt: { type: "timestamp", createDate: true },
  },
})
