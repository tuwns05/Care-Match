import { BookingStatus, Role } from '@app/contracts';
import { EvidenceService } from './evidence.service';

function setup(scheduled = false) {
  const b = {
    id: 'b',
    caregiverId: 'cg',
    customerId: 'c',
    status: BookingStatus.ARRIVED,
    billing: { scheduled, stage: 'READY' },
    attendance: { evidencePending: true },
  };
  const row = { status: 'PENDING', amount: 50000, caregiver_id: 'cg' };
  const m = {
    findOne: async () => b,
    save: jest.fn(),
    insert: jest.fn(),
    query: jest.fn(async (sql: string, args: string[]) => {
      if (sql.startsWith('SELECT')) return [row];
      if (sql.startsWith('UPDATE booking_evidence')) row.status = args[1];
      return [[{}], 1];
    }),
  };
  const db = { transaction: (cb: (manager: typeof m) => unknown) => cb(m), query: jest.fn() };
  const attendance = { recompute: jest.fn() };
  const payment = {
    cancelV2: jest.fn().mockResolvedValue({ due: 0 }),
    noShow: jest.fn().mockResolvedValue({ due: 35000 }),
    reverse: jest.fn(),
  };
  const notifications = { sendNotification: jest.fn() };
  const service = new EvidenceService(
    db as never,
    attendance as never,
    payment as never,
    {} as never,
    notifications as never,
  );
  return { service, b, row, payment, db, attendance, m };
}

describe('Cash no-show review', () => {
  it('records outstanding payment and rejects replay, then reverses only once', async () => {
    const { service, b, row, payment } = setup();
    await service.review('b', 'admin', true, 'accepted');
    await expect(service.review('b', 'admin', true, 'duplicate')).rejects.toThrow();
    expect(payment.noShow).toHaveBeenCalledTimes(1);
    expect(b).toMatchObject({
      paymentStatus: 'UNPAID',
      status: 'CANCELLED',
      cancellationFee: '50000',
    });
    row.status = 'DISPUTED';
    await service.review('b', 'admin', true, 'valid dispute');
    await expect(service.review('b', 'admin', true, 'duplicate')).rejects.toThrow();
    expect(payment.reverse).toHaveBeenCalledTimes(1);
    expect(b).toMatchObject({ paymentStatus: 'REFUNDED', cancellationFee: '0' });
  });
  it('splits the scheduled deposit without charging the instant fee', async () => {
    const { service, b, payment } = setup(true);
    await service.review('b', 'admin', true, 'accepted');
    expect(payment.cancelV2).toHaveBeenCalledWith(b, 50000, 25000, 'CUSTOMER_NO_SHOW');
    expect(payment.noShow).not.toHaveBeenCalled();
  });
  it('keeps the booking and deposit on rejection', async () => {
    const { service, b, payment } = setup(true);
    await service.review('b', 'admin', false, 'insufficient');
    expect(b.attendance.evidencePending).toBe(false);
    expect(b.status).toBe('ARRIVED');
    expect(payment.cancelV2).not.toHaveBeenCalled();
  });
  it('scopes image access and refuses reports from other caregivers', async () => {
    const { service, db } = setup();
    db.query.mockResolvedValue([]);
    await expect(
      service.status('b', { role: Role.CAREGIVER, sub: 'other' } as never),
    ).rejects.toThrow();
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('b.caregiver_id=$3'), [
      'b',
      false,
      'other',
    ]);
    await expect(service.record('b', 'other')).rejects.toThrow();
  });
  it('enforces 48 hours at submission only and recomputes on approval', async () => {
    const { service, db, attendance, m } = setup();
    db.query.mockResolvedValue([[], 0]);
    await expect(service.appeal('b', 'cg', 'expired')).rejects.toThrow();
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("at>=now()-interval '48 hours'"),
      ['b', 'cg', 'expired'],
    );
    await service.decide('b', 'cg', 'admin', true, 'accepted later');
    expect(attendance.recompute).toHaveBeenCalledWith(m, 'cg');
  });
});
