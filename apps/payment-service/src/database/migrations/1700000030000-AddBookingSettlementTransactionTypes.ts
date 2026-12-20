import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBookingSettlementTransactionTypes1700000030000 implements MigrationInterface {
  name = 'AddBookingSettlementTransactionTypes1700000030000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE wallet_transactions
      DROP CONSTRAINT IF EXISTS wallet_transactions_type_check;
    `);
    await queryRunner.query(`
      ALTER TABLE wallet_transactions
      ADD CONSTRAINT wallet_transactions_type_check
      CHECK (type IN (
        'TOP_UP',
        'WITHDRAWAL',
        'PAYMENT',
        'REFUND',
        'BOOKING_PAYOUT',
        'PLATFORM_FEE'
      ));
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE wallet_transactions
      DROP CONSTRAINT IF EXISTS wallet_transactions_type_check;
    `);
    await queryRunner.query(`
      ALTER TABLE wallet_transactions
      ADD CONSTRAINT wallet_transactions_type_check
      CHECK (type IN ('TOP_UP', 'WITHDRAWAL', 'PAYMENT', 'REFUND'));
    `);
  }
}
