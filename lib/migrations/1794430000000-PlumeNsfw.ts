import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * A plume marked sensitive on its own (« Sensible »), whatever its tags and
 * collections say. False for every existing plume: nothing changes until the
 * owner marks one. Read by the gate (lib/nsfw.ts) next to the NSFW tags and
 * collections, never on its own.
 *
 * The partial index serves the gate's « does this account have any marked
 * plume » question (ownBookmarksReachNsfw) without growing with the library.
 */
export class PlumeNsfw1794430000000 implements MigrationInterface {
    name = 'PlumeNsfw1794430000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "nsfw" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`CREATE INDEX "IDX_bookmarks_nsfw" ON "bookmarks" ("userId") WHERE "nsfw" = true`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_bookmarks_nsfw"`);
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "nsfw"`);
    }
}
