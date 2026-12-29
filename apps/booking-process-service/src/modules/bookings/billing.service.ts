import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BookingStatus as S } from '@app/contracts';
import { AppException } from '@app/common';
import { PaymentClient } from '../../clients/payment.client';
import { BookingEntity as Booking } from './entities/booking.entity';
import { BookingStatusHistoryEntity as History } from './entities/booking-status-history.entity';
import { DispatchService } from './dispatch.service';
import { BillingAction } from './dto/bookings.dto';
import { directUntil } from './scheduled.policy';
import { balanceDeadline } from './billing.policy';

const conflict = () =>
  new AppException(409, 'BILLING_CHANGED', 'Trạng thái thanh toán đã thay đổi, hãy tải lại');
@Injectable()
export class BillingService {
  private logger = new Logger(BillingService.name);
  constructor(
    private db: DataSource,
    private payment: PaymentClient,
    private dispatch: DispatchService,
  ) {}
  reports() {
    return this.db
      .getRepository(Booking)
      .createQueryBuilder('b')
      .where(
        "b.status='ARRIVED' AND b.billing->>'reportedAt' IS NOT NULL AND b.billing->>'stage'='DEPOSIT'",
      )
      .getMany();
  }
  async act(
    id: string,
    user: string,
    action: BillingAction['action'],
    worker = false,
  ): Promise<Booking> {
    const result = await this.db.transaction(async (m) => {
      const b = await m.findOne(Booking, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!b?.billing || (user !== b.customerId && (action !== 'report' || user !== b.caregiverId)))
        throw new AppException(403, 'BILLING_FORBIDDEN', 'Không có quyền thanh toán');
      const bill = b.billing;
      const pending = bill.stage === 'PENDING';
      if (!pending && action === 'refresh' && (!bill.payUrl || bill.stage !== 'DEPOSIT'))
        return { b };
      if (
        pending &&
        (b.status !== S.PENDING_PAYMENT ||
          bill.groupId !== b.id ||
          !b.dispatch ||
          !['refresh', 'cancel'].includes(action))
      )
        throw conflict();
      if (
        !pending &&
        (b.attendance?.evidencePending ||
          b.status !== S.ARRIVED ||
          !b.caregiverId ||
          bill.stage !== 'DEPOSIT' ||
          b.paymentProvider === 'CASH' ||
          action === 'cancel')
      )
        throw conflict();
      const expires = pending ? bill.expiresAt! : balanceDeadline(b);
      const expired = Date.now() >= expires;
      if (action === 'report' && !expired) throw conflict();
      const rows =
        pending && b.seriesId
          ? await m.find(Booking, {
              where: { seriesId: b.id, customerId: user },
              order: { startTime: 'ASC' },
              lock: { mode: 'pessimistic_write' },
            })
          : [b];
      if (pending && rows.some((r) => r.status !== S.PENDING_PAYMENT || r.billing?.groupId !== id))
        throw conflict();
      const deposit = pending && bill.scheduled;
      const provider = deposit ? bill.depositProvider! : b.paymentProvider;
      const amount = pending ? bill.initial : bill.remaining;
      const cancel = expired || action === 'cancel' || action === 'cash';
      if (worker && provider === 'WALLET' && !cancel) return { b };
      const items = rows.map((r) => ({
        bookingId: r.id,
        amount: deposit ? r.billing!.deposit : amount,
      }));
      const receipt = amount
        ? await this.payment.funds(
            b.customerId,
            items,
            deposit ? 'deposit' : 'balance',
            provider,
            expires,
            cancel,
          )
        : { status: 'PAID' as const, amount: 0, closed: false };
      if (receipt.status === 'PENDING') {
        if (cancel) throw conflict();
        if (!receipt.checkoutUrl) throw conflict();
        bill.payUrl = receipt.checkoutUrl;
        b.updatedAt = new Date();
        bill.expiresAt = expires;
        await m.save(b);
        return { b };
      }
      const paid = receipt.status === 'PAID';
      if (paid && receipt.amount !== amount) throw conflict();
      if (!pending) {
        if (paid) {
          bill.stage = 'READY';
          bill.remaining = 0;
        } else if (action === 'cash' && !expired) {
          const reserve = await this.payment.commitments(b.caregiverId!, [b], 'reserve');
          if (reserve.shortfall > 0)
            throw new AppException(409, 'CASH_LIMIT', 'Nhân viên không đủ hạn mức nhận tiền mặt');
          b.paymentProvider = 'CASH';
        } else if (action === 'report' && !bill.reportedAt) {
          bill.reportedAt = Date.now();
          await m.insert(History, {
            bookingId: id,
            fromStatus: b.status,
            toStatus: b.status,
            changedBy: user,
            reason: 'Báo Admin quá hạn thanh toán phần còn lại',
          });
        }
        delete bill.payUrl;
        delete bill.expiresAt;
        await m.save(b);
        return { b };
      }
      const open = paid && !receipt.closed && !cancel && Date.now() < expires;
      for (const r of rows) {
        const info = r.billing!;
        delete info.payUrl;
        delete info.expiresAt;
        if (open) {
          r.status = S.SEARCHING_CAREGIVER;
          info.stage = deposit && info.remaining ? 'DEPOSIT' : 'READY';
          if (amount) r.paymentStatus = 'HELD';
          if (r.dispatch) {
            const x = r.dispatch;
            x.next = Date.now();
            if (x.scheduled) {
              x.scheduled.created = x.next;
              if (x.direct) x.scheduled.directUntil = directUntil(+r.startTime, x.next);
            }
            if (x.instant) {
              x.instant.since = x.next;
              x.deadline = x.next + 90000;
              if (x.instant.asap) {
                const duration = +r.endTime - +r.startTime;
                r.startTime = new Date(x.next + 60000);
                r.endTime = new Date(+r.startTime + duration);
              }
            }
          }
        } else {
          r.status = action === 'cancel' ? S.CANCELLED : S.EXPIRED;
          r.cancelReason =
            action === 'cancel' ? 'Hủy trước khi mở tìm người' : 'Quá hạn thanh toán';
          r.voucherReserved = false;
          info.stage = 'CLOSED';
          if (amount) {
            await this.payment.cancelV2(r, 0, 0, r.cancelReason);
            r.paymentStatus = 'RELEASED';
          }
        }
        await m.save(r);
        await m.insert(History, {
          bookingId: r.id,
          fromStatus: S.PENDING_PAYMENT,
          toStatus: r.status,
          changedBy: worker ? null : user,
          reason: r.cancelReason ?? 'Đủ điều kiện tìm nhân viên',
        });
      }
      return { b: rows[0], open };
    });
    if (result.open)
      return this.dispatch.run(id).catch(() => {
        this.logger.warn('Dispatch will retry ' + id);
        return result.b;
      });
    return result.b;
  }
  async sweep() {
    const rows: { id: string; customer_id: string }[] = await this.db.query(
      `
 WITH batch AS (SELECT id FROM bookings WHERE billing->>'stage' IN ('PENDING','DEPOSIT') AND (
 (status='PENDING_PAYMENT' AND billing->>'groupId'=id::text AND
 ((billing->>'expiresAt')::bigint<=$1 OR CASE WHEN (billing->>'scheduled')::boolean THEN billing->>'depositProvider' ELSE payment_provider END='PAYOS'))
 OR (status='ARRIVED' AND billing->>'payUrl' IS NOT NULL))
 ORDER BY updated_at LIMIT 8 FOR UPDATE SKIP LOCKED), polled AS (
 UPDATE bookings b SET updated_at=now() FROM batch WHERE b.id=batch.id RETURNING b.id,b.customer_id) SELECT * FROM polled`,
      [Date.now()],
    );
    await Promise.all(
      rows.map((row) =>
        this.act(row.id, row.customer_id, 'refresh', true).catch(() =>
          this.logger.warn('Retry collection ' + row.id),
        ),
      ),
    );
  }
}
