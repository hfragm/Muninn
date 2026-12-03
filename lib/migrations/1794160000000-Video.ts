import { MigrationInterface, QueryRunner } from "typeorm";

/** Video bookmarks: the clip's /media/... path. The poster stays in "image". */
export class Video1794160000000 implements MigrationInterface {
    name = 'Video1794160000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" ADD "video" text`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "bookmarks" DROP COLUMN "video"`);
    }
}
