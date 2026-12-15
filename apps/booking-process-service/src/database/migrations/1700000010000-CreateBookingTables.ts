import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBookingTables1700000010000 implements MigrationInterface {
  name = 'CreateBookingTables1700000010000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS bookings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        customer_id UUID NOT NULL,
        patient_id UUID NOT NULL,
        service_id UUID NOT NULL,
        caregiver_id UUID,
        symptom_note TEXT NOT NULL,
        start_time TIMESTAMPTZ NOT NULL,
        end_time TIMESTAMPTZ NOT NULL,
        service_address TEXT NOT NULL,
        service_lat DOUBLE PRECISION,
        service_lon DOUBLE PRECISION,
        promotion_code VARCHAR(50),
        total_amount BIGINT NOT NULL CHECK (total_amount > 0),
        status VARCHAR(30) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_bookings_customer_id ON bookings(customer_id);`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS booking_status_history (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS booking_status_history;`);
    await queryRunner.query(`DROP TABLE IF EXISTS bookings;`);
  }
}
