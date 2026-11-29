import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCatalogTables1700000002000 implements MigrationInterface {
  name = 'CreateCatalogTables1700000002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS services (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        code VARCHAR(50) NOT NULL UNIQUE,
        name VARCHAR(150) NOT NULL,
        description TEXT,
        required_cert_code VARCHAR(50) NOT NULL,
        unit_price BIGINT NOT NULL CHECK (unit_price >= 0),
        unit_type VARCHAR(20) NOT NULL DEFAULT 'HOUR' CHECK (unit_type IN ('HOUR', 'SHIFT', 'SESSION')),
        min_duration_hours SMALLINT NOT NULL DEFAULT 1 CHECK (min_duration_hours >= 1),
        cancellation_policy JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS promotions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        code VARCHAR(50) NOT NULL UNIQUE,
        name VARCHAR(150) NOT NULL,
        discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('PERCENT', 'FIXED')),
        discount_value BIGINT NOT NULL CHECK (discount_value >= 0),
        start_at TIMESTAMPTZ,
        end_at TIMESTAMPTZ,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS promotions;`);
    await queryRunner.query(`DROP TABLE IF EXISTS services;`);
  }
}
