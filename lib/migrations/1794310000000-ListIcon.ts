import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * List icons from the same sets as collections and plumes (« lucide:… »,
 * « iconoir:… », « openmoji:… », emojis): 16 characters were too short.
 */
export class ListIcon1794310000000 implements MigrationInterface {
    name = 'ListIcon1794310000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "lists" ALTER COLUMN "icon" TYPE character varying(80)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "lists" ALTER COLUMN "icon" TYPE character varying(16) USING left("icon", 16)`);
    }
}
