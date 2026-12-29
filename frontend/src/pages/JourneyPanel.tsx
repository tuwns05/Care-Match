import { useState, useEffect, lazy, Suspense } from 'react';
import { bookingsApi, type Booking, type Journey } from '../api/bookings.api';
const JourneyMap = lazy(() => import('./JourneyMap'));

const time = (at: number) => new Date(at).toLocaleTimeString('vi-VN');
export function Departure({ booking, reload }: { booking: Booking; reload: () => Promise<void> }) {
  const d = booking.dispatch?.instant?.departure;
  const [now, tick] = useState(Date.now),
    [busy, setBusy] = useState(false),
    [error, warn] = useState('');
  useEffect(() => {
    if (!d || d.started) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [d?.from, d?.started]);
  if (!d || booking.status !== 'CONFIRMED') return null;
  const left = Math.ceil((d.from + 60000 - now) / 1000);
  const early = now < d.from,
    expired = d.auto && left <= 0;
  async function start() {
    setBusy(true);
    warn('');
    try {
      const session = sessionStorage.getItem('work-session-' + booking.caregiverId);
      if (!session) throw new Error('Hãy mở phiên Online trên thiết bị này');
      await bookingsApi.depart(booking.id, session);
      await reload();
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Không thể xác nhận xuất phát');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-2 rounded-xl border border-hairline bg-page p-4 text-sm">
      <div className="font-medium">{booking.serviceAddress}</div>
      {d.started ? (
        <p>Đang di chuyển · Giữ GPS và trang nhân viên mở</p>
      ) : (
        <>
          <p className="tabular-nums">
            {early
              ? 'Giờ xuất phát ' + time(d.from)
              : expired
                ? 'Hết hạn xác nhận · Đang kiểm tra lại ca'
                : d.auto
                  ? 'Còn ' + left + ' giây để xác nhận xuất phát'
                  : 'Đã nhận ca · Chờ xuất phát'}
          </p>
          {!early && !expired && (
            <>
              <p className="text-ink-secondary">
                Khách sẽ thấy vị trí của bạn đến khi bạn xác nhận đã đến hoặc đơn kết thúc
              </p>
              <button
                type="button"
                className="rounded-lg bg-accent px-4 py-2 font-medium text-white disabled:opacity-50"
                disabled={busy}
                onClick={start}
              >
                Bắt đầu di chuyển
              </button>
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function JourneyPanel({ booking }: { booking: Booking }) {
  const i = booking.dispatch?.instant,
    d = i?.departure;
  const [data, set] = useState<Journey>();
  useEffect(() => {
    if (!d?.started) return;
    let active = true,
      running = false;
    async function refresh() {
      if (running) return;
      running = true;
      try {
        const result = await bookingsApi.journey(booking.id);
        if (active) set(result);
      } catch {
        if (active) set({ point: null });
      } finally {
        running = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [booking.id, d?.started]);
  if (!d) return null;
  if (!d.started)
    return (
      <p className="text-sm">
        Đã phân công · Chờ nhân viên xuất phát · {i?.routed ? 'Dự kiến đến' : 'Ước tính đến'}{' '}
        {time(Date.parse(booking.startTime))}
      </p>
    );
  if (!data?.point) return <p className="text-sm">Đang di chuyển · Chờ cập nhật GPS</p>;
  return (
    <section className="space-y-2 text-sm">
      <p className="font-medium tabular-nums">
        Đang di chuyển · {data.line.length ? 'Dự kiến đến' : 'Ước tính theo GPS'}{' '}
        {time(data.point.at + data.trip * 60000)} · {data.trip} phút
      </p>
      <Suspense fallback={<p>Đang tải bản đồ…</p>}>
        <JourneyMap data={data} />
      </Suspense>
      <p className="text-ink-secondary">
        Xanh dương · Nhân viên lúc {time(data.point.at)} — Xanh lá · Điểm chăm sóc
      </p>
    </section>
  );
}
