import { DataSource } from 'typeorm';
import { WalletService } from './wallet.service';
import { WalletEntity } from './entities/wallet.entity';
import { WalletTransactionEntity } from './entities/wallet-transaction.entity';

function fixture(balance = 500_000) {
  const wallet = { balance: String(balance) };
  const ledger = new Map<string, WalletTransactionEntity>();
  const payments = { insert: jest.fn() };
  const wallets = { findOne: async () => wallet, save: jest.fn() };
  const transactions = {
    findOne: async ({ where }: { where: { reference: string } }) => ledger.get(where.reference),
    insert: async (tx: WalletTransactionEntity) => ledger.set(tx.reference, tx),
    save: async (tx: WalletTransactionEntity) => ledger.set(tx.reference, tx),
  };
  const manager = {
    getRepository: (entity: unknown) =>
      entity === WalletEntity
        ? wallets
        : entity === WalletTransactionEntity
          ? transactions
          : payments,
  };
  const dataSource = {
    transaction: (callback: (m: typeof manager) => unknown) => callback(manager),
  } as unknown as DataSource;
  const service = new WalletService(
    wallets as never,
    transactions as never,
    dataSource,
    {} as never,
  );
  const apply = (action: 'hold' | 'capture' | 'release', amount = 300_000, bookingId = 'b') =>
    service.bookingFunds({ bookingId, amount, customerId: 'c', action });
  return { apply, wallet, payments, ledger };
}

describe('wallet booking reservations', () => {
  it('does not allow a second booking to spend reserved funds', async () => {
    const { apply, wallet, payments } = fixture();
    await apply('hold');
    await apply('hold');
    await expect(apply('hold', 300_000, 'b2')).rejects.toThrow();
    expect(wallet.balance).toBe('200000');
    expect(payments.insert).not.toHaveBeenCalled();
  });

  it('captures once without debiting twice and prevents a late release', async () => {
    const { apply, wallet, payments } = fixture();
    await apply('hold');
    await apply('capture');
    await apply('capture');
    await expect(apply('release')).rejects.toThrow();
    expect(payments.insert).toHaveBeenCalledTimes(1);
    expect(wallet.balance).toBe('200000');
  });

  it('restores available funds exactly once and rejects a late capture', async () => {
    const { apply, wallet, payments } = fixture();
    await apply('hold');
    await apply('release');
    await apply('release');
    await expect(apply('capture')).rejects.toThrow();
    expect(wallet.balance).toBe('500000');
    expect(payments.insert).not.toHaveBeenCalled();
  });

  it('prevents an out-of-order hold after cancellation', async () => {
    const { apply, wallet } = fixture();
    await apply('release');
    await expect(apply('hold')).rejects.toThrow();
    expect(wallet.balance).toBe('500000');
  });

  it('rejects changed amount and capture without a hold', async () => {
    const { apply, wallet } = fixture();
    await expect(apply('capture')).rejects.toThrow();
    await apply('hold');
    await expect(apply('capture', 1)).rejects.toThrow();
    await expect(apply('release', 1)).rejects.toThrow();
    expect(wallet.balance).toBe('200000');
  });
});
