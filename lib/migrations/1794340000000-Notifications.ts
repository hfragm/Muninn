import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * The notifications channel: one row per recipient and event, read on the
 * site and in the app (no phone push yet).
 *
 * Rows point at what they are about (an account, a list, a friendship) and
 * go with it: a declined friend request, a deleted list or account takes its
 * notifications along. The text is written when the list is read, never
 * stored (see lib/notifications.ts).
 */
export class Notifications1794340000000 implements MigrationInterface {
    name = 'Notifications1794340000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "notifications" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "userId" uuid NOT NULL,
                "type" character varying(30) NOT NULL,
                "actorId" uuid,
                "listId" uuid,
                "friendshipId" uuid,
                "data" jsonb,
                "readAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_notifications" PRIMARY KEY ("id"),
                CONSTRAINT "FK_notifications_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_notifications_actor" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_notifications_list" FOREIGN KEY ("listId") REFERENCES "lists"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_notifications_friendship" FOREIGN KEY ("friendshipId") REFERENCES "friendships"("id") ON DELETE CASCADE
            )
        `);
        await queryRunner.query(`CREATE INDEX "IDX_notifications_user_updated" ON "notifications" ("userId", "updatedAt")`);
        await queryRunner.query(`CREATE INDEX "IDX_notifications_user_unread" ON "notifications" ("userId") WHERE "readAt" IS NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "notifications"`);
    }
}
