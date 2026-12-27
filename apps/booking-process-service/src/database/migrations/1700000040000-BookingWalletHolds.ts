import { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingWalletHolds1700000040000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE bookings DROP CONSTRAINT bookings_payment_status_check,
        ADD CONSTRAINT bookings_payment_status_check CHECK (
          payment_status IN ('UNPAID','PAID','REFUNDED','HELD','RELEASED')
        )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Do not downgrade while funds are still held.
    await queryRunner.query(
      "UPDATE bookings SET payment_status='UNPAID' WHERE payment_status='RELEASED'",
    );
    await queryRunner.query(`
      ALTER TABLE bookings DROP CONSTRAINT bookings_payment_status_check,
        ADD CONSTRAINT bookings_payment_status_check CHECK (
          payment_status IN ('UNPAID','PAID','REFUNDED')
        )
    `);
  }
}
