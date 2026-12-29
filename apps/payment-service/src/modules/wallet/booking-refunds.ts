import { EntityManager } from 'typeorm';
import { AppException } from '@app/common';
import type { CloseBooking } from './booking-ledger';
import { lock, post } from './wallet-posting';
import { WalletTransactionEntity as Entry } from './entities/wallet-transaction.entity';

export const conflict = () =>
  new AppException(409, 'FUNDS_CONFLICT', 'Khoản thanh toán không khớp hoặc đã được xử lý');

export interface Source {
  booking_id: string;
  customer_id: string;
  amount: string;
  code: string;
  provider: 'PAYOS' | 'WALLET';
  purpose: 'deposit' | 'balance' | 'debt';
}

export async function creditRefund(m: EntityManager, id: string, customer: string, amount: number) {
  const reference = 'REFUND-' + id;
  await post(m, await lock(m, customer), amount, reference, 'Hoàn tiền lịch chăm sóc', 'REFUND');
  await m.query(
    "UPDATE booking_refunds SET destination='WALLET',reference=$2,completed_at=now() WHERE id=$1",
    [id, reference],
  );
}

export async function refund(
  m: EntityManager,
  src: Source,
  amount: number,
  reason: string,
  choice?: 'BANK' | 'WALLET',
) {
  if (!amount) return;
  if (amount < 0 || amount > Number(src.amount)) throw conflict();
  const [r] = await m.query(
    `INSERT INTO booking_refunds(booking_id,customer_id,code,amount,reason)
 VALUES($1,$2,$3,$4,$5) RETURNING id`,
    [src.booking_id, src.customer_id, src.code, amount, reason],
  );
  // Bank details must come from the authenticated customer.
  if (src.provider === 'WALLET' || choice === 'WALLET')
    await creditRefund(m, r.id, src.customer_id, amount);
}

export async function sources(m: EntityManager, id: string, customer: string): Promise<Source[]> {
  const rows = await m.query(
    `SELECT o.code,o.customer_id,o.provider,o.purpose,a.amount,a.booking_id FROM booking_orders o
 JOIN booking_allocations a USING(code) WHERE a.booking_id=$1 AND o.status='PAID'
 ORDER BY o.purpose='deposit' DESC,o.code`,
    [id],
  );
  if (rows.some((r: Source) => r.customer_id !== customer)) throw conflict();
  return rows;
}

export async function capture(m: EntityManager, src: Source) {
  if (src.provider === 'WALLET' && src.purpose !== 'debt') {
    const result = await m.update(
      Entry,
      { reference: holdRef(src.code, src.booking_id), status: 'PENDING' },
      {
        status: 'COMPLETED',
        description: src.purpose === 'deposit' ? 'Khấu trừ tiền cọc' : 'Thanh toán ca chăm sóc',
      },
    );
    if (!result.affected) throw conflict();
  }
}

export function holdRef(code: string, id: string) {
  return 'HOLD-' + code + '-' + id;
}

export async function settleFunds(m: EntityManager, dto: CloseBooking, charge: number) {
  const [blocked] = await m.query(
    `SELECT 1 FROM booking_outcomes WHERE booking_id=$1
 UNION ALL SELECT 1 FROM booking_allocations JOIN booking_orders USING(code)
 WHERE booking_id=$1 AND status='PENDING'`,
    [dto.bookingId],
  );
  if (blocked) throw conflict();
  const rows = await sources(m, dto.bookingId, dto.customerId);
  const deposit = dto.deposit ?? 0;
  const balance = dto.provider === 'CASH' ? 0 : Math.max(0, dto.original - dto.discount - deposit);
  const held = rows.find((r) => r.purpose === 'balance');
  if (
    Number(rows.find((r) => r.purpose === 'deposit')?.amount ?? 0) !== deposit ||
    Number(held?.amount ?? 0) !== balance ||
    (held && held.provider !== dto.provider)
  )
    throw new AppException(409, 'HOLD_REQUIRED', 'Không tìm thấy khoản giữ phù hợp');
  let remaining = charge;
  for (const row of rows) {
    await capture(m, row);
    const used = Math.min(remaining, Number(row.amount));
    remaining -= used;
    await refund(m, row, Number(row.amount) - used, 'Hoàn phần vượt giá trị thực tế của ca');
  }
  if (remaining && dto.provider !== 'CASH') throw conflict();
}
