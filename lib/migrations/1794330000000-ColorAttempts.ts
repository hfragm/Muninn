import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * The colour backfill keeps a count of failed attempts and the time of the
 * last one, instead of parking an unreadable image as grey for good.
 *
 * Rows parked by the old code carry hue, saturation and lightness 0 with no
 * dominant colour and no fingerprint, a combination a real analysis never
 * produces (it always yields a colour): they go back in the queue, and the
 * counter now decides when to stop.
 */
export class ColorAttempts1794330000000 implements MigrationInterface {
    name = 'ColorAttempts1794330000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "colorAttempts" integer`);
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "colorAttemptedAt" TIMESTAMP`);
        await queryRunner.query(`UPDATE "bookmarks" SET "colorHue" = NULL, "colorSat" = NULL, "colorLight" = NULL, "colorHues" = NULL WHERE "colorHue" = 0 AND "colorSat" = 0 AND "colorLight" = 0 AND "dominantColor" IS NULL AND "phash" IS NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "colorAttemptedAt"`);
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "colorAttempts"`);
    }
}
