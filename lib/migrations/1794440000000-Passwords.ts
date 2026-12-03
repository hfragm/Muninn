import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Passwords. « mustChangePassword »: set when an administrator gives an
 * account a temporary password, cleared when its owner chooses a new one.
 * « account_events »: the journal of password changes and resets, kept when
 * the account is deleted (hence no foreign key, and the handle copied).
 * Additive only: existing accounts and their passwords are untouched.
 */
export class Passwords1794440000000 implements MigrationInterface {
    name = 'Passwords1794440000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "mustChangePassword" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`
            CREATE TABLE "account_events" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "userId" uuid,
                "username" character varying(32) NOT NULL,
                "actorId" uuid,
                "kind" character varying(30) NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_account_events" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE INDEX "IDX_account_events_created" ON "account_events" ("createdAt")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "account_events"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "mustChangePassword"`);
    }
}
