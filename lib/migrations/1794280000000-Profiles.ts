import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Profiles (lot 2): a display name, a short bio, a photo and who may see the
 * profile. `nsfwPromptedAt` records that the account has seen the 18+ notice
 * and chosen whether to show sensitive content.
 */
export class Profiles1794280000000 implements MigrationInterface {
    name = 'Profiles1794280000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "displayName" character varying(60)`);
        await queryRunner.query(`ALTER TABLE "users" ADD "bio" character varying(500)`);
        await queryRunner.query(`ALTER TABLE "users" ADD "avatar" character varying(500)`);
        await queryRunner.query(`ALTER TABLE "users" ADD "profileVisibility" character varying(10) NOT NULL DEFAULT 'private'`);
        await queryRunner.query(`ALTER TABLE "users" ADD "nsfwPromptedAt" TIMESTAMP`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const c of ["nsfwPromptedAt", "profileVisibility", "avatar", "bio", "displayName"]) {
            await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "${c}"`);
        }
    }
}
