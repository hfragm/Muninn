import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Paid plan of the hosted service (Muninn Cloud, through Stripe).
 *
 * On users: the Stripe customer and the subscription as Stripe last told it
 * (status, monthly or yearly, end of the paid period, cancellation date), and
 * `graceUntil`, the period offered to accounts that existed before billing
 * started. None of it is set on a self-hosted server: billing stays off
 * there unless STRIPE_SECRET_KEY is configured (lib/plan.ts).
 *
 * stripe_events: the webhook events already handled, so a delivery Stripe
 * repeats changes nothing.
 */
export class Billing1794360000000 implements MigrationInterface {
    name = 'Billing1794360000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "users"
                ADD "stripeCustomerId" character varying(64),
                ADD "stripeSubscriptionId" character varying(64),
                ADD "subscriptionStatus" character varying(24),
                ADD "subscriptionInterval" character varying(8),
                ADD "subscriptionPeriodEnd" TIMESTAMP,
                ADD "subscriptionCancelAt" TIMESTAMP,
                ADD "subscriptionSyncedAt" TIMESTAMP,
                ADD "graceUntil" TIMESTAMP,
                ADD CONSTRAINT "UQ_users_stripeCustomerId" UNIQUE ("stripeCustomerId")
        `);
        await queryRunner.query(`
            CREATE TABLE "stripe_events" (
                "id" character varying(255) NOT NULL,
                "type" character varying(100) NOT NULL,
                "processedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_stripe_events" PRIMARY KEY ("id")
            )
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "stripe_events"`);
        await queryRunner.query(`
            ALTER TABLE "users"
                DROP CONSTRAINT "UQ_users_stripeCustomerId",
                DROP COLUMN "graceUntil",
                DROP COLUMN "subscriptionSyncedAt",
                DROP COLUMN "subscriptionCancelAt",
                DROP COLUMN "subscriptionPeriodEnd",
                DROP COLUMN "subscriptionInterval",
                DROP COLUMN "subscriptionStatus",
                DROP COLUMN "stripeSubscriptionId",
                DROP COLUMN "stripeCustomerId"
        `);
    }
}
