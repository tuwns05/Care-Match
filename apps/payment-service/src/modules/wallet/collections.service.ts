import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AppException } from '@app/common';
import { Funds, PayDebt, Allocation } from './dto/collections.dto';
import { conflict, holdRef, refund } from './booking-refunds';
import { lockBookings } from './outcomes.service';
import { lock, platformId, post } from './wallet-posting';
import { PayosProvider } from '../payments/providers/payos.provider';
import { WalletTransactionEntity as Entry } from './entities/wallet-transaction.entity';

interface Order {
  code: string;
  customer_id: string;
  amount: string;
  expires_at: Date;
  provider: 'WALLET' | 'PAYOS';
  purpose: 'balance' | 'deposit' | 'debt';
  status: 'PAID' | 'PENDING' | 'EXPIRED' | 'LATE';
  closed?: boolean;
  link?: { paymentLinkId: string; qrCodeDataUrl: string; checkoutUrl: string };
}

@Injectable()
export class CollectionsService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(CollectionsService.name);
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  constructor(
    private db: DataSource,
    private payos: PayosProvider,
  ) {}
  onModuleInit() {
    this.timer = setInterval(
      () => void this.sweep().catch(() => this.logger.error('Không thể hủy mã QR hết hạn')),
      15000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async sweep() {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.db.query(
        "UPDATE booking_orders SET status='EXPIRED' WHERE status='PENDING' AND expires_at<=clock_timestamp()",
      );
      const rows = await this.db
        .query(`SELECT code FROM booking_orders WHERE status='EXPIRED' AND cancelled_at IS NULL
 AND provider='PAYOS' AND link IS NOT NULL AND expires_at>now()-interval '1 day' ORDER BY expires_at LIMIT 20`);
      for (const { code } of rows) {
        try {
          await this.payos.cancel(Number(code));
          await this.db.query('UPDATE booking_orders SET cancelled_at=now() WHERE code=$1', [code]);
        } catch {
          // A transfer may race with provider cancellation. The webhook uses this same reconciliation.
          try {
            const state = await this.payos.getDepositStatus(Number(code), 3000);
            if (state.status === 'PAID' && state.amount) await this.confirm(code, state.amount);
            if (['EXPIRED', 'CANCELLED'].includes(state.status))
              await this.db.query('UPDATE booking_orders SET cancelled_at=now() WHERE code=$1', [
                code,
              ]);
          } catch {
            this.logger.warn('Chưa đối soát được QR ' + code);
          }
        }
      }
    } finally {
      this.busy = false;
    }
  }

  funds(dto: Funds) {
    return this.collect(
      dto.customerId,
      dto.items,
      dto.provider,
      dto.purpose,
      new Date(dto.expiresAt),
      dto.cancel,
    );
  }
  payDebt(customer: string, id: string, dto: PayDebt) {
    return this.collect(
      customer,
      [{ bookingId: id, amount: 0 }],
      dto.provider,
      'debt',
      new Date(Date.now() + 900000),
    );
  }

  private async collect(
    customer: string,
    items: Allocation[],
    provider: Order['provider'],
    purpose: Order['purpose'],
    expires: Date,
    cancel = false,
  ) {
    const debt = purpose === 'debt';
    let closed = false;
    const order = await this.db.transaction(async (m) => {
      const ids = items.map((i) => i.bookingId);
      await lockBookings(m, ids);
      if (debt) {
        const [row] = await m.query(
          `SELECT due FROM booking_outcomes WHERE booking_id=$1 AND customer_id=$2 AND kind='no-show' AND reversed_at IS NULL FOR UPDATE`,
          [ids[0], customer],
        );
        if (!row) throw conflict();
        items[0].amount = Number(row.due);
      } else {
        const [final] = await m.query(
          `SELECT customer_id,kind FROM booking_outcomes WHERE booking_id=ANY($1::uuid[])
           UNION ALL SELECT customer_id,kind FROM booking_accounts WHERE booking_id=ANY($1::uuid[])`,
          [ids],
        );
        if (final && (final.customer_id !== customer || final.kind !== 'cancel')) throw conflict();
        closed = !!final;
      }

      const amount = items.reduce((sum, i) => sum + i.amount, 0);
      if (!Number.isSafeInteger(amount)) throw conflict();
      if (!amount) return;
      const parts = items.filter((i) => i.amount > 0);
      const existing: Order[] = await m.query(
        `SELECT * FROM booking_orders WHERE purpose=$1 AND status IN ('PENDING','PAID')
 AND code IN (SELECT code FROM booking_allocations WHERE booking_id=ANY($2::uuid[])) FOR UPDATE`,
        [purpose, ids],
      );
      if (existing.length > 1) throw conflict();
      const prior = existing[0];
      if (prior) {
        const saved = await this.items(m, prior.code);
        if (
          prior.customer_id !== customer ||
          Number(prior.amount) !== amount ||
          saved.length !== parts.length ||
          !parts.every((i) =>
            saved.some((a) => a.bookingId === i.bookingId && a.amount === i.amount),
          )
        )
          throw conflict();
        if (prior.status === 'PAID') {
          if (prior.provider !== provider && !cancel) throw conflict();
          // A retry after only part of a series was refunded must finish closing the group.
          return { ...prior, closed };
        }
        if (!cancel && prior.provider === provider && prior.expires_at.getTime() > Date.now())
          return prior;
        await m.query("UPDATE booking_orders SET status='EXPIRED' WHERE code=$1", [prior.code]);
        if (cancel || (!debt && prior.expires_at.getTime() <= Date.now()))
          return { ...prior, status: 'EXPIRED' as const };
      }
      if (cancel || closed || expires.getTime() <= Date.now()) return;
      const [created]: Order[] = await m.query(
        `INSERT INTO booking_orders(customer_id,provider,purpose,amount,expires_at,status,paid_at)
 VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [
          customer,
          provider,
          purpose,
          amount,
          expires,
          provider === 'WALLET' ? 'PAID' : 'PENDING',
          provider === 'WALLET' ? new Date() : null,
        ],
      );
      await m.query(
        `INSERT INTO booking_allocations(code,booking_id,amount)
 SELECT $1,id,value FROM unnest($2::uuid[],$3::bigint[]) AS a(id,value)`,
        [created.code, parts.map((i) => i.bookingId), parts.map((i) => i.amount)],
      );
      if (provider === 'WALLET') {
        if (debt) await this.repay(m, ids[0], created);
        const wallet = await lock(m, customer);
        if (Number(wallet.balance) - Number(wallet.debt) < amount)
          throw new AppException(
            409,
            'INSUFFICIENT_BALANCE',
            'Số dư ví không đủ. Vui lòng nạp thêm tiền hoặc đổi phương thức thanh toán.',
          );
        for (const i of parts) {
          const reference = holdRef(created.code, i.bookingId);
          await post(
            m,
            wallet,
            -i.amount,
            reference,
            debt
              ? 'Trả nợ khách vắng mặt'
              : purpose === 'deposit'
                ? 'Giữ tiền cọc lịch chăm sóc'
                : 'Giữ tiền ca chăm sóc',
            'PAYMENT',
          );
          if (!debt)
            await m.update(Entry, { reference }, { status: 'PENDING', provider: 'WALLET' });
        }
      }
      return created;
    });
    if (!order) {
      const amount = items.reduce((s, i) => s + i.amount, 0);
      return { amount, expiresAt: expires, status: amount ? 'EXPIRED' : 'PAID', closed };
    }
    return this.present(order);
  }

  private async present(order: Order) {
    let current = order;
    if (order.status === 'PENDING' && order.link) {
      const remote = await this.payos.getDepositStatus(Number(order.code), 3000).catch(() => null);
      if (remote?.status === 'PAID' && remote.amount) {
        await this.confirm(order.code, remote.amount);
        [current] = await this.db.query('SELECT * FROM booking_orders WHERE code=$1', [order.code]);
      }
    }
    if (order.status === 'PENDING' && !order.link) {
      // Commit order identity before calling the provider so an early webhook can always be matched.
      const linked = await this.db.transaction(async (m) => {
        const [row]: Order[] = await m.query(
          'SELECT * FROM booking_orders WHERE code=$1 FOR UPDATE',
          [order.code],
        );
        if (row.status !== 'PENDING' || row.link) return row;
        const frontend = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
        const url = frontend + '/wallet?orderCode=' + row.code;
        try {
          row.link = await this.payos.createDeposit({
            orderCode: Number(row.code),
            amount: Number(row.amount),
            returnUrl: url,
            cancelUrl: url,
            description: 'CM ' + row.code,
            expiredAt: Math.floor(row.expires_at.getTime() / 1000),
          });
        } catch {
          // A timeout can leave an order at payOS. Never reuse its code. Any eventual
          // webhook is still matched and refunded instead of funding a second booking.
          await m.query("UPDATE booking_orders SET status='EXPIRED' WHERE code=$1", [row.code]);
          return null;
        }
        await m.query('UPDATE booking_orders SET link=$2 WHERE code=$1', [row.code, row.link]);
        return row;
      });
      if (!linked)
        throw new AppException(
          502,
          'PAYOS_CREATE_PAYMENT_FAILED',
          'Chưa tạo được mã QR payOS. Vui lòng thử lại.',
        );
      current = linked;
    }
    return {
      status: current.status === 'LATE' ? 'EXPIRED' : current.status,
      orderCode: Number(current.code),
      amount: Number(current.amount),
      expiresAt: current.expires_at,
      ...(current.closed ? { closed: true } : {}),
      ...(current.status === 'PENDING'
        ? { checkoutUrl: current.link?.checkoutUrl, qrCodeDataUrl: current.link?.qrCodeDataUrl }
        : {}),
    };
  }

  private async items(m: EntityManager, code: string): Promise<Allocation[]> {
    return m.query(
      'SELECT booking_id AS "bookingId",amount::float8 AS amount FROM booking_allocations WHERE code=$1',
      [code],
    );
  }

  private async repay(m: EntityManager, id: string, row: Order) {
    const [, count] = await m.query(
      `UPDATE booking_outcomes SET due=0 WHERE booking_id=$1 AND customer_id=$2 AND due=$3 AND reversed_at IS NULL`,
      [id, row.customer_id, row.amount],
    );
    if (!count) throw conflict();
    await post(
      m,
      await lock(m, platformId),
      Number(row.amount),
      'RECOVER-' + id,
      'Thu nợ khách vắng mặt',
      'PLATFORM_FEE',
    );
  }

  async webhook(payload: Record<string, unknown>) {
    const result = this.payos.verifyWebhook(payload);
    if (
      !result.isValid ||
      !result.orderCode ||
      result.orderCode < 700000000000000 ||
      result.orderCode >= 800000000000000
    )
      return;
    if (
      !result.isSuccess ||
      !result.amount ||
      !Number.isSafeInteger(result.amount) ||
      !Number.isSafeInteger(result.orderCode)
    )
      return { received: true, processed: false };
    const data = payload.data as Record<string, unknown>;
    return this.confirm(String(result.orderCode), result.amount, data.paymentLinkId);
  }

  private confirm(code: string, amount: number, link?: unknown) {
    return this.db.transaction(async (m) => {
      const items = await this.items(m, code);
      if (!items.length) return { received: true, processed: false };
      await lockBookings(
        m,
        items.map((i) => i.bookingId),
      );
      const [row]: Order[] = await m.query(
        "SELECT * FROM booking_orders WHERE code=$1 AND provider='PAYOS' FOR UPDATE",
        [code],
      );
      if (!row || ['PAID', 'LATE'].includes(row.status))
        return { received: true, processed: false };
      if (Number(row.amount) !== amount || (link && row.link && row.link.paymentLinkId !== link))
        return { received: true, processed: false, reason: 'AMOUNT_MISMATCH' };
      const late = row.status === 'EXPIRED' || row.expires_at.getTime() <= Date.now();
      await m.query('UPDATE booking_orders SET status=$2,paid_at=clock_timestamp() WHERE code=$1', [
        code,
        late ? 'LATE' : 'PAID',
      ]);
      if (late) {
        for (const item of items)
          await refund(
            m,
            { ...row, booking_id: item.bookingId, amount: String(item.amount) },
            item.amount,
            'Thanh toán sau khi mã QR hết hiệu lực',
          );
      } else if (row.purpose === 'debt') await this.repay(m, items[0].bookingId, row);
      return { received: true, processed: true, late };
    });
  }
}
