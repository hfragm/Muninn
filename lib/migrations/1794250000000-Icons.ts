import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Icons for plumes, and room for the longer icon values of collections
 * ("lucide:…", "iconoir:…", "openmoji:<hex sequence>").
 */
export class Icons1794250000000 implements MigrationInterface {
    name = 'Icons1794250000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "icon" character varying(80)`);
        await queryRunner.query(`ALTER TABLE "collections" ALTER COLUMN "icon" TYPE character varying(80)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "collections" ALTER COLUMN "icon" TYPE character varying(50)`);
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "icon"`);
    }
}
