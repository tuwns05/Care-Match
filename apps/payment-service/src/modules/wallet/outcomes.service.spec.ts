import { DataSource } from 'typeorm';
import { OutcomesService } from './outcomes.service';
import { WalletEntity } from './entities/wallet.entity';
import { platformId } from './wallet-posting';

const dto = {
  customerId: 'customer',
  caregiverId: 'worker',
  amount: 50000,
  bookingId: 'shift',
  consent: true,
};

function fixture() {
  const wallets: Record<string, Partial<WalletEntity>> = {};
  const refunds: Record<string, string | number>[] = [];
  let outcome: Record<string, unknown> | undefined;
  const manager = {
    createQueryBuilder() {
      return {
        insert() {
          return this;
        },
        into() {
          return this;
        },
        values() {
          return this;
        },
        orIgnore() {
          return this;
        },
        execute: jest.fn(),
      };
    },
    async findOneOrFail(_: unknown, { where: { userId } }: { where: { userId: string } }) {
      return (wallets[userId] ??= {
        userId,
        balance: userId === 'customer' ? '10000' : '0',
        debt: '0',
      });
    },
    save: jest.fn(),
    insert: jest.fn(),
    async query(sql: string, p: (string | number)[]) {
      if (sql.startsWith('SELECT * FROM booking_outcomes')) return outcome ? [outcome] : [];
      if (sql.startsWith('INSERT INTO booking_outcomes')) {
        const [
          booking_id,
          customer_id,
          caregiver_id,
          kind,
          charge,
          compensation,
          due,
          consent,
          reason,
        ] = p;
        outcome = {
          booking_id,
          customer_id,
          caregiver_id,
          kind,
          charge,
          compensation,
          due,
          consent,
          reason,
        };
      }
      if (sql.startsWith('UPDATE booking_outcomes') && outcome) outcome.reversed_at = new Date();
      if (sql.startsWith('INSERT INTO booking_refunds')) {
        refunds.push({ id: 'refund', customer_id: p[1], amount: p[2] });
        return refunds;
      }
      if (sql.startsWith('SELECT * FROM booking_refunds'))
        return refunds.filter((r) => r.customer_id === p[1]);
      if (sql.startsWith('SELECT reference FROM booking_refunds WHERE id'))
        return refunds.filter((r) => r.destination === 'BANK');
      if (sql.startsWith('UPDATE booking_refunds SET destination='))
        refunds[0].destination = sql.includes('BANK') ? 'BANK' : 'WALLET';
      if (sql.startsWith('UPDATE booking_refunds SET completed_at')) refunds[0].reference = p[1];
      return [];
    },
  };
  const db = { transaction: (cb: (m: typeof manager) => unknown) => cb(manager) };
  return { service: new OutcomesService(db as unknown as DataSource), wallets, refunds };
}

describe('Customer absence decisions', () => {
  it.each([true, false])(
    'pays compensation once and only charges with consent=%s',
    async (consent) => {
      const { service, wallets, refunds } = fixture();
      const decision = { ...dto, consent };
      const first = await service.resolve(decision);
      expect(first.due).toBe(consent ? 40000 : 50000);
      expect(await service.resolve(decision)).toEqual(first);
      expect(wallets.worker.balance).toBe('25000');
      expect(wallets.customer.balance).toBe(consent ? '0' : '10000');
      expect(wallets[platformId].debt).toBe(consent ? '15000' : '25000');
      const appeal = { ...dto, reason: 'Duyệt khiếu nại' };
      await service.reverse(appeal);
      await service.reverse(appeal);
      expect(wallets.customer.balance).toBe('10000');
      expect(wallets.worker.balance).toBe('25000');
      expect(wallets[platformId].debt).toBe('25000');
      expect(refunds).toHaveLength(consent ? 1 : 0);
      await expect(service.resolve(decision)).rejects.toThrow();
    },
  );
  it('does not allow another customer to choose a refund or an admin to replace a posted reference', async () => {
    const { service, refunds } = fixture();
    refunds.push({ id: 'refund', customer_id: 'customer', amount: 50000 });
    const choice = { destination: 'BANK', bankInfo: 'test bank' } as const;
    await expect(service.choose('other', 'refund', choice)).rejects.toThrow();
    await expect(service.reconcile('admin', 'refund', 'ref')).rejects.toThrow();
    await service.choose('customer', 'refund', choice);
    await expect(service.choose('customer', 'refund', { destination: 'WALLET' })).rejects.toThrow();
    await service.reconcile('admin', 'refund', 'ref');
    await service.reconcile('admin', 'refund', 'ref');
    await expect(service.reconcile('admin', 'refund', 'different')).rejects.toThrow();
  });
});
