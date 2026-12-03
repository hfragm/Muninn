import { MigrationInterface, QueryRunner } from "typeorm";

/** Lens icons take the same values as collections and plumes (see lib/icons). */
export class LensIcon1794260000000 implements MigrationInterface {
    name = 'LensIcon1794260000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "lenses" ALTER COLUMN "icon" TYPE character varying(80)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "lenses" ALTER COLUMN "icon" TYPE character varying(16)`);
    }
}
