import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEkycTables1700000009000 implements MigrationInterface {
  name = 'CreateEkycTables1700000009000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS ekyc_verifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL UNIQUE,
        id_number VARCHAR(20) NOT NULL,
        full_name VARCHAR(150) NOT NULL,
        date_of_birth DATE NOT NULL,
        front_image TEXT NOT NULL,
        back_image TEXT NOT NULL,
        selfie_image TEXT NOT NULL,
        provider VARCHAR(30) NOT NULL DEFAULT 'local',
        liveness_score NUMERIC(4,2) NOT NULL DEFAULT 0.00,
        face_match_score NUMERIC(4,2) NOT NULL DEFAULT 0.00,
        status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED')),
        failure_reason TEXT,
        verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_ekyc_verifications_status ON ekyc_verifications (status);`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS ekyc_verifications;`);
  }
}
