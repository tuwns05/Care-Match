import { BookingStatus as S, Role } from '@app/contracts';
import { day, minute } from './dispatch.policy';
import { BookingEntity as Booking } from './entities/booking.entity';
import { ScheduledAction, ScheduledActionsService } from './scheduled-actions.service';
import { fits } from './scheduled.policy';

jest.mock('./scheduled.policy', () => ({
  ...jest.requireActual('./scheduled.policy'),
  getRules: async () => ({ days: 90, weeks: 12, slots: 84, moveMinutes: 30, penaltyPoints: 2 }),
  fits: jest.fn(),
}));

const now = Date.UTC(2026, 11, 27);
const hour = 60 * minute;

function setup(remaining = 2 * day, searching = false, count = 1) {
  const rows = Array.from(
    { length: count },
    (_, i) =>
      ({
        id: String(i),
        seriesId: count > 1 ? '0' : null,
        customerId: 'customer',
        caregiverId: searching ? null : 'caregiver',
        scheduleId: searching ? null : 'slot',
        status: searching ? S.SEARCHING_CAREGIVER : S.CONFIRMED,
        startTime: new Date(now + remaining + i * day),
        endTime: new Date(now + remaining + i * day + hour),
        paymentStatus: 'HELD',
        paymentProvider: 'WALLET',
        dispatch: i
          ? null
          : {
              excluded: [],
              invited: [],
              seen: [],
              scheduled: { created: now - day, version: 1, phase: 'board' },
            },
      }) as Booking,
  );
  const b = rows[0];
  if (count > 1) b.dispatch!.starts = rows.map((r) => r.startTime.toISOString());
  const m = {
    query: jest.fn().mockResolvedValue([{ count: 0 }]),
    findOne: async () => b,
    find: async () => rows,
    save: jest.fn(),
    insert: jest.fn(),
  };
  const db = {
    transaction: (cb: (arg: typeof m) => unknown) => cb(m),
    query: jest.fn(async (sql: string) =>
      sql.includes('JOIN bookings root') ? [] : [{ id: b.id }],
    ),
    manager: { update: jest.fn() },
  };
  const schedules = { assign: jest.fn().mockResolvedValue(['slot']), release: jest.fn() };
  const payment = { bookingFunds: jest.fn(), commitments: jest.fn() };
  const notify = { sendNotification: jest.fn() };
  const attendance = { recompute: jest.fn() };
  const retries = { scheduleReleaseRetry: jest.fn().mockResolvedValue(undefined) };
  const service = new ScheduledActionsService(
    db as never,
    schedules as never,
    notify as never,
    payment as never,
    attendance as never,
    retries as never,
  );
  const act = (
    action: ScheduledAction['action'],
    startTime?: Date,
    version = b.dispatch!.scheduled!.version,
  ) => {
    const cg = ['confirm', 'approve', 'reject'].includes(action);
    return service.act(b.id, cg ? 'caregiver' : 'customer', cg ? Role.CAREGIVER : Role.CUSTOMER, {
      action,
      startTime: startTime?.toISOString(),
      version,
    });
  };
  return { rows, b, m, db, service, act, schedules, payment, notify, retries };
}

describe('Scheduled actions', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(now));
  afterEach(() => jest.useRealTimers());

  it('reminds and asks only once, then keeps a reconfirmed assignment', async () => {
    const { service, b, notify, act } = setup(day);
    await service.sweep();
    await service.sweep();
    jest.setSystemTime(now + day - 3 * hour);
    await service.sweep();
    await service.sweep();
    expect(notify.sendNotification).toHaveBeenCalledTimes(2);
    await act('confirm');
    jest.setSystemTime(now + day - hour);
    await service.sweep();
    expect(b.status).toBe(S.CONFIRMED);
  });

  it.each([
    [0, 0],
    [1, 2],
    [2, 4],
  ])('records one incident after %i prior misses', async (count, points) => {
    const { service, b, m, schedules, act } = setup(hour);
    m.query.mockResolvedValue([{ count }]);
    await expect(act('confirm')).rejects.toThrow();
    await service.sweep();
    await service.sweep();
    expect(b.status).toBe(S.SEARCHING_CAREGIVER);
    expect(b.dispatch!.excluded).toContain('caregiver');
    expect(schedules.release).toHaveBeenCalledTimes(1);
    expect(m.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO booking_incidents'), [
      '0',
      'caregiver',
      points,
    ]);
  });

  it.each([
    [0, 0],
    [1, 5],
    [2, 5],
  ])('uses configured repeat penalty with %i previous misses', async (count, points) => {
    const { service, m } = setup(hour);
    m.query.mockResolvedValue([{ count, settings: { enabled: true, missed: 5 } }]);
    await service.sweep();
    expect(m.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO booking_incidents'), [
      '0',
      'caregiver',
      points,
    ]);
  });
  it('keeps the slot until approved, including a rejected scheduling write', async () => {
    const { b, act, schedules, payment } = setup();
    const old = b.startTime,
      target = new Date(now + day * 3);
    await act('move', target);
    expect(b.startTime).toEqual(old);
    jest.mocked(fits).mockResolvedValue(true);
    schedules.assign.mockRejectedValueOnce(new Error('busy'));
    await expect(act('approve')).rejects.toThrow('busy');
    expect(b.startTime).toEqual(old);
    expect(schedules.assign).toHaveBeenLastCalledWith(
      [expect.objectContaining({ bookingId: b.id, startTime: old.toISOString() })],
      false,
      false,
      true,
      true,
    );
    await act('approve');
    expect(b.startTime).toEqual(target);
    expect(b.dispatch?.instant?.departure?.from).toEqual(+target - hour);
    expect(+b.endTime - +target).toBe(hour);
    expect(payment.bookingFunds).not.toHaveBeenCalled();
  });

  it('expires a move without penalizing the caregiver or moving the slot', async () => {
    const { b, act, service, schedules, m } = setup();
    await act('move', new Date(now + day * 3));
    jest.setSystemTime(now + 30 * minute);
    await service.sweep();
    await expect(act('approve')).rejects.toThrow();
    expect(+b.startTime).toBe(now + 2 * day);
    expect(schedules.assign).not.toHaveBeenCalled();
    expect(m.query).not.toHaveBeenCalled();
  });

  it('requires consent before splitting and keeps all existing holds', async () => {
    const { rows, b, act, payment, service } = setup(day, true, 3);
    await expect(
      service.act(b.id, 'other', Role.CUSTOMER, { action: 'split', version: 1 }),
    ).rejects.toThrow();
    await act('split');
    expect(rows.every((r) => !r.seriesId && !!r.dispatch?.scheduled)).toBe(true);
    expect(payment.bookingFunds).not.toHaveBeenCalled();
    await expect(act('split', undefined, 1)).rejects.toThrow();
  });

  it('cancels the unsplit chain even when one release needs a retry', async () => {
    const { rows, act, payment, retries } = setup(hour, true, 12);
    await expect(act('split')).rejects.toThrow();
    payment.bookingFunds.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('retry'));
    await act('cancel');
    expect(rows.every((r) => r.status === S.CANCELLED)).toBe(true);
    expect(payment.bookingFunds).toHaveBeenCalledTimes(12);
    expect(retries.scheduleReleaseRetry).toHaveBeenCalledWith('1');
    await expect(act('cancel')).rejects.toThrow();
    expect(payment.bookingFunds).toHaveBeenCalledTimes(12);
  });

  it('allows only one extra wait on a single unassigned appointment', async () => {
    const { b, act } = setup(0, true);
    Object.assign(b.dispatch!.scheduled!, { phase: 'choice', until: now + 15 * minute });
    await act('wait');
    expect(b.dispatch!.scheduled!.until).toBe(now + 30 * minute);
    await expect(act('wait')).rejects.toThrow();
  });

  it('recovers a cancelled hold left behind by an interrupted release batch', async () => {
    const { db, retries, service } = setup();
    db.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'unreleased' }]);
    await service.sweep();
    expect(retries.scheduleReleaseRetry).toHaveBeenCalledWith('unreleased');
  });

  it('validates the last date before moving all rows and preserves the price and duration', async () => {
    const { rows, act, payment, b } = setup(hour, true, 3);
    const old = rows.map((r) => +r.startTime);
    await expect(act('move', new Date(now + 89 * day))).rejects.toThrow();
    expect(rows.map((r) => +r.startTime)).toEqual(old);
    await act('move', new Date(now + 88 * day));
    expect(rows.map((r) => +r.startTime)).toEqual([88, 89, 90].map((d) => now + d * day));
    expect(rows.every((r) => +r.endTime - +r.startTime === hour)).toBe(true);
    expect(b.dispatch!.starts).toEqual(rows.map((r) => r.startTime.toISOString()));
    expect(payment.bookingFunds).not.toHaveBeenCalled();
  });

  it('rejects the entire operation if one shift has already been assigned', async () => {
    const { rows, act, payment } = setup(hour, true, 3);
    rows[2].status = S.CONFIRMED;
    await expect(act('cancel')).rejects.toThrow();
    await expect(act('move', new Date(now + day))).rejects.toThrow();
    expect(payment.bookingFunds).not.toHaveBeenCalled();
  });

  it('rechecks hours on approval, permits a decline and replaces only upon customer consent', async () => {
    const { b, act, m, schedules } = setup();
    const target = new Date(now + day);
    await act('move', target);
    jest.mocked(fits).mockResolvedValueOnce(false);
    await expect(act('approve')).rejects.toThrow();
    expect(schedules.assign).not.toHaveBeenCalled();
    await act('reject');
    expect(b.status).toBe(S.CONFIRMED);
    expect(m.query).not.toHaveBeenCalled();
    await act('replace', target);
    expect(b.status).toBe(S.SEARCHING_CAREGIVER);
    expect(b.startTime).toEqual(target);
    expect(schedules.release).toHaveBeenCalledTimes(1);
  });

  it('keeps a private offer private until the customer authorizes fallback', async () => {
    const { b, act } = setup(day, true);
    b.dispatch!.direct = 'chosen';
    Object.assign(b.dispatch!.scheduled!, { phase: 'exclusive', directUntil: now + minute });
    await expect(act('replace')).rejects.toThrow();
    jest.setSystemTime(now + minute);
    await act('replace');
    expect(b.dispatch!.scheduled!.phase).toBe('board');
    expect(b.dispatch!.direct).toBeUndefined();
  });

  it('does not open Auto on a private offer after the appointment time', async () => {
    const { b, act } = setup(0, true);
    b.dispatch!.direct = 'chosen';
    Object.assign(b.dispatch!.scheduled!, { phase: 'choice', until: now + 15 * minute });
    await expect(act('wait')).rejects.toThrow();
    expect(b.dispatch!.instant).toBeUndefined();
  });
});
