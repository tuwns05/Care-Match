import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePaymentTables1700000020000 implements MigrationInterface {
  name = 'CreatePaymentTables1700000020000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id UUID NOT NULL,
        customer_id UUID NOT NULL,
        amount BIGINT NOT NULL CHECK (amount > 0),
        provider VARCHAR(30) NOT NULL,
        transaction_ref VARCHAR(100) NOT NULL UNIQUE,
        payment_url TEXT,
        status VARCHAR(30) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED', 'REFUND_PENDING', 'REFUNDED')),
        provider_payload JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON payments (booking_id);`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_payments_customer_id ON payments (customer_id);`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (status);`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS wallets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL UNIQUE,
        balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
        currency VARCHAR(3) NOT NULL DEFAULT 'VND',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS wallet_transactions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL,
        type VARCHAR(30) NOT NULL CHECK (type IN ('TOP_UP', 'WITHDRAWAL', 'PAYMENT', 'REFUND')),
        status VARCHAR(30) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED', 'REJECTED', 'CANCELLED')),
        amount BIGINT NOT NULL CHECK (amount > 0),
        balance_before BIGINT,
        balance_after BIGINT,
        reference VARCHAR(100) NOT NULL UNIQUE,
        provider VARCHAR(30),
        description TEXT,
        bank_info JSONB,
        metadata JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_id ON wallet_transactions (user_id);`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_wallet_transactions_type ON wallet_transactions (type);`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_wallet_transactions_status ON wallet_transactions (status);`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS wallet_transactions;`);
    await queryRunner.query(`DROP TABLE IF EXISTS wallets;`);
    await queryRunner.query(`DROP TABLE IF EXISTS payments;`);
  }
}
