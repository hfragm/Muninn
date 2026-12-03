import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Friends and shared lists (lot 3).
 *
 * friendships: a request from one account to another, then accepted. One
 * row per pair and direction; the API refuses a second request in either
 * direction and turns a crossed request into an acceptance.
 *
 * list_shares: a list opened to one friend, to read or to edit.
 * lists.visibility: who else sees the list on its owner's profile
 * (private, friends, public), read only.
 * list_items.addedById: who added the entry, now that a shared list has
 * several hands.
 */
export class Social1794290000000 implements MigrationInterface {
    name = 'Social1794290000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "friendships" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "requesterId" uuid NOT NULL,
                "addresseeId" uuid NOT NULL,
                "status" character varying(10) NOT NULL DEFAULT 'pending',
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "respondedAt" TIMESTAMP,
                CONSTRAINT "UQ_friendships_pair" UNIQUE ("requesterId", "addresseeId"),
                CONSTRAINT "PK_friendships" PRIMARY KEY ("id"),
                CONSTRAINT "FK_friendships_requester" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_friendships_addressee" FOREIGN KEY ("addresseeId") REFERENCES "users"("id") ON DELETE CASCADE
            )
        `);
        await queryRunner.query(`CREATE INDEX "IDX_friendships_addressee" ON "friendships" ("addresseeId")`);
        await queryRunner.query(`
            CREATE TABLE "list_shares" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "listId" uuid NOT NULL,
                "userId" uuid NOT NULL,
                "permission" character varying(5) NOT NULL DEFAULT 'read',
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_list_shares_list_user" UNIQUE ("listId", "userId"),
                CONSTRAINT "PK_list_shares" PRIMARY KEY ("id"),
                CONSTRAINT "FK_list_shares_list" FOREIGN KEY ("listId") REFERENCES "lists"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_list_shares_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
            )
        `);
        await queryRunner.query(`CREATE INDEX "IDX_list_shares_user" ON "list_shares" ("userId")`);
        await queryRunner.query(`ALTER TABLE "lists" ADD "visibility" character varying(10) NOT NULL DEFAULT 'private'`);
        await queryRunner.query(`ALTER TABLE "list_items" ADD "addedById" uuid`);
        await queryRunner.query(`ALTER TABLE "list_items" ADD CONSTRAINT "FK_list_items_added_by" FOREIGN KEY ("addedById") REFERENCES "users"("id") ON DELETE SET NULL`);
        // Entries made before sharing existed were added by the list's owner.
        await queryRunner.query(`UPDATE "list_items" li SET "addedById" = l."userId" FROM "lists" l WHERE l."id" = li."listId"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "list_items" DROP CONSTRAINT "FK_list_items_added_by"`);
        await queryRunner.query(`ALTER TABLE "list_items" DROP COLUMN "addedById"`);
        await queryRunner.query(`ALTER TABLE "lists" DROP COLUMN "visibility"`);
        await queryRunner.query(`DROP TABLE "list_shares"`);
        await queryRunner.query(`DROP TABLE "friendships"`);
    }
}
