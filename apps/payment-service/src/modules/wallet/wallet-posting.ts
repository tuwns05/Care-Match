import { EntityManager } from 'typeorm';
import { WalletEntity as Wallet } from './entities/wallet.entity';
import { WalletTransactionEntity as Entry } from './entities/wallet-transaction.entity';
import { net } from './ledger.policy';
export const platformId = '00000000-0000-0000-0000-000000000001';
export async function lock(m: EntityManager, userId: string) {
  await m
    .createQueryBuilder()
    .insert()
    .into(Wallet)
    .values({ userId, balance: '0', currency: 'VND' })
    .orIgnore()
    .execute();
  return m.findOneOrFail(Wallet, { where: { userId }, lock: { mode: 'pessimistic_write' } });
}
export async function post(
  m: EntityManager,
  w: Wallet,
  delta: number,
  reference: string,
  description: string,
  type: Entry['type'],
) {
  if (delta === 0) return;
  const old = w.balance;
  const next = net(Number(old), Number(w.debt), delta);
  w.balance = String(next.balance);
  w.debt = String(next.debt);
  await m.save(w);
  await m.insert(Entry, {
    userId: w.userId,
    amount: String(Math.abs(delta)),
    reference,
    balanceBefore: old,
    balanceAfter: w.balance,
    metadata: { debt: next.debt, delta },
    description,
    type,
    status: 'COMPLETED',
    provider: 'INTERNAL',
  });
}
