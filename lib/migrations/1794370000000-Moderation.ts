import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Moderation, blocking, and the version of the terms each account accepted.
 *
 * blocks: one account blocking another. Either side going takes it along.
 *
 * moderation_actions: the journal of every decision a moderator took (who,
 * when, what, why), and what the author is told. Kept when the moderator's
 * or the author's account goes (their id is set to NULL), so the record of
 * the decision survives them. `appealedAt`/`appealMessage`: the author
 * contested it.
 *
 * reports: what people reported, one row per reporter and target (sending
 * again updates it), and the authors' appeals (`kind` = appeal), which put a
 * case back in the queue. `decisionId` is the action that closed it.
 *
 * Hidden content: `moderationId` on lists and plume shares, and
 * `profileModerationId` on users, point at the decision that hid them; NULL
 * means visible. Account standing on users: `suspendedUntil`, `bannedAt`,
 * `standingActionId` (the decision), and `tokensValidAfter`: any session or
 * phone token signed in before it is refused.
 *
 * Notifications gain two references: the report (to administrators) and
 * the decision (to its author and to the reporters).
 *
 * Purely additive: no column is changed or dropped.
 */
export class Moderation1794370000000 implements MigrationInterface {
    name = 'Moderation1794370000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "blocks" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "blockerId" uuid NOT NULL,
                "blockedId" uuid NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_blocks" PRIMARY KEY ("id"),
                CONSTRAINT "UQ_blocks_pair" UNIQUE ("blockerId", "blockedId"),
                CONSTRAINT "FK_blocks_blocker" FOREIGN KEY ("blockerId") REFERENCES "users"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_blocks_blocked" FOREIGN KEY ("blockedId") REFERENCES "users"("id") ON DELETE CASCADE
            )
        `);
        await queryRunner.query(`CREATE INDEX "IDX_blocks_blocked" ON "blocks" ("blockedId")`);

        await queryRunner.query(`
            CREATE TABLE "moderation_actions" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "moderatorId" uuid,
                "targetType" character varying(10) NOT NULL,
                "targetId" uuid NOT NULL,
                "targetUserId" uuid,
                "action" character varying(12) NOT NULL,
                "reason" character varying(2000) NOT NULL,
                "until" TIMESTAMP,
                "reportCount" integer NOT NULL DEFAULT 0,
                "appealedAt" TIMESTAMP,
                "appealMessage" character varying(1000),
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_moderation_actions" PRIMARY KEY ("id"),
                CONSTRAINT "FK_moderation_actions_moderator" FOREIGN KEY ("moderatorId") REFERENCES "users"("id") ON DELETE SET NULL,
                CONSTRAINT "FK_moderation_actions_target_user" FOREIGN KEY ("targetUserId") REFERENCES "users"("id") ON DELETE SET NULL
            )
        `);
        await queryRunner.query(`CREATE INDEX "IDX_moderation_actions_target_user" ON "moderation_actions" ("targetUserId", "createdAt")`);
        await queryRunner.query(`CREATE INDEX "IDX_moderation_actions_created" ON "moderation_actions" ("createdAt")`);

        await queryRunner.query(`
            CREATE TABLE "reports" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "reporterId" uuid NOT NULL,
                "targetType" character varying(10) NOT NULL,
                "targetId" uuid NOT NULL,
                "targetUserId" uuid,
                "kind" character varying(8) NOT NULL DEFAULT 'report',
                "reason" character varying(20) NOT NULL,
                "details" character varying(1000),
                "status" character varying(8) NOT NULL DEFAULT 'open',
                "appealOfId" uuid,
                "decisionId" uuid,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "closedAt" TIMESTAMP,
                CONSTRAINT "PK_reports" PRIMARY KEY ("id"),
                CONSTRAINT "UQ_reports_reporter_target" UNIQUE ("reporterId", "targetType", "targetId", "kind"),
                CONSTRAINT "FK_reports_reporter" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_reports_target_user" FOREIGN KEY ("targetUserId") REFERENCES "users"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_reports_appeal_of" FOREIGN KEY ("appealOfId") REFERENCES "moderation_actions"("id") ON DELETE SET NULL,
                CONSTRAINT "FK_reports_decision" FOREIGN KEY ("decisionId") REFERENCES "moderation_actions"("id") ON DELETE SET NULL
            )
        `);
        await queryRunner.query(`CREATE INDEX "IDX_reports_open" ON "reports" ("targetType", "targetId") WHERE "status" = 'open'`);
        await queryRunner.query(`CREATE INDEX "IDX_reports_reporter_created" ON "reports" ("reporterId", "createdAt")`);

        await queryRunner.query(`ALTER TABLE "lists" ADD "moderationId" uuid`);
        await queryRunner.query(`ALTER TABLE "lists" ADD CONSTRAINT "FK_lists_moderation" FOREIGN KEY ("moderationId") REFERENCES "moderation_actions"("id") ON DELETE SET NULL`);
        await queryRunner.query(`ALTER TABLE "bookmark_shares" ADD "moderationId" uuid`);
        await queryRunner.query(`ALTER TABLE "bookmark_shares" ADD CONSTRAINT "FK_bookmark_shares_moderation" FOREIGN KEY ("moderationId") REFERENCES "moderation_actions"("id") ON DELETE SET NULL`);

        await queryRunner.query(`
            ALTER TABLE "users"
                ADD "profileModerationId" uuid,
                ADD "suspendedUntil" TIMESTAMP,
                ADD "bannedAt" TIMESTAMP,
                ADD "standingActionId" uuid,
                ADD "tokensValidAfter" TIMESTAMP,
                ADD "termsVersion" character varying(32),
                ADD CONSTRAINT "FK_users_profile_moderation" FOREIGN KEY ("profileModerationId") REFERENCES "moderation_actions"("id") ON DELETE SET NULL,
                ADD CONSTRAINT "FK_users_standing_action" FOREIGN KEY ("standingActionId") REFERENCES "moderation_actions"("id") ON DELETE SET NULL
        `);

        await queryRunner.query(`ALTER TABLE "notifications" ADD "reportId" uuid, ADD "moderationId" uuid`);
        await queryRunner.query(`ALTER TABLE "notifications" ADD CONSTRAINT "FK_notifications_report" FOREIGN KEY ("reportId") REFERENCES "reports"("id") ON DELETE CASCADE`);
        await queryRunner.query(`ALTER TABLE "notifications" ADD CONSTRAINT "FK_notifications_moderation" FOREIGN KEY ("moderationId") REFERENCES "moderation_actions"("id") ON DELETE CASCADE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "FK_notifications_moderation"`);
        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "FK_notifications_report"`);
        await queryRunner.query(`ALTER TABLE "notifications" DROP COLUMN "moderationId", DROP COLUMN "reportId"`);
        await queryRunner.query(`
            ALTER TABLE "users"
                DROP CONSTRAINT "FK_users_standing_action",
                DROP CONSTRAINT "FK_users_profile_moderation",
                DROP COLUMN "termsVersion",
                DROP COLUMN "tokensValidAfter",
                DROP COLUMN "standingActionId",
                DROP COLUMN "bannedAt",
                DROP COLUMN "suspendedUntil",
                DROP COLUMN "profileModerationId"
        `);
        await queryRunner.query(`ALTER TABLE "bookmark_shares" DROP CONSTRAINT "FK_bookmark_shares_moderation"`);
        await queryRunner.query(`ALTER TABLE "bookmark_shares" DROP COLUMN "moderationId"`);
        await queryRunner.query(`ALTER TABLE "lists" DROP CONSTRAINT "FK_lists_moderation"`);
        await queryRunner.query(`ALTER TABLE "lists" DROP COLUMN "moderationId"`);
        await queryRunner.query(`DROP TABLE "reports"`);
        await queryRunner.query(`DROP TABLE "moderation_actions"`);
        await queryRunner.query(`DROP TABLE "blocks"`);
    }
}
