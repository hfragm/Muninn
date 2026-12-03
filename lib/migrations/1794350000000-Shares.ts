import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Plumes shared with a friend (bookmark_shares), and the notifications that
 * point at them.
 *
 * bookmarkId: the original, a live reference. Deleting it leaves the share
 * in place, pointing at nothing (« Plume indisponible »), rather than
 * silently removing it from the friend's « Reçues ».
 * keptBookmarkId: the friend's own copy once they kept it; their copy is
 * theirs, deleting it only forgets the link.
 * One share per plume and friend: sending it again refreshes that row.
 * Either account going takes its shares along, and the shares take their
 * notifications.
 */
export class Shares1794350000000 implements MigrationInterface {
    name = 'Shares1794350000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "bookmark_shares" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "bookmarkId" uuid,
                "senderId" uuid NOT NULL,
                "recipientId" uuid NOT NULL,
                "message" character varying(280),
                "reaction" character varying(10),
                "reactedAt" TIMESTAMP,
                "keptBookmarkId" uuid,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_bookmark_shares" PRIMARY KEY ("id"),
                CONSTRAINT "FK_bookmark_shares_bookmark" FOREIGN KEY ("bookmarkId") REFERENCES "bookmarks"("id") ON DELETE SET NULL,
                CONSTRAINT "FK_bookmark_shares_sender" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_bookmark_shares_recipient" FOREIGN KEY ("recipientId") REFERENCES "users"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_bookmark_shares_kept" FOREIGN KEY ("keptBookmarkId") REFERENCES "bookmarks"("id") ON DELETE SET NULL
            )
        `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_bookmark_shares_plume_recipient" ON "bookmark_shares" ("bookmarkId", "recipientId") WHERE "bookmarkId" IS NOT NULL`);
        await queryRunner.query(`CREATE INDEX "IDX_bookmark_shares_recipient" ON "bookmark_shares" ("recipientId", "createdAt")`);
        await queryRunner.query(`CREATE INDEX "IDX_bookmark_shares_sender" ON "bookmark_shares" ("senderId", "createdAt")`);
        await queryRunner.query(`ALTER TABLE "notifications" ADD "shareId" uuid`);
        await queryRunner.query(`ALTER TABLE "notifications" ADD CONSTRAINT "FK_notifications_share" FOREIGN KEY ("shareId") REFERENCES "bookmark_shares"("id") ON DELETE CASCADE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "FK_notifications_share"`);
        await queryRunner.query(`ALTER TABLE "notifications" DROP COLUMN "shareId"`);
        await queryRunner.query(`DROP TABLE "bookmark_shares"`);
    }
}
