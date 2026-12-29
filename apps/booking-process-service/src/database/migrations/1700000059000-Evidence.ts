import { MigrationInterface, QueryRunner } from 'typeorm';

export class Evidence1700000059000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
    CREATE TABLE booking_attendance_rules (
      singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
      settings jsonb NOT NULL, updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE booking_evidence (
      booking_id uuid PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
      caregiver_id uuid NOT NULL, calls timestamptz[] NOT NULL DEFAULT '{}',
      status text NOT NULL DEFAULT 'OPEN', created_at timestamptz NOT NULL DEFAULT now(),
      reason text, image text, gps jsonb NOT NULL, amount integer,
      decision jsonb, dispute text, resolution jsonb
    );
    CREATE INDEX evidence_pending ON booking_evidence(created_at) WHERE status IN ('PENDING','DISPUTED');
    ALTER TABLE booking_incidents ADD COLUMN appeal text, ADD COLUMN appealed_at timestamptz, ADD COLUMN decision jsonb;
    `);
  }
  async down(q: QueryRunner) {
    await q.query(`ALTER TABLE booking_incidents DROP COLUMN appeal, DROP COLUMN appealed_at, DROP COLUMN decision;
    DROP TABLE booking_evidence,booking_attendance_rules`);
  }
}
