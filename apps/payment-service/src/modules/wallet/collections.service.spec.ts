import { createHmac } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { PayosProvider } from '../payments/providers/payos.provider';
import { CollectionsService } from './collections.service';
import { settleFunds } from './booking-refunds';
import { CloseBooking } from './booking-ledger';

const code = 700000000000001;
const customerId = 'customer';
const bookingId = 'booking';
const expiresAt = new Date(Date.now() + 900000).toISOString();
const row = {
  code: String(code),
  customer_id: customerId,
  provider: 'PAYOS',
  amount: '50000',
  purpose: 'deposit',
  link: { paymentLinkId: 'link' },
  expires_at: new Date(expiresAt),
};

function fixture() {
  const order = { ...row, status: 'PENDING' };
  const items = [{ bookingId, amount: 50000 }];
  const refunds: unknown[][] = [];
  const manager = {
    async query(sql: string, params: unknown[]) {
      if (sql.includes('pg_advisory_xact_lock') || sql.includes('booking_outcomes')) return [];
      if (sql.includes('FROM booking_allocations WHERE code')) return items;
      if (sql.includes('FROM booking_orders'))
        return params.includes(order.code) || sql.includes('purpose=$1') ? [order] : [];
      if (sql.includes('UPDATE booking_orders SET status=$2')) {
        order.status = String(params[1]);
        return [];
      }
      if (sql.includes('INSERT INTO booking_refunds')) {
        refunds.push(params);
        return [{ id: 'refund' }];
      }
      throw new Error(sql);
    },
  };
  const db = {
    ...manager,
    transaction: async (run: (m: typeof manager) => unknown) => run(manager),
  };
  const payos = new PayosProvider();
  const poll = jest
    .spyOn(payos, 'getDepositStatus')
    .mockResolvedValue({ status: 'PAID', amount: 50000 });
  const service = new CollectionsService(db as unknown as DataSource, payos);
  return { service, order, refunds, poll, items };
}
function signed(amount = 50000, orderCode = code, successCode = '00') {
  const data = { paymentLinkId: 'link', orderCode, amount, code: successCode };
  const signature = createHmac('sha256', 'test-checksum')
    .update(`amount=${amount}&code=${successCode}&orderCode=${orderCode}&paymentLinkId=link`)
    .digest('hex');
  return { data, success: true, code: '00', signature };
}

describe('Booking QR collection', () => {
  const original = process.env.PAYOS_CHECKSUM_KEY;
  beforeAll(() => {
    process.env.PAYOS_CHECKSUM_KEY = 'test-checksum';
  });
  afterAll(() => {
    if (original === undefined) delete process.env.PAYOS_CHECKSUM_KEY;
    else process.env.PAYOS_CHECKSUM_KEY = original;
  });
  it('rejects tampering, unsigned success, unknown orders and mismatched amounts', async () => {
    const { service, order } = fixture();
    expect(await service.webhook({ ...signed(), signature: 'bad' })).toBeUndefined();
    for (const payload of [signed(50000, code, '99'), signed(50000, code + 1), signed(50001)]) {
      expect(await service.webhook(payload)).toMatchObject({ processed: false });
    }
    expect(order.status).toBe('PENDING');
  });
  it('confirms once even when the provider retries', async () => {
    const { service, order, refunds } = fixture();
    expect(await service.webhook(signed())).toMatchObject({ processed: true, late: false });
    expect(await service.webhook(signed())).toMatchObject({ processed: false });
    expect(order.status).toBe('PAID');
    expect(refunds).toHaveLength(0);
  });
  it('creates one refund and never revives an expired QR', async () => {
    const { service, order, refunds } = fixture();
    order.status = 'EXPIRED';
    await service.webhook(signed());
    await service.webhook(signed());
    expect(order.status).toBe('LATE');
    expect(refunds).toEqual([[bookingId, customerId, String(code), 50000, expect.any(String)]]);
  });
  it('recovers a missed webhook on a repeat request and never charges on cancel', async () => {
    const { service, items, poll } = fixture();
    const dto = { customerId, items, provider: 'PAYOS', purpose: 'deposit', expiresAt } as const;
    expect(await service.funds(dto)).toMatchObject({ status: 'PAID', amount: 50000 });
    expect(await service.funds({ ...dto, cancel: true })).toMatchObject({ status: 'PAID' });
    expect(poll).toHaveBeenCalledTimes(1);
  });
});

describe('Deposit and remainder', () => {
  const dto: CloseBooking = {
    customerId,
    bookingId,
    provider: 'CASH',
    caregiverId: 'caregiver',
    kind: 'complete',
    deposit: 50000,
    gross: 500000,
    original: 500000,
    discount: 0,
  };
  for (const deposit of ['WALLET', 'PAYOS'])
    for (const provider of ['CASH', 'WALLET', 'PAYOS'] as const) {
      it(`matches ${deposit} deposit with ${provider} remainder`, async () => {
        const deposits = [{ ...row, booking_id: bookingId, provider: deposit }];
        if (provider !== 'CASH')
          deposits.push({
            ...row,
            booking_id: bookingId,
            provider,
            purpose: 'balance',
            amount: '450000',
          });
        const m = {
          query: jest.fn().mockResolvedValueOnce([]).mockResolvedValueOnce(deposits),
          update: jest.fn().mockResolvedValue({ affected: 1 }),
        };
        await settleFunds(m as unknown as EntityManager, { ...dto, provider }, 500000);
        expect(m.update).toHaveBeenCalledTimes(
          deposits.filter((d) => d.provider === 'WALLET').length,
        );
        expect(m.query).toHaveBeenCalledTimes(2);
      });
    }
  it('rejects missing or mismatched holds before capturing anything', async () => {
    const m = {
      query: jest.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([row]),
      update: jest.fn(),
    };
    await expect(
      settleFunds(m as unknown as EntityManager, { ...dto, provider: 'WALLET' }, 500000),
    ).rejects.toThrow();
    expect(m.update).not.toHaveBeenCalled();
  });
});
