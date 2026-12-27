import { MigrationInterface, QueryRunner } from 'typeorm';
export class Attendance1700000051000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE booking_incidents(
 booking_id uuid REFERENCES bookings(id) ON DELETE CASCADE, caregiver_id uuid NOT NULL,
 points integer NOT NULL, at timestamptz NOT NULL DEFAULT now(), reason text NOT NULL,
 waived_by uuid, PRIMARY KEY(booking_id,caregiver_id));
 CREATE INDEX incident_history ON booking_incidents(caregiver_id,at);`);
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE booking_incidents');
  }
}
