import { MigrationInterface, QueryRunner } from 'typeorm';
export class InstantSlots1700000056000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`ALTER TABLE schedules ADD COLUMN instant boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX instant_booking ON schedules(booking_id) WHERE instant`);
  }
  async down(q: QueryRunner) {
    await q.query('ALTER TABLE schedules DROP COLUMN instant');
  }
}
