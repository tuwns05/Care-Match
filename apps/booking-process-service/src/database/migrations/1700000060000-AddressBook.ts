import { MigrationInterface, QueryRunner } from 'typeorm';
export class AddressBook1700000060000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE customer_addresses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),customer_id uuid NOT NULL,
 label varchar(60) NOT NULL,address varchar(500) NOT NULL,
 lat double precision NOT NULL CHECK(lat BETWEEN -90 AND 90),
 lon double precision NOT NULL CHECK(lon BETWEEN -180 AND 180),
 is_default boolean NOT NULL DEFAULT false,updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(customer_id,address,lat,lon));
 CREATE UNIQUE INDEX one_default_address ON customer_addresses(customer_id) WHERE is_default;
 CREATE INDEX booking_recent_addresses ON bookings(customer_id,created_at DESC);`);
  }
  async down(q: QueryRunner) {
    await q.query('DROP INDEX booking_recent_addresses; DROP TABLE customer_addresses');
  }
}
