import { MigrationInterface, QueryRunner } from "typeorm";

/** Where a photo was taken, when its owner keeps it. */
export class Place1794240000000 implements MigrationInterface {
    name = 'Place1794240000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "latitude" double precision`);
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "longitude" double precision`);
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "place" character varying(160)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "place"`);
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "longitude"`);
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "latitude"`);
    }
}
