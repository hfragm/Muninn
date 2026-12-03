import { EntitySchema } from "typeorm"

/**
 * A Stripe webhook event already handled, by its id (evt_…). Stripe delivers
 * at least once and retries for days: an event seen twice is answered 200
 * and left alone. Written only once the event has been handled, so one that
 * failed half-way is handled again on the next delivery.
 */
export interface StripeEvent {
  id: string
  type: string
  processedAt: Date
}

export const StripeEventEntity = new EntitySchema<StripeEvent>({
  name: "StripeEvent",
  tableName: "stripe_events",
  columns: {
    id: { type: "varchar", length: 255, primary: true },
    type: { type: "varchar", length: 100 },
    processedAt: { type: "timestamp", createDate: true },
  },
})
