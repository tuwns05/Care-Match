import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCareRecordsTable1700000015000 implements MigrationInterface {
  name = 'CreateCareRecordsTable1700000015000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS care_records (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id UUID NOT NULL,
        caregiver_id UUID NOT NULL,
        patient_id UUID NULL,
        note_type VARCHAR(30) NOT NULL
          CHECK (note_type IN ('MEDICATION', 'MEAL', 'EXERCISE', 'OBSERVATION', 'INCIDENT')),
        vital_signs JSONB NULL,
        content TEXT NOT NULL,
        recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION set_care_records_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trg_care_records_updated_at ON care_records;
      CREATE TRIGGER trg_care_records_updated_at
        BEFORE UPDATE ON care_records
        FOR EACH ROW
        EXECUTE FUNCTION set_care_records_updated_at();
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_care_records_booking_recorded
        ON care_records (booking_id, recorded_at ASC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER IF EXISTS trg_care_records_updated_at ON care_records;`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS set_care_records_updated_at();`);
    await queryRunner.query(`DROP TABLE IF EXISTS care_records;`);
  }
}
