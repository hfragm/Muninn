import { EntitySchema } from "typeorm"

/**
 * Single-row-per-key store for app-level preferences that must outlive the
 * browser (NSFW master switch, login wallpaper, ...). Personal settings are
 * keyed « <userId>:<key> » (see lib/settings.ts), server-wide ones by name.
 */
export interface Setting {
  key: string
  value: unknown
  updatedAt: Date
}

export const SettingEntity = new EntitySchema<Setting>({
  name: "Setting",
  tableName: "settings",
  columns: {
    key: { type: "varchar", length: 100, primary: true },
    value: { type: "jsonb", nullable: true },
    updatedAt: { type: "timestamp", updateDate: true },
  },
})
