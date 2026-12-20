import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSchedulesTable1700000013000 implements MigrationInterface {
  name = 'CreateSchedulesTable1700000013000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS schedules (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        caregiver_id UUID NOT NULL,
        work_date DATE NOT NULL,
        start_time TIMESTAMPTZ NOT NULL,
        end_time TIMESTAMPTZ NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE'
          CHECK (status IN ('AVAILABLE', 'HELD', 'BOOKED')),
        booking_id UUID NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CHECK (end_time > start_time)
      );
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION set_schedules_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trg_schedules_updated_at ON schedules;
      CREATE TRIGGER trg_schedules_updated_at
        BEFORE UPDATE ON schedules
        FOR EACH ROW
        EXECUTE FUNCTION set_schedules_updated_at();
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_schedules_caregiver_date_status
        ON schedules (caregiver_id, work_date, status);
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_schedules_time_status
        ON schedules (start_time, end_time, status);
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_schedules_booking_id
        ON schedules (booking_id)
        WHERE booking_id IS NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER IF EXISTS trg_schedules_updated_at ON schedules;`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS set_schedules_updated_at();`);
    await queryRunner.query(`DROP TABLE IF EXISTS schedules;`);
  }
}
