import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Sensitive sites (nsfw_sites): per account, a domain whose every plume is
 * sensitive, its subdomains included (lib/nsfw-sites.ts, lib/nsfw.ts).
 *
 * `domain` is the ASCII form (punycode for international names), `unicode`
 * the same name as people read it: a plume's link may be stored in either
 * form, and the gate compares its host with both. One row per account and
 * domain; the account going takes its rows along.
 */
export class NsfwSites1794431000000 implements MigrationInterface {
    name = 'NsfwSites1794431000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "nsfw_sites" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "userId" uuid NOT NULL,
                "domain" character varying(253) NOT NULL,
                "unicode" character varying(253) NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_nsfw_sites" PRIMARY KEY ("id"),
                CONSTRAINT "FK_nsfw_sites_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
            )
        `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_nsfw_sites_user_domain" ON "nsfw_sites" ("userId", "domain")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "nsfw_sites"`);
    }
}
