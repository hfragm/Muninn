import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * The intrinsic size of a plume's image, so a card can reserve its box before
 * the picture arrives (the grid stops jumping). Null until measured: at save
 * time from now on, and for older plumes by the background fill
 * (lib/image-dimensions.ts, `npm run backfill:dimensions`). 0×0 marks an image
 * that could not be read, so it is not tried again on every start.
 */
export class ImageDimensions1794400000000 implements MigrationInterface {
    name = 'ImageDimensions1794400000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "imageWidth" integer`);
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "imageHeight" integer`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "imageHeight"`);
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "imageWidth"`);
    }
}
