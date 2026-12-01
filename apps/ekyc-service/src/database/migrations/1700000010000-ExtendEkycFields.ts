import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExtendEkycFields1700000010000 implements MigrationInterface {
  name = 'ExtendEkycFields1700000010000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ekyc_verifications
        ADD COLUMN IF NOT EXISTS address TEXT,
        ADD COLUMN IF NOT EXISTS issue_date DATE,
        ADD COLUMN IF NOT EXISTS issue_place VARCHAR(200),
        ADD COLUMN IF NOT EXISTS liveness_challenges JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS ocr_snapshot JSONB,
        ADD COLUMN IF NOT EXISTS review_reason TEXT;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ekyc_verifications
        DROP COLUMN IF EXISTS review_reason,
        DROP COLUMN IF EXISTS ocr_snapshot,
        DROP COLUMN IF EXISTS liveness_challenges,
        DROP COLUMN IF EXISTS issue_place,
        DROP COLUMN IF EXISTS issue_date,
        DROP COLUMN IF EXISTS address;
    `);
  }
}
