import { MigrationInterface, QueryRunner } from 'typeorm';
export class CashAccounting1700000052000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
 CREATE TABLE cash_commitments(booking_id uuid PRIMARY KEY,caregiver_id uuid NOT NULL,fee bigint NOT NULL CHECK(fee>=0));
 CREATE INDEX cash_by_caregiver ON cash_commitments(caregiver_id);
 CREATE TABLE booking_accounts(booking_id uuid PRIMARY KEY,customer_id uuid NOT NULL,caregiver_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('complete','fee')),provider text NOT NULL,
 gross bigint NOT NULL,charge bigint NOT NULL,earnings bigint NOT NULL,platform bigint NOT NULL,
 customer_due bigint NOT NULL DEFAULT 0 CHECK(customer_due>=0),created_at timestamptz NOT NULL DEFAULT now());
 CREATE INDEX customer_fee_debt ON booking_accounts(customer_id) WHERE customer_due>0;
 ALTER TABLE wallets ADD COLUMN debt bigint NOT NULL DEFAULT 0 CHECK(debt>=0);
 `);
  }
  async down(q: QueryRunner) {
    await q.query(`DO $$ BEGIN IF EXISTS(SELECT 1 FROM wallets WHERE debt>0) OR EXISTS(SELECT 1 FROM cash_commitments)
 OR EXISTS(SELECT 1 FROM booking_accounts) THEN RAISE EXCEPTION 'Reconcile ledger before rollback'; END IF; END $$;
 ALTER TABLE wallets DROP COLUMN debt;DROP TABLE cash_commitments,booking_accounts;`);
  }
}
