import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProfileTables1700000003000 implements MigrationInterface {
  name = 'CreateProfileTables1700000003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS patients (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        customer_id UUID NOT NULL,
        full_name VARCHAR(150) NOT NULL,
        relationship VARCHAR(50),
        date_of_birth DATE,
        gender VARCHAR(20) CHECK (gender IN ('MALE', 'FEMALE', 'OTHER')),
        underlying_conditions TEXT,
        allergies TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_patients_customer_id ON patients (customer_id);`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS caregivers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL UNIQUE,
        major VARCHAR(30) NOT NULL CHECK (major IN ('DOCTOR', 'NURSE', 'THERAPIST', 'CAREGIVER')),
        department VARCHAR(150) NOT NULL,
        experience_years SMALLINT NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
        skills_description TEXT NOT NULL,
        certificates JSONB NOT NULL DEFAULT '[]'::jsonb,
        base_address TEXT NOT NULL,
        base_lat DOUBLE PRECISION NOT NULL,
        base_lon DOUBLE PRECISION NOT NULL,
        rating_avg NUMERIC(3,2) NOT NULL DEFAULT 0.00,
        rating_count INTEGER NOT NULL DEFAULT 0,
        status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'PAUSED', 'SUSPENDED')),
        approval_reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_caregivers_status_updated ON caregivers (status, updated_at);`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_caregivers_major ON caregivers (major);`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS feedbacks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id UUID NOT NULL,
        customer_id UUID NOT NULL,
        caregiver_id UUID NOT NULL REFERENCES caregivers(id) ON DELETE CASCADE,
        type VARCHAR(20) NOT NULL CHECK (type IN ('REVIEW', 'COMPLAINT')),
        rating SMALLINT CHECK (rating BETWEEN 1 AND 5),
        comment TEXT,
        status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED')),
        resolution_note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (booking_id, type)
      );
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_feedbacks_caregiver_id ON feedbacks (caregiver_id);`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS feedbacks;`);
    await queryRunner.query(`DROP TABLE IF EXISTS caregivers;`);
    await queryRunner.query(`DROP TABLE IF EXISTS patients;`);
  }
}
