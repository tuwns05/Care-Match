import { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingCollections1700000055000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      -- Separate namespace from timestamp-based legacy payment and wallet top-up codes.
      CREATE TABLE booking_orders (
        code bigint GENERATED ALWAYS AS IDENTITY (START WITH 700000000000000 MAXVALUE 799999999999999) PRIMARY KEY,
        customer_id uuid NOT NULL, purpose text NOT NULL CHECK(purpose IN ('deposit','balance','debt')),
        provider text NOT NULL CHECK(provider IN ('WALLET','PAYOS')),
        amount bigint NOT NULL CHECK(amount>0), expires_at timestamptz NOT NULL,
        status text NOT NULL CHECK(status IN ('PENDING','PAID','EXPIRED','LATE')),
        link jsonb, cancelled_at timestamptz, paid_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX orders_due ON booking_orders(expires_at) WHERE status='PENDING';
      CREATE TABLE booking_allocations (
        code bigint REFERENCES booking_orders, booking_id uuid NOT NULL,
        amount bigint NOT NULL CHECK(amount>0), PRIMARY KEY(code,booking_id)
      );
      CREATE INDEX allocated_booking ON booking_allocations(booking_id);
      CREATE TABLE booking_outcomes (
        booking_id uuid PRIMARY KEY, customer_id uuid NOT NULL, caregiver_id uuid,
        kind text NOT NULL CHECK(kind IN ('cancel','no-show')), reason text NOT NULL,
        charge bigint NOT NULL CHECK(charge>=0), compensation bigint NOT NULL CHECK(compensation BETWEEN 0 AND charge),
        due bigint NOT NULL CHECK(due BETWEEN 0 AND charge), consent boolean NOT NULL,
        reversed_at timestamptz, reversal_reason text, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX outstanding_no_show ON booking_outcomes(customer_id) WHERE due>0;
      CREATE TABLE booking_refunds (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid NOT NULL,
        code bigint REFERENCES booking_orders, customer_id uuid NOT NULL,
        amount bigint NOT NULL CHECK(amount>0), reason text NOT NULL,
        destination text CHECK(destination IN ('WALLET','BANK')), bank_info text,
        reference text UNIQUE, admin_id uuid, completed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX customer_refunds ON booking_refunds(customer_id);
    `);
  }
  async down(q: QueryRunner) {
    await q.query(`
      DO $$ BEGIN IF EXISTS(SELECT 1 FROM booking_orders) OR EXISTS(SELECT 1 FROM booking_outcomes)
        THEN RAISE EXCEPTION 'Reconcile collections before rollback'; END IF; END $$;
      DROP TABLE booking_refunds,booking_outcomes,booking_allocations,booking_orders;
    `);
  }
}
