import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Bookmark file imports (lib/bookmark-import.ts): one row per import with
 * its report, and the queue of imported plumes whose page is still to be
 * read (lib/import-queue.ts). The queue lives in the database so that a
 * restart resumes it where it stopped. Both go with the account, and a
 * queued plume leaves the queue when it is deleted.
 */
export class Imports1794420000000 implements MigrationInterface {
    name = 'Imports1794420000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "bookmark_imports" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "userId" uuid NOT NULL,
                "fileName" character varying(255),
                "report" jsonb NOT NULL,
                "enrichTotal" integer NOT NULL DEFAULT 0,
                "enrichDone" integer NOT NULL DEFAULT 0,
                "enrichFailed" integer NOT NULL DEFAULT 0,
                "stoppedAt" TIMESTAMP,
                "finishedAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_bookmark_imports" PRIMARY KEY ("id"),
                CONSTRAINT "FK_bookmark_imports_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
            )`);
        await queryRunner.query(`CREATE INDEX "idx_bookmark_imports_user" ON "bookmark_imports" ("userId", "createdAt")`);
        await queryRunner.query(`
            CREATE TABLE "import_queue" (
                "bookmarkId" uuid NOT NULL,
                "importId" uuid NOT NULL,
                "position" integer NOT NULL,
                "replaceTitle" boolean NOT NULL DEFAULT false,
                "attempts" integer NOT NULL DEFAULT 0,
                "notBefore" TIMESTAMP NOT NULL DEFAULT now(),
                "lockedAt" TIMESTAMP,
                CONSTRAINT "PK_import_queue" PRIMARY KEY ("bookmarkId"),
                CONSTRAINT "FK_import_queue_bookmark" FOREIGN KEY ("bookmarkId") REFERENCES "bookmarks"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_import_queue_import" FOREIGN KEY ("importId") REFERENCES "bookmark_imports"("id") ON DELETE CASCADE
            )`);
        await queryRunner.query(`CREATE INDEX "idx_import_queue_import" ON "import_queue" ("importId", "position")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "import_queue"`);
        await queryRunner.query(`DROP TABLE "bookmark_imports"`);
    }
}
