import { BookingStatus as S } from '@app/contracts';
import { DispatchService } from './dispatch.service';
import { minute } from './dispatch.policy';

function setup() {
  const state = {
    deadline: Date.now() + 60 * minute,
    next: 0,
    open: false,
    invited: [] as string[],
    seen: [],
    excluded: [],
  };
  const row = {
    id: 'booking',
    customerId: 'customer',
    dispatch: state,
    status: S.SEARCHING_CAREGIVER,
    candidateIds: [],
    paymentProvider: 'WALLET',
    paymentStatus: 'HELD',
    startTime: new Date(Date.now() + 120 * minute),
    endTime: new Date(Date.now() + 180 * minute),
  };
  const m = {
    query: jest.fn().mockResolvedValue([]),
    findOne: async () => row,
    insert: jest.fn(),
    save: jest.fn(),
  };
  const db = { transaction: (callback: (arg: typeof m) => unknown) => callback(m) };
  const schedules = { assign: jest.fn().mockResolvedValue(['slot']) };
  const payment = {
    bookingFunds: jest.fn(),
    commitments: jest.fn().mockResolvedValue({ shortfall: 10000 }),
  };
  const notify = { sendNotification: jest.fn() };
  const service = new DispatchService(
    db as never,
    {} as never,
    schedules as never,
    notify as never,
    payment as never,
    {} as never,
  );
  const manual = ['a', 'b', 'c', 'd'].map((id) => ({
    id,
    score: 9000,
    hours: 0,
    manual: true,
    auto: false,
    favorite: false,
  }));
  const candidates = jest.spyOn(service, 'candidates').mockResolvedValue({ manual, auto: [] });
  return { service, row, state, schedules, payment, notify, candidates, manual };
}
describe('DispatchService', () => {
  it('cannot convert an instant booking into a scheduled booking without collecting a deposit', async () => {
    const { service, row, state } = setup();
    Object.assign(row, { billing: { scheduled: false } });
    Object.assign(state, { instant: { since: Date.now() - 90000, phase: 'choice', asap: true } });
    await expect(
      service.run(row.id, undefined, {
        customer: 'customer',
        dto: { action: 'schedule', startTime: new Date(Date.now() + 86400000).toISOString() },
      }),
    ).rejects.toThrow();
  });
  it('commits the full cancellation before refunding and leaves failed releases recoverable', async () => {
    const rows = ['a', 'b'].map((id) => ({
      id,
      status: S.SEARCHING_CAREGIVER,
      paymentStatus: 'HELD',
      billing: { stage: 'DEPOSIT' },
    }));
    let committed = false;
    const db = {
      transaction: async (fn: (m: unknown) => Promise<unknown>) => {
        const result = await fn({ find: async () => rows, save: jest.fn(), insert: jest.fn() });
        committed = true;
        return result;
      },
      manager: { update: jest.fn() },
    };
    const release = jest
      .fn()
      .mockImplementationOnce(async () => {
        throw new Error('offline');
      })
      .mockImplementationOnce(async () => {
        expect(committed).toBe(true);
      });
    const service = new DispatchService(
      db as never,
      {} as never,
      {} as never,
      {} as never,
      { bookingFunds: release } as never,
      {} as never,
    );
    await service.cancelSeries('a', 'customer', 'test');
    expect(rows.every((r) => r.status === S.CANCELLED && r.billing.stage === 'CLOSED')).toBe(true);
    expect(rows.map((r) => r.paymentStatus)).toEqual(['HELD', 'RELEASED']);
  });
  it('moves from search to choice and a single extra wait before releasing funds', async () => {
    const { service, row, state, payment } = setup();
    Object.assign(state, {
      instant: { since: Date.now() - 90000, phase: 'search', asap: true },
      deadline: 0,
    });
    await service.run(row.id);
    expect(state).toMatchObject({ instant: { phase: 'choice' } });
    const choice = { customer: 'customer', dto: { action: 'wait' as const } };
    await expect(
      service.run(row.id, undefined, { ...choice, customer: 'other' }),
    ).rejects.toThrow();
    await service.run(row.id, undefined, choice);
    expect(state.open).toBe(true);
    await expect(service.run(row.id, undefined, choice)).rejects.toThrow();
    expect(payment.bookingFunds).not.toHaveBeenCalled();
    state.deadline = 0;
    await service.run(row.id);
    expect(payment.bookingFunds).toHaveBeenCalledTimes(1);
  });
  it('converts in place without holding funds again or losing duration', async () => {
    const { service, row, state, payment } = setup();
    Object.assign(state, { instant: { since: Date.now() - 90000, phase: 'choice', asap: true } });
    const startTime = new Date(Date.now() + 180 * minute).toISOString();
    await service.run(row.id, undefined, {
      customer: 'customer',
      dto: { action: 'schedule', startTime },
    });
    expect(state).not.toHaveProperty('instant');
    expect(row.startTime.toISOString()).toBe(startTime);
    expect(+row.endTime - +row.startTime).toBe(60 * minute);
    expect(payment.bookingFunds).not.toHaveBeenCalled();
  });
  it('invites three, rotates early and excludes refusals', async () => {
    const { service, row, state } = setup();
    Object.assign(state, { instant: { since: Date.now(), phase: 'search', asap: true } });
    await service.run(row.id);
    expect(state.invited).toEqual(['a', 'b', 'c']);
    for (const id of ['a', 'b', 'c']) await service.run(row.id, { id, dto: { accepted: false } });
    expect(state.excluded).toEqual(['a', 'b', 'c']);
    expect(state.invited).toEqual(['d']);
  });

  it('replaces only the next assignment when the active shift overruns', async () => {
    const { service, row, state, schedules, notify, payment } = setup();
    Object.assign(state, {
      instant: { phase: 'search', asap: true, previous: 'prior', travel: 15 },
    });
    Object.assign(row, {
      caregiverId: 'cg',
      status: S.CONFIRMED,
      startTime: new Date(Date.now() + 44 * minute),
    });
    const prior = { id: 'prior', status: S.IN_PROGRESS, endTime: new Date(Date.now() - minute) };
    const release = jest.fn();
    Object.assign(schedules, { release });
    const manager = {
      findOne: async () => row,
      findOneBy: async () => prior,
      insert: jest.fn(),
      save: jest.fn(),
    };
    Object.assign(service, {
      db: {
        query: jest
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([{ id: row.id }]),
        transaction: (fn: (arg: typeof manager) => unknown) => fn(manager),
      },
    });
    await service.sweepInstant();
    expect(release).toHaveBeenCalledWith(row.id, 'cg', true);
    expect(row.status).toBe(S.SEARCHING_CAREGIVER);
    expect(prior.status).toBe(S.IN_PROGRESS);
    expect(payment.bookingFunds).not.toHaveBeenCalled();
    expect(notify.sendNotification).toHaveBeenCalledTimes(2);
  });
  it.each([false, true])(
    'rechecks departure under lock before releasing auto assignment (started=%s)',
    async (started) => {
      const { service, row, state, schedules, payment } = setup();
      const now = Date.now();
      Object.assign(state, {
        instant: {
          since: now - 65000,
          phase: 'search',
          asap: true,
          departure: { auto: true, from: now - 60000, started: started ? now - 1 : undefined },
        },
        deadline: now + 25000,
      });
      Object.assign(row, { caregiverId: 'cg', status: S.CONFIRMED });
      const release = jest.fn();
      Object.assign(schedules, { release });
      const m = { findOne: async () => row, insert: jest.fn(), save: jest.fn() };
      Object.assign(service, {
        db: {
          query: jest
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ id: row.id }]),
          transaction: (fn: (arg: typeof m) => unknown) => fn(m),
        },
      });
      await service.sweepInstant();
      expect(release).toHaveBeenCalledTimes(started ? 0 : 1);
      expect(state.deadline).toBe(now + 25000);
      expect(state.excluded).toEqual(started ? [] : ['cg']);
      expect(payment.bookingFunds).not.toHaveBeenCalled();
    },
  );
  it('rotates invitations then accepts a board claim only once', async () => {
    const { service, row, state, schedules } = setup();
    await service.run(row.id);
    expect(state.invited).toEqual(['a', 'b', 'c']);
    await service.run(row.id, { id: 'a', dto: { accepted: false } });
    expect(state.invited).toEqual(['b', 'c']);
    state.next = 0;
    await service.run(row.id);
    expect(state.invited).toEqual(['d']);
    state.next = 0;
    await service.run(row.id);
    expect(state.open).toBe(true);
    await expect(service.run(row.id, { id: 'd', dto: { accepted: true } })).rejects.toThrow();
    const claim = { id: 'a', dto: { accepted: true, fromBoard: true } };
    expect((await service.run(row.id, claim)).status).toBe(S.CONFIRMED);
    await expect(service.run(row.id, claim)).rejects.toThrow();
    expect(schedules.assign).toHaveBeenCalledTimes(1);
  });
  it('releases held funds once when the search expires', async () => {
    const { service, row, state, payment } = setup();
    state.deadline = 0;
    await service.run(row.id);
    await service.run(row.id);
    expect(row.status).toBe(S.NO_CAREGIVER_AVAILABLE);
    expect(payment.bookingFunds).toHaveBeenCalledTimes(1);
    expect(row.paymentStatus).toBe('RELEASED');
  });
  it('skips an insolvent auto candidate without repeating the warning', async () => {
    const { service, row, notify, candidates, manual, schedules } = setup();
    row.paymentProvider = 'CASH';
    candidates.mockResolvedValue({ manual: [], auto: [{ ...manual[0], auto: true }] });
    await service.run(row.id);
    await service.run(row.id);
    expect(notify.sendNotification).toHaveBeenCalledTimes(1);
    expect(schedules.assign).not.toHaveBeenCalled();
  });
});
