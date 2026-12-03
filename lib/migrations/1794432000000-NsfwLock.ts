import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * The code that guards « Visible », and the windows it opens (lib/nsfw-lock.ts).
 *
 * users.nsfwPinHash: the account's code, 4 to 6 digits, hashed with scrypt
 * like the password (lib/password.ts); null without one. nsfwPinFailures and
 * nsfwPinLockedUntil count the wrong codes and hold further tries back.
 *
 * nsfw_grants: one per device that entered the code (or switched to
 * « Visible » on an account whose content hides itself after a while). The
 * device holds a random token, in an httpOnly cookie on the web or in memory
 * on the phone; only its SHA-256 is stored. `authAt` ties it to the sign-in
 * that opened it, `lastActiveAt` is what the inactivity timeout counts from.
 * Without a valid one, the server answers « hide » where it would have shown.
 */
export class NsfwLock1794432000000 implements MigrationInterface {
    name = 'NsfwLock1794432000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "nsfwPinHash" character varying(200)`);
        await queryRunner.query(`ALTER TABLE "users" ADD "nsfwPinFailures" integer NOT NULL DEFAULT 0`);
        await queryRunner.query(`ALTER TABLE "users" ADD "nsfwPinLockedUntil" TIMESTAMP`);
        await queryRunner.query(`
            CREATE TABLE "nsfw_grants" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "userId" uuid NOT NULL,
                "tokenHash" character varying(64) NOT NULL,
                "authAt" bigint,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "lastActiveAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_nsfw_grants" PRIMARY KEY ("id"),
                CONSTRAINT "UQ_nsfw_grants_token" UNIQUE ("tokenHash"),
                CONSTRAINT "FK_nsfw_grants_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
            )
        `);
        await queryRunner.query(`CREATE INDEX "IDX_nsfw_grants_user" ON "nsfw_grants" ("userId")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "nsfw_grants"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "nsfwPinLockedUntil"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "nsfwPinFailures"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "nsfwPinHash"`);
    }
}
