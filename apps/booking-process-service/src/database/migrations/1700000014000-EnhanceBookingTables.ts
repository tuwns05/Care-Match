import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnhanceBookingTables1700000014000 implements MigrationInterface {
  name = 'EnhanceBookingTables1700000014000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings
        ADD COLUMN IF NOT EXISTS schedule_id UUID NULL,
        ADD COLUMN IF NOT EXISTS payment_provider VARCHAR(20) NOT NULL DEFAULT 'WALLET',
        ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) NOT NULL DEFAULT 'UNPAID'
          CHECK (payment_status IN ('UNPAID', 'PAID', 'REFUNDED')),
        ADD COLUMN IF NOT EXISTS payment_url TEXT NULL,
        ADD COLUMN IF NOT EXISTS match_mode VARCHAR(20) NULL,
        ADD COLUMN IF NOT EXISTS candidate_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS current_candidate_index INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS current_invited_caregiver_id UUID NULL,
        ADD COLUMN IF NOT EXISTS cancel_reason TEXT NULL,
        ADD COLUMN IF NOT EXISTS cancelled_by UUID NULL,
        ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ NULL,
        ADD COLUMN IF NOT EXISTS checked_out_at TIMESTAMPTZ NULL;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_bookings_caregiver_id
        ON bookings (caregiver_id);
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_bookings_current_invited_caregiver_id
        ON bookings (current_invited_caregiver_id)
        WHERE current_invited_caregiver_id IS NOT NULL;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION set_bookings_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trg_bookings_updated_at ON bookings;
      CREATE TRIGGER trg_bookings_updated_at
        BEFORE UPDATE ON bookings
        FOR EACH ROW
        EXECUTE FUNCTION set_bookings_updated_at();
    `);

    await queryRunner.query(`
      ALTER TABLE booking_status_history
        ADD COLUMN IF NOT EXISTS booking_id UUID NULL,
        ADD COLUMN IF NOT EXISTS from_status VARCHAR(30) NULL,
        ADD COLUMN IF NOT EXISTS to_status VARCHAR(30) NULL,
        ADD COLUMN IF NOT EXISTS changed_by UUID NULL,
        ADD COLUMN IF NOT EXISTS reason TEXT NULL;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_booking_status_history_booking_id
        ON booking_status_history (booking_id, created_at ASC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_booking_status_history_booking_id;`);
    await queryRunner.query(`
      ALTER TABLE booking_status_history
        DROP COLUMN IF EXISTS reason,
        DROP COLUMN IF EXISTS changed_by,
        DROP COLUMN IF EXISTS to_status,
        DROP COLUMN IF EXISTS from_status,
        DROP COLUMN IF EXISTS booking_id;
    `);

    await queryRunner.query(`DROP TRIGGER IF EXISTS trg_bookings_updated_at ON bookings;`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS set_bookings_updated_at();`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_bookings_current_invited_caregiver_id;`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_bookings_caregiver_id;`);
    await queryRunner.query(`
      ALTER TABLE bookings
        DROP COLUMN IF EXISTS checked_out_at,
        DROP COLUMN IF EXISTS checked_in_at,
        DROP COLUMN IF EXISTS cancelled_by,
        DROP COLUMN IF EXISTS cancel_reason,
        DROP COLUMN IF EXISTS current_invited_caregiver_id,
        DROP COLUMN IF EXISTS current_candidate_index,
        DROP COLUMN IF EXISTS candidate_ids,
        DROP COLUMN IF EXISTS match_mode,
        DROP COLUMN IF EXISTS payment_url,
        DROP COLUMN IF EXISTS payment_status,
        DROP COLUMN IF EXISTS payment_provider,
        DROP COLUMN IF EXISTS schedule_id;
    `);
  }
}
