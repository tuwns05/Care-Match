import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Cancel, NoShow, Reverse, ChooseRefund } from './dto/collections.dto';
import { capture, conflict, creditRefund, refund, sources } from './booking-refunds';
import { lock, platformId, post } from './wallet-posting';

export async function lockBookings(m: EntityManager, ids: string[]) {
  await m.query(
    'SELECT pg_advisory_xact_lock(hashtextextended(id::text,2)) FROM unnest($1::uuid[]) AS ids(id) ORDER BY id',
    [ids],
  );
}

export async function expirePending(m: EntityManager, id: string) {
  await m.query(
    `UPDATE booking_orders SET status='EXPIRED' WHERE status='PENDING'
 AND code IN (SELECT code FROM booking_allocations WHERE booking_id=$1)`,
    [id],
  );
}

@Injectable()
export class OutcomesService {
  constructor(private db: DataSource) {}

  resolve(dto: Cancel | NoShow) {
    return this.db.transaction(async (m) => {
      const { bookingId: id, customerId, caregiverId } = dto;
      const instant = 'consent' in dto;
      const charge = instant ? dto.amount : dto.retained;
      const compensation = instant ? Math.floor(charge / 2) : dto.compensation;
      const consent = instant && dto.consent === true;
      const kind = instant ? 'no-show' : 'cancel';
      if (
        compensation > charge ||
        (compensation && !caregiverId) ||
        customerId === caregiverId ||
        [customerId, caregiverId].includes(platformId)
      )
        throw conflict();
      await lockBookings(m, [id]);
      const [prior] = await m.query('SELECT * FROM booking_outcomes WHERE booking_id=$1', [id]);
      if (prior) {
        if (
          prior.kind !== kind ||
          prior.customer_id !== customerId ||
          prior.caregiver_id !== (caregiverId ?? null) ||
          Number(prior.charge) !== charge ||
          Number(prior.compensation) !== compensation ||
          prior.reversed_at
        )
          throw conflict();
        return this.result(charge, compensation, Number(prior.due));
      }
      if ((await m.query('SELECT 1 FROM booking_accounts WHERE booking_id=$1', [id])).length)
        throw conflict();
      await expirePending(m, id);
      const paid = await sources(m, id, customerId);
      if (instant && paid.length) throw conflict();
      let due = 0;
      const reason = instant ? 'Khách vắng mặt' : dto.reason;
      const platform = await lock(m, platformId);
      if (instant) {
        const customer = await lock(m, customerId);
        const collected = consent
          ? Math.min(charge, Math.max(0, Number(customer.balance) - Number(customer.debt)))
          : 0;
        due = charge - collected;
        await post(m, customer, -collected, 'ABSENT-' + id, reason, 'PAYMENT');
      } else {
        let remaining = charge;
        for (const src of paid) {
          await capture(m, src);
          const used = src.purpose === 'deposit' ? Math.min(remaining, Number(src.amount)) : 0;
          remaining -= used;
          await refund(m, src, Number(src.amount) - used, reason, dto.refundTo);
        }
        if (remaining) throw conflict();
      }
      if (compensation && caregiverId)
        await post(
          m,
          await lock(m, caregiverId),
          compensation,
          'COMP-' + id,
          'Bồi thường lịch chăm sóc',
          'BOOKING_PAYOUT',
        );
      await post(m, platform, charge - due - compensation, 'RETAIN-' + id, reason, 'PLATFORM_FEE');
      await m.query('DELETE FROM cash_commitments WHERE booking_id=$1', [id]);
      await m.query(
        `INSERT INTO booking_outcomes(booking_id,customer_id,caregiver_id,kind,charge,compensation,due,consent,reason)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, customerId, caregiverId ?? null, kind, charge, compensation, due, consent, reason],
      );
      return this.result(charge, compensation, due);
    });
  }

  private result(amount: number, caregiverAmount: number, due: number) {
    return { amount, caregiverAmount, platformAmount: amount - caregiverAmount, due };
  }

  reverse({ customerId, bookingId: id, reason }: Reverse) {
    return this.db.transaction(async (m) => {
      await lockBookings(m, [id]);
      const [r] = await m.query(
        'SELECT * FROM booking_outcomes WHERE booking_id=$1 AND customer_id=$2 FOR UPDATE',
        [id, customerId],
      );
      if (!r) throw conflict();
      if (!r.reversed_at) {
        await expirePending(m, id);
        const paid = Number(r.charge) - Number(r.due);
        // Compensation has already been paid. A successful appeal is borne by the platform.
        await post(m, await lock(m, platformId), -paid, 'REVERSE-' + id, reason, 'PLATFORM_FEE');
        let remaining = paid;
        for (const src of await sources(m, id, customerId)) {
          if (src.purpose === 'balance') continue;
          const amount = Math.min(Number(src.amount), remaining);
          await refund(m, src, amount, reason);
          remaining -= amount;
        }
        if (remaining) {
          if (r.kind !== 'no-show') throw conflict();
          const [row] = await m.query(
            `INSERT INTO booking_refunds(booking_id,customer_id,amount,reason)
 VALUES($1,$2,$3,$4) RETURNING id`,
            [id, customerId, remaining, reason],
          );
          await creditRefund(m, row.id, customerId, remaining);
        }
        await m.query(
          'UPDATE booking_outcomes SET due=0,reversed_at=now(),reversal_reason=$2 WHERE booking_id=$1',
          [id, reason],
        );
      }
      return this.result(0, Number(r.compensation), 0);
    });
  }

  debts(customer: string) {
    return this.db.query(
      'SELECT booking_id AS "bookingId",due::float8 AS amount FROM booking_outcomes WHERE customer_id=$1 AND due>0 ORDER BY created_at',
      [customer],
    );
  }

  refunds(customer?: string) {
    return this.db.query(
      `SELECT id,booking_id AS "bookingId",customer_id AS "customerId",amount::float8 AS amount,
 CASE WHEN completed_at IS NULL THEN 'PENDING' ELSE 'COMPLETED' END AS status,
 reason,reference,destination,code AS "orderCode",created_at AS "createdAt",completed_at AS "completedAt"
 ${customer ? '' : ',bank_info AS "bankInfo",admin_id AS "adminId"'}
 FROM booking_refunds ${customer ? 'WHERE customer_id=$1' : ''} ORDER BY completed_at NULLS FIRST,created_at DESC`,
      customer ? [customer] : [],
    );
  }

  choose(customer: string, id: string, dto: ChooseRefund) {
    return this.db.transaction(async (m) => {
      const [row] = await m.query(
        'SELECT * FROM booking_refunds WHERE id=$1 AND customer_id=$2 FOR UPDATE',
        [id, customer],
      );
      if (!row || (row.destination && row.destination !== dto.destination)) throw conflict();
      if (!row.destination) {
        if (dto.destination === 'WALLET') await creditRefund(m, id, customer, Number(row.amount));
        else {
          if (!dto.bankInfo?.trim()) throw conflict();
          await m.query("UPDATE booking_refunds SET destination='BANK',bank_info=$2 WHERE id=$1", [
            id,
            dto.bankInfo.trim(),
          ]);
        }
      }
      return { ok: true };
    });
  }

  reconcile(admin: string, id: string, reference: string) {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,3))', [reference]);
      const [r] = await m.query(
        "SELECT reference FROM booking_refunds WHERE id=$1 AND destination='BANK' FOR UPDATE",
        [id],
      );
      if (!r || (r.reference && r.reference !== reference)) throw conflict();
      if (!r.reference) {
        if ((await m.query('SELECT 1 FROM booking_refunds WHERE reference=$1', [reference])).length)
          throw conflict();
        await m.query(
          'UPDATE booking_refunds SET completed_at=now(),reference=$2,admin_id=$3 WHERE id=$1',
          [id, reference, admin],
        );
      }
      return { ok: true };
    });
  }
}
