import { MigrationInterface, QueryRunner } from 'typeorm';

export class BookedInterval1700000042000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE schedules ADD COLUMN booked_start timestamptz, ADD COLUMN booked_end timestamptz,
        ADD CONSTRAINT valid_booked_interval CHECK (
          (booked_start IS NULL AND booked_end IS NULL) OR
          (booked_start IS NOT NULL AND booked_end IS NOT NULL AND
            start_time <= booked_start AND booked_start < booked_end AND booked_end <= end_time)
        )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE schedules DROP COLUMN booked_start, DROP COLUMN booked_end',
    );
  }
}
