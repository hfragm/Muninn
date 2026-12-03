import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Checklists: lists you work through, each entry with a done state and date.
 * Starts with four, which the owner can rename, reorder or delete.
 */
export class Lists1794065861545 implements MigrationInterface {
    name = 'Lists1794065861545'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "lists" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying(60) NOT NULL,
                "icon" character varying(16),
                "doneLabel" character varying(30) NOT NULL DEFAULT 'Fait',
                "position" integer NOT NULL DEFAULT '0',
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_268b525e9a6dd04d0685cb2aaaa" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "list_items" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "listId" uuid NOT NULL,
                "bookmarkId" uuid NOT NULL,
                "done" boolean NOT NULL DEFAULT false,
                "doneAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "uq_list_items_list_bookmark" UNIQUE ("listId", "bookmarkId"),
                CONSTRAINT "PK_26260957b2b71a1d8e2ecd005f8" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX "idx_list_items_bookmark" ON "list_items" ("bookmarkId")
        `);
        await queryRunner.query(`
            ALTER TABLE "list_items"
            ADD CONSTRAINT "FK_e5e7afb4b205ba2cea879d77fc3" FOREIGN KEY ("listId") REFERENCES "lists"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "list_items"
            ADD CONSTRAINT "FK_45773789412e51375a9f10aa570" FOREIGN KEY ("bookmarkId") REFERENCES "bookmarks"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            INSERT INTO "lists" ("name", "icon", "doneLabel", "position") VALUES
            ('À acheter', '🛒', 'Acheté', 0),
            ('À cuisiner', '🍳', 'Cuisiné', 1),
            ('À visiter', '📍', 'Visité', 2),
            ('À essayer', '✨', 'Essayé', 3)
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "list_items" DROP CONSTRAINT "FK_45773789412e51375a9f10aa570"
        `);
        await queryRunner.query(`
            ALTER TABLE "list_items" DROP CONSTRAINT "FK_e5e7afb4b205ba2cea879d77fc3"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."idx_list_items_bookmark"
        `);
        await queryRunner.query(`
            DROP TABLE "list_items"
        `);
        await queryRunner.query(`
            DROP TABLE "lists"
        `);
    }

}
