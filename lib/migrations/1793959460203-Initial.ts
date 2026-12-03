import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * The schema as it stood when Muninn moved from `synchronize` to migrations.
 * Generated against an empty database by `npm run migration:generate`.
 *
 * Baseline: every database created before that point was built by
 * `synchronize` from these same entities, so it already has this schema. On
 * such a database the migration changes nothing and is only recorded as
 * applied. It creates the schema on a new, empty database.
 */
export class Initial1793959460203 implements MigrationInterface {
    name = 'Initial1793959460203'

    public async up(queryRunner: QueryRunner): Promise<void> {
        if (await queryRunner.hasTable("bookmarks")) return

        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
        await queryRunner.query(`
            CREATE TABLE "bookmarks" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "url" text,
                "title" text NOT NULL,
                "description" text,
                "notes" text,
                "image" text,
                "type" character varying(20) NOT NULL DEFAULT 'link',
                "favicon" text,
                "dominantColor" character varying(7),
                "colorHue" real,
                "colorSat" real,
                "colorLight" real,
                "phash" character varying(16),
                "sourceBookmarkId" uuid,
                "openCount" integer NOT NULL DEFAULT '0',
                "lastOpenedAt" TIMESTAMP,
                "reviewSnoozedUntil" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_7f976ef6cecd37a53bd11685f32" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX "idx_bookmarks_color_hue" ON "bookmarks" ("colorHue")
        `);
        await queryRunner.query(`
            CREATE INDEX "idx_bookmarks_source" ON "bookmarks" ("sourceBookmarkId")
        `);
        await queryRunner.query(`
            CREATE INDEX "idx_bookmarks_created_at" ON "bookmarks" ("createdAt")
        `);
        await queryRunner.query(`
            CREATE TABLE "tags" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying(100) NOT NULL,
                "color" character varying(20) NOT NULL DEFAULT 'green',
                "nsfw" boolean NOT NULL DEFAULT false,
                CONSTRAINT "UQ_d90243459a697eadb8ad56e9092" UNIQUE ("name"),
                CONSTRAINT "PK_e7dc17249a1148a1970748eda99" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "collections" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying(100) NOT NULL,
                "icon" character varying(50),
                "nsfw" boolean NOT NULL DEFAULT false,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_21c00b1ebbd41ba1354242c5c4e" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "settings" (
                "key" character varying(100) NOT NULL,
                "value" jsonb,
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_c8639b7626fa94ba8265628f214" PRIMARY KEY ("key")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "snapshots" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "bookmarkId" uuid NOT NULL,
                "imageUrl" text NOT NULL,
                "phash" character varying(16),
                "distanceFromPrevious" integer,
                "changed" boolean NOT NULL DEFAULT false,
                "height" integer,
                "capturedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_f5661b5fd4224d23e26a631986b" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX "idx_snapshots_bookmark_captured" ON "snapshots" ("bookmarkId", "capturedAt")
        `);
        await queryRunner.query(`
            CREATE TABLE "lenses" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying(60) NOT NULL,
                "icon" character varying(16),
                "includeTags" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "excludeTags" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "includeCollections" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "excludeCollections" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "startHour" integer,
                "endHour" integer,
                "days" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "nsfwOverride" character varying(8),
                "sort" character varying(20) NOT NULL DEFAULT 'createdAt',
                "theme" character varying(10),
                "position" integer NOT NULL DEFAULT '0',
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_9eb8a1578811d39c674b10dea86" UNIQUE ("name"),
                CONSTRAINT "PK_ccb3da9d6e7ed743254242cf0e0" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "wall_programs" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying(60) NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                "includeCollections" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "includeTags" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "tagMatch" character varying(4) NOT NULL DEFAULT 'any',
                "excludeTags" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "nsfwMode" character varying(8) NOT NULL DEFAULT 'hide',
                "slideSeconds" integer NOT NULL DEFAULT '20',
                "shuffle" boolean NOT NULL DEFAULT true,
                "startHour" integer,
                "endHour" integer,
                "days" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "position" integer NOT NULL DEFAULT '0',
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_417a9acfc4bf64f5e09bdc135ae" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "bookmark_tags" (
                "bookmarksId" uuid NOT NULL,
                "tagsId" uuid NOT NULL,
                CONSTRAINT "PK_ec72fe6fd9d54d7b5623020e2f7" PRIMARY KEY ("bookmarksId", "tagsId")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX "IDX_31769b85493471693dd7c67278" ON "bookmark_tags" ("bookmarksId")
        `);
        await queryRunner.query(`
            CREATE INDEX "IDX_094877d294240b270400d31072" ON "bookmark_tags" ("tagsId")
        `);
        await queryRunner.query(`
            CREATE TABLE "bookmark_collections" (
                "bookmarksId" uuid NOT NULL,
                "collectionsId" uuid NOT NULL,
                CONSTRAINT "PK_231350532b9aaed3dfaf6efc124" PRIMARY KEY ("bookmarksId", "collectionsId")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX "IDX_caf82ceb5def35f1ef93540f1c" ON "bookmark_collections" ("bookmarksId")
        `);
        await queryRunner.query(`
            CREATE INDEX "IDX_6348a536f2c3a4bac13aae9178" ON "bookmark_collections" ("collectionsId")
        `);
        await queryRunner.query(`
            ALTER TABLE "snapshots"
            ADD CONSTRAINT "FK_47f35a25e342d92efbb1e0fe5a3" FOREIGN KEY ("bookmarkId") REFERENCES "bookmarks"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "bookmark_tags"
            ADD CONSTRAINT "FK_31769b85493471693dd7c672788" FOREIGN KEY ("bookmarksId") REFERENCES "bookmarks"("id") ON DELETE CASCADE ON UPDATE CASCADE
        `);
        await queryRunner.query(`
            ALTER TABLE "bookmark_tags"
            ADD CONSTRAINT "FK_094877d294240b270400d310720" FOREIGN KEY ("tagsId") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE
        `);
        await queryRunner.query(`
            ALTER TABLE "bookmark_collections"
            ADD CONSTRAINT "FK_caf82ceb5def35f1ef93540f1cb" FOREIGN KEY ("bookmarksId") REFERENCES "bookmarks"("id") ON DELETE CASCADE ON UPDATE CASCADE
        `);
        await queryRunner.query(`
            ALTER TABLE "bookmark_collections"
            ADD CONSTRAINT "FK_6348a536f2c3a4bac13aae9178d" FOREIGN KEY ("collectionsId") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "bookmark_collections" DROP CONSTRAINT "FK_6348a536f2c3a4bac13aae9178d"
        `);
        await queryRunner.query(`
            ALTER TABLE "bookmark_collections" DROP CONSTRAINT "FK_caf82ceb5def35f1ef93540f1cb"
        `);
        await queryRunner.query(`
            ALTER TABLE "bookmark_tags" DROP CONSTRAINT "FK_094877d294240b270400d310720"
        `);
        await queryRunner.query(`
            ALTER TABLE "bookmark_tags" DROP CONSTRAINT "FK_31769b85493471693dd7c672788"
        `);
        await queryRunner.query(`
            ALTER TABLE "snapshots" DROP CONSTRAINT "FK_47f35a25e342d92efbb1e0fe5a3"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."IDX_6348a536f2c3a4bac13aae9178"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."IDX_caf82ceb5def35f1ef93540f1c"
        `);
        await queryRunner.query(`
            DROP TABLE "bookmark_collections"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."IDX_094877d294240b270400d31072"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."IDX_31769b85493471693dd7c67278"
        `);
        await queryRunner.query(`
            DROP TABLE "bookmark_tags"
        `);
        await queryRunner.query(`
            DROP TABLE "wall_programs"
        `);
        await queryRunner.query(`
            DROP TABLE "lenses"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."idx_snapshots_bookmark_captured"
        `);
        await queryRunner.query(`
            DROP TABLE "snapshots"
        `);
        await queryRunner.query(`
            DROP TABLE "settings"
        `);
        await queryRunner.query(`
            DROP TABLE "collections"
        `);
        await queryRunner.query(`
            DROP TABLE "tags"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."idx_bookmarks_created_at"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."idx_bookmarks_source"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."idx_bookmarks_color_hue"
        `);
        await queryRunner.query(`
            DROP TABLE "bookmarks"
        `);
    }

}
