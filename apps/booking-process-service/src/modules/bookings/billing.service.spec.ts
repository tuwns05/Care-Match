import { BookingStatus as S } from '@app/contracts';
import { BookingRules } from './scheduled.policy';
import { BillingService } from './billing.service';
import { price, snapshot, balanceDeadline } from './billing.policy';
import { CreateBookingDto } from './dto/bookings.dto';
import { BookingEntity } from './entities/booking.entity';

const start = Date.parse('2027-01-02T00:01:00+07:00');
const now = start - 86400000;
const dto = { paymentProvider: 'CASH', depositProvider: 'PAYOS', weeks: 2 } as CreateBookingDto;

describe('Booking V2 quote', () => {
  it('uses VN start date, handles overnight fees, chooses highest only and excludes fees from deposits', () => {
    const rules = new BookingRules();
    for (const fee of rules.surcharges) {
      fee.enabled = true;
      fee.value = fee.kind === 'HOLIDAY' ? 30 : fee.kind === 'NIGHT' ? 20 : 10;
      fee.dates = ['2027-01-02'];
    }
    const q = price(dto, start, now, rules, 500005, 490005);
    expect(q.items[0]).toEqual({
      base: 500005,
      fees: [{ label: 'Ngày lễ', amount: 150002 }],
      total: 640007,
      deposit: 50001,
    });
    expect(q.items[1].fees).toEqual([{ label: 'Ban đêm', amount: 100001 }]);
    expect(q.initial).toBe(100002);
    expect(q.remaining + q.initial).toBe(q.total);
    rules.surcharges[3].value = 0;
    expect(snapshot(q, 0, 'a', dto, start).grossAmount).toBe('650007');
  });
  it.each([
    ['CASH', 0],
    ['PAYOS', 500000],
    ['WALLET', 500000],
  ] as const)('exactly one hour %s', (provider, amount) => {
    const q = price(
      { paymentProvider: provider } as CreateBookingDto,
      start,
      start - 3600000,
      new BookingRules(),
      500000,
      500000,
    );
    expect(q).toMatchObject({ initial: amount, deposit: 0, scheduled: false });
  });
});
function example() {
  const q = price(dto, start, now, new BookingRules(), 500000, 500000);
  const rows = ['a', 'b'].map(
    (id, index) =>
      ({
        id,
        ...snapshot(q, index, 'a', dto, Date.now() + 900000),
        seriesId: 'a',
        dispatch: index ? null : {},
        status: S.PENDING_PAYMENT,
        customerId: 'c',
        paymentProvider: 'CASH',
        startTime: new Date(),
        endTime: new Date(Date.now() + 3600000),
      }) as BookingEntity,
  );
  const manager = {
    findOne: async () => rows[0],
    find: async () => rows,
    save: jest.fn(),
    insert: jest.fn(),
  };
  const db = { transaction: (fn: (m: typeof manager) => unknown) => fn(manager) };
  const payment = {
    funds: jest.fn().mockResolvedValue({ status: 'PAID', amount: q.initial }),
    cancelV2: jest.fn(),
    commitments: jest.fn(),
  };
  const dispatch = { run: jest.fn().mockResolvedValue(rows[0]) };
  const service = new BillingService(db as never, payment as never, dispatch as never);
  return { rows, payment, dispatch, service, b: rows[0] };
}
describe('collection gate', () => {
  it('keeps all shifts hidden until paid then starts one search even on repeat', async () => {
    const { payment, service, rows, dispatch } = example();
    payment.funds.mockResolvedValueOnce({ status: 'PENDING', checkoutUrl: 'https://qr' });
    await service.act('a', 'c', 'refresh');
    expect(dispatch.run).not.toHaveBeenCalled();
    expect(rows.every((r) => r.status === S.PENDING_PAYMENT)).toBe(true);
    expect(payment.funds).toHaveBeenCalledWith(
      'c',
      [
        { bookingId: 'a', amount: 50000 },
        { bookingId: 'b', amount: 50000 },
      ],
      'deposit',
      'PAYOS',
      expect.any(Number),
      false,
    );
    await service.act('a', 'c', 'refresh');
    await service.act('a', 'c', 'refresh');
    expect(
      rows.every(
        (r) =>
          r.status === S.SEARCHING_CAREGIVER &&
          r.billing?.stage === 'DEPOSIT' &&
          r.paymentStatus === 'HELD',
      ),
    ).toBe(true);
    expect(dispatch.run).toHaveBeenCalledTimes(1);
  });
  it('closes a late paid series without dispatching', async () => {
    const { payment, service, b, rows, dispatch } = example();
    b.billing!.expiresAt = Date.now() - 1;
    await service.act('a', 'c', 'refresh');
    expect(rows.every((r) => r.status === S.EXPIRED)).toBe(true);
    expect(payment.cancelV2).toHaveBeenCalledTimes(2);
    expect(dispatch.run).not.toHaveBeenCalled();
  });
  it('rejects foreign accounts and incorrect receipts', async () => {
    const { payment, service, dispatch } = example();
    await expect(service.act('a', 'x', 'refresh')).rejects.toThrow();
    expect(payment.funds).not.toHaveBeenCalled();
    payment.funds.mockResolvedValueOnce({ status: 'PAID', amount: 50000 });
    await expect(service.act('a', 'c', 'refresh')).rejects.toThrow();
    expect(dispatch.run).not.toHaveBeenCalled();
  });
  it('requires available cash limit and honors a concurrent transfer first', async () => {
    const { payment, service, b } = example();
    b.billing!.stage = 'DEPOSIT';
    b.caregiverId = 'cg';
    b.status = S.ARRIVED;
    b.paymentProvider = 'PAYOS';
    b.arrivedAt = new Date(+b.startTime - 60000);
    expect(balanceDeadline(b)).toBe(+b.startTime + 900000);
    payment.funds
      .mockResolvedValueOnce({ status: 'EXPIRED' })
      .mockResolvedValueOnce({ status: 'PAID', amount: 450000 });
    payment.commitments.mockResolvedValue({ shortfall: 1 });
    await expect(service.act('a', 'c', 'cash')).rejects.toThrow();
    await service.act('a', 'c', 'cash');
    expect(b.paymentProvider).toBe('PAYOS');
    expect(b.billing!.stage).toBe('READY');
    expect(payment.commitments).toHaveBeenCalledTimes(1);
  });
});
