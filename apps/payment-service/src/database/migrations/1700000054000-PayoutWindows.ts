import { MigrationInterface, QueryRunner } from 'typeorm';
export class PayoutWindows1700000054000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
 CREATE TABLE payout_windows(
 booking_id uuid PRIMARY KEY REFERENCES booking_accounts(booking_id),caregiver_id uuid NOT NULL,
 held bigint NOT NULL CHECK(held>=0),release_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','disputed','released')),
 reason text,evidence text,photo text,opened_at timestamptz,admin_id uuid,decision text,refund bigint NOT NULL DEFAULT 0 CHECK(refund>=0),resolved_at timestamptz, released_at timestamptz);
 CREATE INDEX payout_due ON payout_windows(release_at) WHERE status='waiting';
 CREATE INDEX payout_worker ON payout_windows(caregiver_id,status);`);
  }
  async down(q: QueryRunner) {
    await q.query(
      "DO $$ BEGIN IF EXISTS(SELECT 1 FROM payout_windows) THEN RAISE EXCEPTION 'Reconcile payouts first';END IF;END $$;DROP TABLE payout_windows",
    );
  }
}
