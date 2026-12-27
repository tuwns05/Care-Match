import { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingArrival1700000041000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings ADD COLUMN requires_arrival boolean NOT NULL DEFAULT false,
        ADD COLUMN arrived_at timestamptz
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("UPDATE bookings SET status = 'CONFIRMED' WHERE status = 'ARRIVED'");
    await queryRunner.query(
      'ALTER TABLE bookings DROP COLUMN requires_arrival, DROP COLUMN arrived_at',
    );
  }
}
