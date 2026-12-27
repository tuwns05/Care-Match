import { MigrationInterface, QueryRunner } from 'typeorm';
export class BookingCharges1700000052000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
 ALTER TABLE bookings DROP CONSTRAINT bookings_total_amount_check,
 ADD CONSTRAINT bookings_total_amount_check CHECK(total_amount>=0),
 ADD COLUMN cancellation_fee bigint NOT NULL DEFAULT 0,
 ADD COLUMN voucher_reserved boolean NOT NULL DEFAULT false;
 CREATE UNIQUE INDEX booking_single_voucher ON bookings(customer_id,upper(promotion_code)) WHERE voucher_reserved AND promotion_code IS NOT NULL;`);
  }
  async down(q: QueryRunner) {
    await q.query(`DROP INDEX booking_single_voucher;
 ALTER TABLE bookings DROP COLUMN cancellation_fee,DROP COLUMN voucher_reserved,DROP CONSTRAINT bookings_total_amount_check,
 ADD CONSTRAINT bookings_total_amount_check CHECK(total_amount>0);`);
  }
}
