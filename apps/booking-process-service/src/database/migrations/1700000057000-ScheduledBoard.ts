import { MigrationInterface, QueryRunner } from 'typeorm';
export class ScheduledBoard1700000057000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE booking_rule_history (id bigserial PRIMARY KEY, changed_by uuid NOT NULL, settings jsonb NOT NULL, changed_at timestamptz NOT NULL DEFAULT now());
 CREATE INDEX scheduled_board ON bookings(start_time) WHERE dispatch->'scheduled' IS NOT NULL AND status IN ('SEARCHING_CAREGIVER','WAITING_CAREGIVER','CONFIRMED');`);
  }
  async down(q: QueryRunner) {
    await q.query('DROP INDEX scheduled_board;DROP TABLE booking_rule_history');
  }
}
