import { JourneyService, expiredDeparture } from './journey.service';
import { matrix, route } from './routing';
import type { BookingEntity as Booking } from './entities/booking.entity';

const t = 1700000000000;
function setup() {
  const departure = { from: t, auto: true, started: undefined as number | undefined };
  const b = {
    id: 'b',
    caregiverId: 'cg',
    serviceLat: 10,
    serviceLon: 106,
    scheduleId: 's',
    startTime: new Date(t + 600000),
    endTime: new Date(t + 3600000),
    dispatch: { instant: { departure } },
  };
  const w = {
    session_id: 'key',
    verified_at: new Date(t),
    last_seen: new Date(t),
    lat: 11,
    lon: 107,
  };
  const m = {
    findOne: jest.fn().mockResolvedValue(b),
    findOneBy: jest.fn().mockResolvedValue(b),
    query: jest.fn().mockResolvedValue([w]),
    exists: jest.fn().mockResolvedValue(false),
    save: jest.fn(),
  };
  const db = {
    manager: m,
    transaction: (fn: Function) => fn(m),
    query: jest.fn().mockResolvedValue([{ id: b.id }]),
  };
  const notify = { sendNotification: jest.fn() };
  const service = new JourneyService(db as never, notify as never);
  return { m, service, w, b, departure, notify };
}
const original = process.env.OSRM_URL;
beforeEach(() => {
  delete process.env.OSRM_URL;
  jest.spyOn(Date, 'now').mockReturnValue(t + 59999);
});
afterEach(() => {
  jest.restoreAllMocks();
  if (original === undefined) delete process.env.OSRM_URL;
  else process.env.OSRM_URL = original;
});
describe('departure and journey', () => {
  it('accepts once before 60s, including retries after the deadline', async () => {
    const { service, m, departure } = setup();
    await service.depart('b', 'cg', 'key');
    jest.spyOn(Date, 'now').mockReturnValue(t + 60000);
    await service.depart('b', 'cg', 'key');
    expect(m.save).toHaveBeenCalledTimes(1);
    expect(expiredDeparture(departure, t + 60000)).toBe(false);
  });
  it('rejects other sessions, early starts and exactly 60s for auto only', async () => {
    const { service, departure, w } = setup();
    await expect(service.depart('b', 'cg', 'other')).rejects.toThrow();
    jest.spyOn(Date, 'now').mockReturnValue(t - 1);
    await expect(service.depart('b', 'cg', 'key')).rejects.toThrow();
    jest.spyOn(Date, 'now').mockReturnValue(t + 60000);
    w.last_seen = new Date(t + 60000);
    await expect(service.depart('b', 'cg', 'key')).rejects.toThrow();
    departure.auto = false;
    await expect(service.depart('b', 'cg', 'key')).resolves.toBeDefined();
  });
  it('does not reveal pre-departure or previous job positions', async () => {
    const { service, m, departure, w } = setup();
    await expect(service.track('b', 'owner')).rejects.toThrow();
    expect(m.findOneBy).toHaveBeenCalledWith(expect.anything(), {
      id: 'b',
      customerId: 'owner',
      status: 'CONFIRMED',
    });
    departure.started = t + 1;
    expect(await service.track('b', 'owner')).toEqual({ point: null });
    w.last_seen = new Date(t + 2);
    m.exists.mockResolvedValue(true);
    expect(await service.track('b', 'owner')).toEqual({ point: null });
  });
  it('rechecks assignment after routing', async () => {
    const { service, m, departure, b } = setup();
    departure.started = t;
    m.findOneBy.mockResolvedValueOnce(b).mockResolvedValueOnce(null);
    await expect(service.track('b', 'owner')).rejects.toThrow();
  });
  it('warns once when GPS is lost', async () => {
    const { service, departure, notify } = setup();
    departure.started = t;
    for (const elapsed of [60000, 90000]) {
      jest.spyOn(Date, 'now').mockReturnValue(t + elapsed);
      await service.sweep();
    }
    expect(notify.sendNotification).toHaveBeenCalledTimes(1);
  });
});
describe('OSRM', () => {
  const b = { serviceLat: 10, serviceLon: 106 } as Booking;
  const p = { lat: 11, lon: 107 };
  it('batches sources, respects unreachable routes and converts geojson order', async () => {
    process.env.OSRM_URL = 'http://routing.local';
    const mock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 'Ok', durations: [[121], [null]] })),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 'Ok',
            routes: [
              {
                duration: 121,
                geometry: {
                  coordinates: [
                    [107, 11],
                    [106, 10],
                  ],
                },
              },
            ],
          }),
        ),
      );
    expect(await matrix([p, p], b)).toEqual([
      { trip: 3, routed: true },
      { trip: Infinity, routed: false },
    ]);
    expect(mock.mock.calls[0][0]).toContain('107,11;107,11;106,10?sources=0;1&destinations=2');
    expect(await route(p, b)).toEqual({
      trip: 3,
      line: [
        [11, 107],
        [10, 106],
      ],
    });
  });
  it('keeps estimates local if unset, falls back on timeout without inventing a line', async () => {
    const mock = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('timeout'));
    expect((await matrix([p], b))[0].routed).toBe(false);
    expect(mock).not.toHaveBeenCalled();
    process.env.OSRM_URL = 'http://routing.local';
    expect((await route(p, b)).line).toEqual([]);
  });
});
