import { MigrationInterface, QueryRunner } from 'typeorm';
export class PromotionLimit1700000052000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      'ALTER TABLE promotions ADD COLUMN once_per_customer boolean NOT NULL DEFAULT false',
    );
  }
  async down(q: QueryRunner) {
    await q.query('ALTER TABLE promotions DROP COLUMN once_per_customer');
  }
}
