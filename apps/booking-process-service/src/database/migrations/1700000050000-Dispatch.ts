import { MigrationInterface, QueryRunner } from 'typeorm';

export class Dispatch1700000050000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
 ALTER TABLE bookings ADD COLUMN dispatch jsonb, ADD COLUMN series_id uuid,
 ADD COLUMN gross_amount bigint, ADD COLUMN unit_rate bigint, ADD COLUMN attendance jsonb;
 CREATE INDEX booking_series ON bookings(series_id) WHERE series_id IS NOT NULL;
 CREATE INDEX booking_pending_search ON bookings(status) WHERE dispatch IS NOT NULL;
 CREATE TABLE dispatch_preferences(
 caregiver_id uuid PRIMARY KEY, settings jsonb NOT NULL DEFAULT '{}',
 reputation int NOT NULL DEFAULT 100 CHECK(reputation BETWEEN 0 AND 100), locked_until timestamptz
 );
 CREATE TABLE booking_favorites(customer_id uuid, caregiver_id uuid, PRIMARY KEY(customer_id, caregiver_id));
 `);
  }
  async down(q: QueryRunner) {
    await q.query(`DROP TABLE booking_favorites,dispatch_preferences;
 DROP INDEX booking_pending_search;
 ALTER TABLE bookings DROP COLUMN dispatch,DROP COLUMN series_id,DROP COLUMN gross_amount,DROP COLUMN unit_rate,DROP COLUMN attendance`);
  }
}
