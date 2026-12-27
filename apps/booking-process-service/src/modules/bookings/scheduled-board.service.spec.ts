import { BookingStatus as S, CaregiverStatus, Specialty } from '@app/contracts';
import { ScheduledBoardService, preview } from './scheduled-board.service';
import { DispatchService } from './dispatch.service';
import { day, minute, Dispatch } from './dispatch.policy';
import { advance, boardRadius } from './scheduled.policy';
import { BookingEntity as Booking } from './entities/booking.entity';
function setup() {
  const now = Date.now(),
    start = now + 3 * day;
  const x: Dispatch = {
    v2: true,
    serviceName: 'Chăm sóc',
    certificate: 'NONE',
    next: now,
    open: false,
    invited: [],
    seen: [],
    excluded: [],
    deadline: start,
    scheduled: { phase: 'board', created: now, version: 1 },
    preview: preview('Nguyễn Văn A 0901234567 cần hỗ trợ đi lại'),
  };
  const b = {
    id: '1',
    serviceAddress: '123 Lê Lợi, Quận 1, TP Hồ Chí Minh',
    serviceLat: 10,
    serviceLon: 106,
    dispatch: x,
    startTime: new Date(start),
    endTime: new Date(start + 60 * minute),
    grossAmount: '100000',
    paymentProvider: 'WALLET',
    customerId: 'c',
    status: S.SEARCHING_CAREGIVER,
  } as Booking;
  const m = {
    query: jest.fn().mockResolvedValue([]),
    find: jest.fn().mockResolvedValue([]),
    findOne: async () => b,
    save: jest.fn(),
    insert: jest.fn(),
  };
  const db = { manager: m, transaction: (f: Function) => f(m) };
  const profile = {
    status: CaregiverStatus.APPROVED,
    userId: 'cg',
    baseLat: 10,
    baseLon: 106,
    major: Specialty.CAREGIVER,
  };
  const board = new ScheduledBoardService(
    db as never,
    { fetchCaregiverIndexFeed: async () => ({ items: [profile] }) } as never,
  );
  const release = jest.fn();
  const assign = jest.fn().mockResolvedValue(['slot']);
  const svc = new DispatchService(
    db as never,
    {} as never,
    { assign, release } as never,
    { sendNotification: jest.fn() } as never,
    {} as never,
    {} as never,
    board,
  );
  return { x, b, svc, m, board, profile, assign, release, start, now };
}
describe('Scheduled board', () => {
  it('releases a generated schedule after the booking write rolls back', async () => {
    const { b, svc, m, release } = setup();
    m.save.mockRejectedValueOnce(new Error('rollback'));
    m.findOne = jest
      .fn()
      .mockResolvedValueOnce(b)
      .mockResolvedValueOnce({ ...b, caregiverId: null });
    await expect(
      svc.run(b.id, { id: 'cg', dto: { accepted: true, fromBoard: true, offerVersion: 1 } }),
    ).rejects.toThrow('rollback');
    expect(release).toHaveBeenCalledWith(b.id, 'cg', true);
  });
  it('keeps the board open after a 90 second online search and closes it when claimed', async () => {
    const { x, b, svc, assign } = setup();
    b.startTime = new Date(Date.now() + 40 * minute);
    b.endTime = new Date(+b.startTime + 60 * minute);
    x.instant = { since: Date.now() - 91000, phase: 'search', asap: false };
    x.next = 0;
    await svc.run(b.id);
    expect(x.instant.phase).toBe('wait');
    expect(x.deadline).toBe(+b.startTime);
    await svc.run(b.id, { id: 'cg', dto: { accepted: true, fromBoard: true, offerVersion: 1 } });
    expect(b.dispatch?.scheduled?.confirmed).toBe(true);
    expect(assign).toHaveBeenCalledTimes(1);
  });
  it('opens only permitted direct offers and honors a refusal', async () => {
    const { x, b, svc, board, m } = setup();
    x.direct = 'cg';
    x.fallback = true;
    Object.assign(x.scheduled!, { phase: 'exclusive', directUntil: Date.now() + minute });
    expect(await board.check(m as never, b, 'cg')).toMatchObject({ direct: true });
    await svc.run(b.id, { id: 'cg', dto: { accepted: false, fromBoard: true, offerVersion: 1 } });
    expect(x.scheduled?.phase).toBe('board');
    expect(await board.check(m as never, b, 'cg')).toBeUndefined();
  });

  it('matches offline by home, never exposes free text or exact address', async () => {
    const { b, m, board, profile } = setup();
    const card = await board.check(m as never, b, 'cg');
    expect(card).toMatchObject({ income: 85000, care: 'hỗ trợ đi lại', direct: false });
    expect(JSON.stringify(card)).not.toMatch(/Nguyễn|090123|Lê Lợi|serviceLat|patientId/);
    profile.baseLat = 11;
    expect(await board.check(m as never, b, 'cg')).toBeUndefined();
  });
  it('claims without registered availability once, closes both channels', async () => {
    const { b, svc, assign } = setup();
    await svc.run(b.id);
    const response = { id: 'cg', dto: { accepted: true, fromBoard: true, offerVersion: 1 } };
    await expect(
      svc.run(b.id, { ...response, dto: { ...response.dto, offerVersion: 2 } }),
    ).rejects.toThrow();
    await svc.run(b.id, response);
    expect(b.status).toBe(S.CONFIRMED);
    expect(b.dispatch?.scheduled?.confirmed).toBe(false);
    expect(assign).toHaveBeenCalledWith(expect.any(Array), false, false, true);
    await expect(svc.run(b.id, response)).rejects.toThrow();
    expect(assign).toHaveBeenCalledTimes(1);
  });
  it('opens online exactly at 60 minutes, keeps the scheduled deadline', () => {
    const { x, start, now } = setup();
    expect(boardRadius(x, start, now)).toBe(10);
    advance(x, start, now + day);
    expect(boardRadius(x, start, now + day)).toBe(20);
    expect(boardRadius(x, start, start - day)).toBe(30);
    advance(x, start, start - 60 * minute - 1);
    expect(x.instant).toBeUndefined();
    advance(x, start, start - 60 * minute);
    expect(x.instant).toBeDefined();
    expect(x.deadline).toBe(start);
    advance(x, start, start);
    expect(x.scheduled?.phase).toBe('choice');
    expect(x.deadline).toBe(start + 15 * minute);
  });
  it('keeps unsplit series and private requests off auto', () => {
    for (const variant of ['series', 'private']) {
      const { x, start } = setup();
      if (variant === 'series')
        x.starts = [new Date(start).toISOString(), new Date(start + day).toISOString()];
      else {
        x.direct = 'cg';
        x.scheduled!.phase = 'exclusive';
        x.scheduled!.directUntil = start - 60 * minute;
      }
      expect(advance(x, start, start - 60 * minute)).not.toHaveLength(0);
      expect(advance(x, start, start - 60 * minute)).toHaveLength(0);
      expect(x.instant).toBeUndefined();
    }
  });
});
