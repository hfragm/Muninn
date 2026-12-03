import { MigrationInterface, QueryRunner } from "typeorm";
import { hashPassword } from "../password";

/** Tables whose rows now belong to an account. */
const OWNED = ["bookmarks", "collections", "tags", "lists", "lenses", "wall_programs"];
/** Settings that are a person's choice, stored per account from now on (« <userId>:<key> »). */
const PERSONAL = ["nsfwEnabled", "activeLensId", "wallCollectionId"];

/**
 * Accounts. Creates « users » and gives every owned table a « userId »
 * (deleting an account deletes its data). Tag and lens names become unique
 * per account instead of server-wide.
 *
 * The account configured by MUNINN_EMAIL / MUNINN_PASSWORD becomes the
 * administrator and receives everything that exists, so a single-user
 * install carries on exactly as before.
 */
export class Accounts1794270000000 implements MigrationInterface {
    name = 'Accounts1794270000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "users" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "email" character varying(254) NOT NULL,
                "username" character varying(32) NOT NULL,
                "passwordHash" character varying(200) NOT NULL,
                "role" character varying(10) NOT NULL DEFAULT 'user',
                "plan" character varying(20) NOT NULL DEFAULT 'free',
                "ageConfirmedAt" TIMESTAMP,
                "termsAcceptedAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_users_email" UNIQUE ("email"),
                CONSTRAINT "UQ_users_username" UNIQUE ("username"),
                CONSTRAINT "PK_users" PRIMARY KEY ("id")
            )
        `);
        for (const t of OWNED) {
            await queryRunner.query(`ALTER TABLE "${t}" ADD "userId" uuid`);
            await queryRunner.query(`ALTER TABLE "${t}" ADD CONSTRAINT "FK_${t}_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE`);
            await queryRunner.query(`CREATE INDEX "IDX_${t}_user" ON "${t}" ("userId")`);
        }
        await queryRunner.query(`ALTER TABLE "tags" DROP CONSTRAINT IF EXISTS "UQ_d90243459a697eadb8ad56e9092"`);
        await queryRunner.query(`ALTER TABLE "tags" ADD CONSTRAINT "UQ_tags_user_name" UNIQUE ("userId", "name")`);
        await queryRunner.query(`ALTER TABLE "lenses" DROP CONSTRAINT IF EXISTS "UQ_9eb8a1578811d39c674b10dea86"`);
        await queryRunner.query(`ALTER TABLE "lenses" ADD CONSTRAINT "UQ_lenses_user_name" UNIQUE ("userId", "name")`);

        // The configured account becomes the administrator and owns what exists.
        const email = process.env.MUNINN_EMAIL?.trim().toLowerCase();
        const password = process.env.MUNINN_PASSWORD;
        if (!email || !password) return;
        const username = (email.split("@")[0].toLowerCase().replace(/[^a-z0-9_.]/g, "") || "admin").slice(0, 32);
        const [admin] = await queryRunner.query(
            `INSERT INTO "users" ("email", "username", "passwordHash", "role") VALUES ($1, $2, $3, 'admin') RETURNING "id"`,
            [email, username, await hashPassword(password)]
        );
        for (const t of OWNED) {
            await queryRunner.query(`UPDATE "${t}" SET "userId" = $1 WHERE "userId" IS NULL`, [admin.id]);
        }
        for (const key of PERSONAL) {
            await queryRunner.query(`UPDATE "settings" SET "key" = $1 WHERE "key" = $2`, [`${admin.id}:${key}`, key]);
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "settings" WHERE "key" LIKE '%:%'`);
        await queryRunner.query(`ALTER TABLE "lenses" DROP CONSTRAINT "UQ_lenses_user_name"`);
        await queryRunner.query(`ALTER TABLE "lenses" ADD CONSTRAINT "UQ_9eb8a1578811d39c674b10dea86" UNIQUE ("name")`);
        await queryRunner.query(`ALTER TABLE "tags" DROP CONSTRAINT "UQ_tags_user_name"`);
        await queryRunner.query(`ALTER TABLE "tags" ADD CONSTRAINT "UQ_d90243459a697eadb8ad56e9092" UNIQUE ("name")`);
        for (const t of OWNED) {
            await queryRunner.query(`DROP INDEX "IDX_${t}_user"`);
            await queryRunner.query(`ALTER TABLE "${t}" DROP CONSTRAINT "FK_${t}_user"`);
            await queryRunner.query(`ALTER TABLE "${t}" DROP COLUMN "userId"`);
        }
        await queryRunner.query(`DROP TABLE "users"`);
    }
}
