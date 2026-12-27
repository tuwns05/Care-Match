import { ScheduleStatus } from '@app/contracts';
import { SchedulesService, travelWindow } from './schedules.service';

describe('booking schedule guards', () => {
  it('allows a shift exactly 30 minutes away even across midnight', () => {
    const { bufferStart, bufferEnd } = travelWindow(
      new Date('2027-01-01T00:15:00Z'),
      new Date('2027-01-01T02:00:00Z'),
    );
    expect(bufferStart.toISOString()).toBe('2026-12-31T23:45:00.000Z');
    expect(bufferEnd.toISOString()).toBe('2027-01-01T02:30:00.000Z');
  });

  it('only reopens a confirmed slot for explicit cancellation, even after the Redis key expired', async () => {
    const scheduleRepo = { update: jest.fn(), delete: jest.fn() };
    const service = Object.assign(Object.create(SchedulesService.prototype), {
      scheduleRepo,
      redis: { get: jest.fn().mockResolvedValue(null) },
    }) as SchedulesService;
    const request = { bookingId: 'b', caregiverId: 'cg' };
    await service.releaseScheduleHold(request);
    expect(scheduleRepo.update).not.toHaveBeenCalled();
    expect(scheduleRepo.delete).not.toHaveBeenCalled();
    await service.releaseScheduleHold({ ...request, cancelConfirmed: true });
    expect(scheduleRepo.delete).toHaveBeenCalledWith({ ...request, instant: true });
    expect(scheduleRepo.update).toHaveBeenCalledWith(
      {
        instant: false,
        ...request,
        status: expect.objectContaining({ value: [ScheduleStatus.BOOKED, ScheduleStatus.HELD] }),
      },
      { bookingId: null, status: ScheduleStatus.AVAILABLE, bookedStart: null, bookedEnd: null },
    );
  });
});

describe('generated appointments', () => {
  const first = {
    caregiverId: 'cg',
    bookingId: 'b',
    startTime: '2090-01-01T08:00Z',
    endTime: '2090-01-01T10:00Z',
  };
  const next = {
    ...first,
    bookingId: 'a',
    startTime: '2090-01-01T10:30Z',
    endTime: '2090-01-01T12:00Z',
  };
  const request = { generated: true, reserve: false, slots: [first, next] };

  function fixture() {
    const repo = {
      find: jest.fn().mockResolvedValue([]),
      create: (value: object) => value,
      save: jest
        .fn()
        .mockImplementation((rows) =>
          rows.map((row: typeof first) => ({ id: row.bookingId, ...row })),
        ),
    };
    const manager = {
      transaction: jest.fn().mockImplementation((fn) => fn(manager)),
      query: jest.fn().mockResolvedValue([]),
      getRepository: () => repo,
    };
    const service = Object.assign(Object.create(SchedulesService.prototype), {
      scheduleRepo: { manager },
    }) as SchedulesService;
    return { service, repo, manager };
  }

  it('creates the series without availability and returns the same rows on retry', async () => {
    const { service, repo } = fixture();
    await expect(service.assign(request)).resolves.toEqual(['b', 'a']);
    repo.find.mockResolvedValue(await repo.save.mock.results[0].value);
    await expect(service.assign(request)).resolves.toEqual(['b', 'a']);
    await expect(
      service.assign({ ...request, slots: [{ ...first, caregiverId: 'other' }] }),
    ).rejects.toThrow();
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  it('rejects the entire series when the travel buffer is short by one minute', async () => {
    const { service, repo } = fixture();
    await expect(
      service.assign({ ...request, slots: [first, { ...next, startTime: '2090-01-01T10:29Z' }] }),
    ).rejects.toThrow();
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('checks the replacement before writing and preserves schedule IDs', async () => {
    const { service, repo, manager } = fixture();
    const move = { ...request, move: true };
    await expect(service.assign(move)).rejects.toThrow();
    await service.assign(request);
    repo.find.mockResolvedValue(await repo.save.mock.results[0].value);
    const swapped = {
      ...move,
      slots: [
        { ...next, bookingId: 'b' },
        { ...first, bookingId: 'a' },
      ],
    };
    manager.query.mockImplementation(async (sql: string) =>
      sql.includes('FROM schedules') ? [{}] : [],
    );
    await expect(service.assign(swapped)).rejects.toThrow();
    expect(repo.save).toHaveBeenCalledTimes(1);
    manager.query.mockResolvedValue([]);
    await expect(service.assign(swapped)).resolves.toEqual(['b', 'a']);
    expect(repo.save.mock.calls[1][0][0]).toMatchObject({
      id: 'b',
      bookedStart: new Date(next.startTime),
    });
  });
});
