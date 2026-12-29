import { MigrationInterface, QueryRunner } from 'typeorm';
export class BookingBilling1700000058000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE bookings ADD COLUMN billing jsonb');
    await q.query(
      "CREATE INDEX booking_collections ON bookings ((billing->>'expiresAt')) WHERE billing->>'stage' IN ('PENDING','DEPOSIT')",
    );
  }
  async down(q: QueryRunner) {
    await q.query('ALTER TABLE bookings DROP COLUMN billing');
  }
}
