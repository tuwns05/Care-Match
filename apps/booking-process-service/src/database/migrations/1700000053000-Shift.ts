import { MigrationInterface, QueryRunner } from 'typeorm';
export class Shift1700000053000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      'ALTER TABLE bookings ADD COLUMN shift jsonb; CREATE TABLE shift_templates(service_id uuid PRIMARY KEY,fields jsonb NOT NULL)',
    );
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE shift_templates;ALTER TABLE bookings DROP COLUMN shift');
  }
}
