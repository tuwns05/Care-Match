import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCertificateVerification1700000011000 implements MigrationInterface {
  name = 'AddCertificateVerification1700000011000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE caregivers
        ADD COLUMN IF NOT EXISTS approved_by UUID,
        ADD COLUMN IF NOT EXISTS verification_snapshot JSONB;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS certificate_verifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        caregiver_id UUID NOT NULL REFERENCES caregivers(id) ON DELETE CASCADE,
        cert_code VARCHAR(60),
        cert_number VARCHAR(120) NOT NULL,
        normalized_cert_number VARCHAR(120) NOT NULL,
        issuing_authority VARCHAR(150),
        source_portal VARCHAR(60),
        status VARCHAR(30) NOT NULL DEFAULT 'CHECKING'
          CHECK (status IN ('CHECKING', 'MATCH', 'NAME_MISMATCH', 'NOT_FOUND', 'UNABLE_TO_CHECK')),
        expected_name VARCHAR(150),
        name_source VARCHAR(20) CHECK (name_source IN ('EKYC', 'AUTH')),
        matched_data JSONB,
        specialty_warning BOOLEAN NOT NULL DEFAULT FALSE,
        portal_url TEXT,
        error_message TEXT,
        checked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_cert_verifications_caregiver_created
        ON certificate_verifications (caregiver_id, created_at DESC);
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_cert_verifications_status_created
        ON certificate_verifications (status, created_at);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS certificate_verifications;`);
    await queryRunner.query(`
      ALTER TABLE caregivers
        DROP COLUMN IF EXISTS verification_snapshot,
        DROP COLUMN IF EXISTS approved_by;
    `);
  }
}
