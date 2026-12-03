import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Every colour of an image, not just one. Null until the image is analysed
 * again (Couleurs → "Réanalyser"); until then the hue filter falls back to
 * the single main hue, as before.
 */
export class ColorHues1794152400000 implements MigrationInterface {
    name = 'ColorHues1794152400000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "colorHues" real array`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "colorHues"`);
    }
}
