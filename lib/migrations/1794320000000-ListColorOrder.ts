import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * A list can take a chosen background colour (a tone key: bleu, orange,
 * vert, prune, fuchsia, teal), and collections get an order of their own,
 * seeded from their creation date.
 */
export class ListColorOrder1794320000000 implements MigrationInterface {
    name = 'ListColorOrder1794320000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "lists" ADD "color" character varying(16)`);
        await queryRunner.query(`ALTER TABLE "collections" ADD "position" integer NOT NULL DEFAULT 0`);
        await queryRunner.query(`UPDATE "collections" c SET "position" = r.n FROM (SELECT "id", row_number() OVER (PARTITION BY "userId" ORDER BY "createdAt") - 1 AS n FROM "collections") r WHERE r."id" = c."id"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "collections" DROP COLUMN "position"`);
        await queryRunner.query(`ALTER TABLE "lists" DROP COLUMN "color"`);
    }
}
