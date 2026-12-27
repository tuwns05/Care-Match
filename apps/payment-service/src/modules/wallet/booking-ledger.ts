import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  ValidateNested,
  IsUUID,
  IsInt,
  Min,
  Max,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AppException } from '@app/common';
import { WalletEntity as Wallet } from './entities/wallet.entity';
import { WalletTransactionEntity as Entry } from './entities/wallet-transaction.entity';
import { PaymentEntity as Payment } from '../payments/entities/payment.entity';
import { missing, net, split } from './ledger.policy';

export const platformId = '00000000-0000-0000-0000-000000000001';
export class Quote {
  @IsUUID() bookingId: string;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) gross: number;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) discount: number;
}
export class Commitments {
  @IsUUID() caregiverId: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(366)
  @ValidateNested({ each: true })
  @Type(() => Quote)
  quotes: Quote[];
  @IsIn(['reserve', 'release']) action: 'reserve' | 'release';
}
export class CloseBooking extends Quote {
  @IsUUID() caregiverId: string;
  @IsUUID() customerId: string;
  @IsIn(['WALLET', 'CASH']) provider: 'WALLET' | 'CASH';
  @IsIn(['fee', 'complete']) kind: 'fee' | 'complete';
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) original: number;
}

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
export async function obligations(m: EntityManager, user: string) {
  const [r] = await m.query(
    `SELECT
 (SELECT coalesce(sum(held),0) FROM payout_windows WHERE caregiver_id=$1 AND status='waiting') AS waiting,
 (SELECT coalesce(sum(held),0) FROM payout_windows WHERE caregiver_id=$1 AND status='disputed') AS disputed,
 (SELECT coalesce(sum(customer_due),0) FROM booking_accounts WHERE customer_id=$1 AND customer_due>0) AS due,
 (SELECT coalesce(sum(customer_due),0) FROM booking_accounts WHERE caregiver_id=$1 AND customer_due>0) AS pending,
 (SELECT coalesce(sum(fee),0) FROM cash_commitments WHERE caregiver_id=$1) AS reserved`,
    [user],
  );
  return {
    waitingIncome: Number(r.waiting),
    disputedIncome: Number(r.disputed),
    customerDue: Number(r.due),
    pendingFees: Number(r.pending),
    committedFees: Number(r.reserved),
  };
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

// Deposits are applied to debt while the caller still holds the wallet row lock.
export async function applyDebt(m: EntityManager, w: Wallet) {
  if (Number(w.debt) > 0 && Number(w.balance) > 0) {
    const amount = Math.min(Number(w.balance), Number(w.debt));
    w.balance = String(Number(w.balance) - amount);
    w.debt = String(Number(w.debt) - amount);
    await m.save(w);
  }
  if (!Number(w.balance)) return;
  const rows = await m.query(
    'SELECT * FROM booking_accounts WHERE customer_id=$1 AND customer_due>0 ORDER BY created_at FOR UPDATE',
    [w.userId],
  );
  for (const r of rows) {
    const paid = Math.min(Number(w.balance), Number(r.customer_due));
    if (!paid) break;
    const reference = 'DEBT-' + r.booking_id + '-' + r.customer_due;
    await post(m, w, -paid, reference, 'Thanh toán nợ phí hủy', 'PAYMENT');
    const recipient = await lock(m, r.caregiver_id);
    await post(
      m,
      recipient,
      paid,
      'PAY-' + reference,
      'Nhận phí hủy khách đã thanh toán',
      'BOOKING_PAYOUT',
    );
    await m.query('UPDATE booking_accounts SET customer_due=customer_due-$1 WHERE booking_id=$2', [
      paid,
      r.booking_id,
    ]);
  }
}

@Injectable()
export class BookingLedger {
  constructor(private db: DataSource) {}
  settled(ids: string[]) {
    return this.db.query(
      `SELECT a.booking_id AS id,a.customer_id AS "customerId",a.caregiver_id AS "caregiverId",a.provider,a.charge AS amount,
 a.created_at AS "completedAt"
 FROM booking_accounts a
 WHERE a.kind='complete' AND a.booking_id=ANY($1::uuid[])`,
      [ids],
    );
  }
  async checkCustomer(user: string) {
    const { customerDue } = await obligations(this.db.manager, user);
    if (customerDue > 0)
      throw new AppException(
        409,
        'CUSTOMER_DEBT',
        'Vui lòng nạp ' + customerDue + 'đ để trả phí hủy trước khi đặt lịch',
      );
    return { allowed: true };
  }
  commitments(dto: Commitments) {
    return this.db.transaction(async (m) => {
      const w = await lock(m, dto.caregiverId);
      const ids = dto.quotes.map((q) => q.bookingId);
      if (dto.action === 'release') {
        await m.query(
          'DELETE FROM cash_commitments WHERE caregiver_id=$1 AND booking_id=ANY($2::uuid[])',
          [w.userId, ids],
        );
        return { shortfall: 0 };
      }
      const [current] = await m.query(
        'SELECT coalesce(sum(fee),0) AS fee FROM cash_commitments WHERE caregiver_id=$1 AND NOT (booking_id=ANY($2::uuid[]))',
        [w.userId, ids],
      );
      const fees = dto.quotes.map((q) => Math.max(0, split(q.gross, q.discount).platform));
      const shortfall = missing(
        Number(w.balance),
        Number(w.debt),
        Number(current.fee),
        fees.reduce((a, b) => a + b, 0),
      );
      if (shortfall > 0) return { shortfall };
      for (const [index, id] of ids.entries()) {
        const inserted = await m.query(
          `INSERT INTO cash_commitments(booking_id,caregiver_id,fee)
 SELECT $1,$2,$3 WHERE NOT EXISTS (SELECT 1 FROM booking_accounts WHERE booking_id=$1)
 ON CONFLICT(booking_id) DO UPDATE SET fee=excluded.fee WHERE cash_commitments.caregiver_id=excluded.caregiver_id RETURNING booking_id`,
          [id, w.userId, fees[index]],
        );
        if (!inserted.length)
          throw new AppException(409, 'COMMITMENT_CONFLICT', 'Đơn đã được nhận hoặc quyết toán');
      }
      return { shortfall: 0 };
    });
  }
  close(dto: CloseBooking) {
    return this.db.transaction(async (m) => {
      const { bookingId: id, customerId, caregiverId, provider, kind, gross } = dto;
      if (gross > dto.original || dto.discount > dto.original)
        throw new AppException(400, 'INVALID_AMOUNT', 'Giá trị vượt giá gốc');
      if (new Set([customerId, caregiverId, platformId]).size !== 3)
        throw new AppException(400, 'INVALID_PARTIES', 'Tài khoản không hợp lệ');
      await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,2))', [id]);
      const [prior] = await m.query('SELECT * FROM booking_accounts WHERE booking_id=$1', [id]);
      if (prior) {
        if (
          prior.kind !== kind ||
          prior.caregiver_id !== caregiverId ||
          prior.customer_id !== customerId ||
          prior.provider !== provider
        )
          throw new AppException(409, 'CHARGE_CONFLICT', 'Đơn đã quyết toán với thông tin khác');
        return {
          amount: Number(prior.charge),
          caregiverAmount: Number(prior.earnings),
          platformAmount: Number(prior.platform),
          due: Number(prior.customer_due),
        };
      }
      const wallets = new Map<string, Wallet>();
      for (const u of [customerId, caregiverId, platformId].sort())
        wallets.set(u, await lock(m, u));
      const customer = wallets.get(customerId)!,
        cg = wallets.get(caregiverId)!,
        platform = wallets.get(platformId)!;
      const fee = Math.round(dto.original / 10);
      const bill =
        kind === 'fee' ? { charge: fee, earnings: fee, platform: 0 } : split(gross, dto.discount);
      const { charge, earnings } = bill;
      const reserved = provider === 'WALLET' ? Math.max(0, dto.original - dto.discount) : 0;
      if (reserved) {
        const hold = await m.findOne(Entry, {
          where: { reference: 'WALLET-PAY-' + id, userId: customerId, status: 'PENDING' },
          lock: { mode: 'pessimistic_write' },
        });
        if (!hold || Number(hold.amount) !== reserved || hold.metadata?.reserved !== true)
          throw new AppException(409, 'HOLD_REQUIRED', 'Không tìm thấy khoản giữ phù hợp');
        hold.status = charge ? 'COMPLETED' : 'CANCELLED';
        hold.metadata = { ...hold.metadata, reservedAmount: reserved, chargedAmount: charge };
        hold.description =
          kind === 'fee' ? 'Thu phí hủy từ khoản tạm giữ' : 'Thanh toán ca chăm sóc';
        if (charge) hold.amount = String(Math.min(charge, reserved));
        if (reserved > charge) {
          customer.balance = String(Number(customer.balance) + reserved - charge);
          hold.balanceAfter = String(Number(hold.balanceBefore) - charge);
          await m.save(customer);
        }
        await m.save(hold);
      }
      let due = 0;
      if (kind === 'fee' && charge > reserved) {
        const paid = Math.min(Number(customer.balance), charge - reserved);
        due = charge - reserved - paid;
        await post(m, customer, -paid, 'CANCEL-' + id, 'Phí hủy lịch', 'PAYMENT');
      }
      if (provider === 'CASH') {
        await m.query('DELETE FROM cash_commitments WHERE caregiver_id=$1 AND booking_id=$2', [
          caregiverId,
          id,
        ]);
      }
      const delta = earnings - due - (provider === 'CASH' && kind === 'complete' ? charge : 0);
      if (
        kind === 'complete' &&
        provider === 'CASH' &&
        missing(
          Number(cg.balance),
          Number(cg.debt),
          (await obligations(m, caregiverId)).committedFees,
          -delta,
        ) > 0
      )
        throw new AppException(409, 'DEBT_LIMIT', 'Vượt hạn mức công nợ');
      const held = kind === 'complete' ? Math.max(0, delta) : 0;
      await post(
        m,
        cg,
        delta - held,
        'CARE-' + id,
        kind === 'fee'
          ? 'Nhận phí hủy'
          : delta < 0
            ? 'Phí nền tảng ca tiền mặt'
            : 'Thu nhập ca chăm sóc',
        delta < 0 ? 'PAYMENT' : 'BOOKING_PAYOUT',
      );
      await post(
        m,
        platform,
        bill.platform,
        'FEE-' + id,
        bill.platform < 0 ? 'Bù ưu đãi' : 'Phí nền tảng',
        'PLATFORM_FEE',
      );
      await m.query(
        `INSERT INTO booking_accounts(booking_id,customer_id,caregiver_id,kind,provider,gross,charge,earnings,platform,customer_due)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [id, customerId, caregiverId, kind, provider, gross, charge, earnings, bill.platform, due],
      );
      if (kind === 'complete')
        await m.query(
          `INSERT INTO payout_windows(booking_id,caregiver_id,held,release_at) VALUES($1,$2,$3,clock_timestamp()+interval '48 hours')`,
          [id, caregiverId, held],
        );
      if (charge > due)
        await m.insert(Payment, {
          bookingId: id,
          customerId,
          amount: String(charge - due),
          provider,
          transactionRef: provider + '-PAY-' + id,
          status: 'COMPLETED',
          providerPayload: { kind, gross, discount: dto.discount },
        });
      return { amount: charge, caregiverAmount: earnings, platformAmount: bill.platform, due };
    });
  }
}
