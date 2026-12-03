import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Who sees a collection: only its owner (default), friends, or every account.
 * Read by the public feed to come: a plume goes public only through a
 * public collection.
 */
export class CollectionVisibility1794300000000 implements MigrationInterface {
    name = 'CollectionVisibility1794300000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "collections" ADD "visibility" character varying(10) NOT NULL DEFAULT 'private'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "collections" DROP COLUMN "visibility"`);
    }
}
