import { DataSource, type DataSourceOptions } from "typeorm"
import { BookmarkEntity } from "./entities/bookmark.entity"
import { TagEntity } from "./entities/tag.entity"
import { CollectionEntity } from "./entities/collection.entity"
import { SettingEntity } from "./entities/setting.entity"
import { SnapshotEntity } from "./entities/snapshot.entity"
import { LensEntity } from "./entities/lens.entity"
import { WallProgramEntity } from "./entities/wall-program.entity"
import { ListEntity, ListItemEntity } from "./entities/list.entity"
import { UserEntity } from "./entities/user.entity"
import { BookmarkShareEntity, FriendshipEntity, ListShareEntity } from "./entities/social.entity"
import { NotificationEntity } from "./entities/notification.entity"
import { StripeEventEntity } from "./entities/stripe-event.entity"
import { BlockEntity, ModerationActionEntity, ReportEntity } from "./entities/moderation.entity"
import { AccountEventEntity } from "./entities/account-event.entity"
import { NsfwSiteEntity } from "./entities/nsfw-site.entity"
import { NsfwGrantEntity } from "./entities/nsfw-grant.entity"
import { migrations } from "./migrations"

type PostgresConnectionOptions = Extract<DataSourceOptions, { type: "postgres" }>

/**
 * The schema is changed by migrations only (lib/migrations), never by
 * `synchronize`. Synchronize compared entities to the database at every start
 * and dropped any column an entity no longer declared, with its data.
 *
 * Pending migrations run when the app first connects (`migrationsRun`), so a
 * deployment needs no extra step. Shared with scripts/data-source.ts, which
 * the TypeORM CLI uses to generate new migrations.
 */
export const dataSourceOptions: PostgresConnectionOptions = {
  type: "postgres",
  url: process.env.DATABASE_URL,
  synchronize: false,
  migrations,
  migrationsRun: true,
  // Each migration in its own transaction: one that fails rolls back alone
  // and leaves the ones before it applied.
  migrationsTransactionMode: "each",
  logging: ["error", "migration"],
  entities: [
    BookmarkEntity,
    TagEntity,
    CollectionEntity,
    SettingEntity,
    SnapshotEntity,
    LensEntity,
    WallProgramEntity,
    ListEntity,
    ListItemEntity,
    UserEntity,
    FriendshipEntity,
    ListShareEntity,
    NotificationEntity,
    BookmarkShareEntity,
    StripeEventEntity,
    BlockEntity,
    ReportEntity,
    ModerationActionEntity,
    AccountEventEntity,
    NsfwSiteEntity,
    NsfwGrantEntity,
  ],
  extra: {
    max: 10,
    min: 2,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  },
}

function createDataSource() {
  return new DataSource(dataSourceOptions)
}

declare global {
   
  var _db: DataSource | undefined
   
  var _dbInitPromise: Promise<DataSource> | undefined
}

export async function getDB(): Promise<DataSource> {
  if (!global._db) {
    global._db = createDataSource()
  }
  if (global._db.isInitialized) return global._db

  if (!global._dbInitPromise) {
    global._dbInitPromise = global._db
      .initialize()
      .then(() => {
        global._dbInitPromise = undefined
        return global._db!
      })
      .catch((err) => {
        global._dbInitPromise = undefined
        throw err
      })
  }

  return global._dbInitPromise
}
