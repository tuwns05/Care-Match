import { useState } from 'react';
import { bookingsApi, type Booking, type ScheduledAction } from '../api/bookings.api';

const dateTime = (v: string | number) =>
  new Date(v).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const hour = 3600000;

export function ScheduledActions({
  booking,
  now,
  customer = false,
  reload,
}: {
  booking: Booking;
  now: number;
  customer?: boolean;
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [time, setTime] = useState('');
  const s = booking.dispatch?.scheduled;
  const assigned = booking.status === 'CONFIRMED';
  if (
    !s ||
    (!assigned &&
      (!customer || !['SEARCHING_CAREGIVER', 'WAITING_CAREGIVER'].includes(booking.status)))
  )
    return null;
  const left = Date.parse(booking.startTime) - now;
  const count = assigned ? 1 : (s.count ?? 1);
  const series = count > 1;
  const urgent = series && left <= hour;
  const privateOffer = s.phase === 'exclusive';
  const expired = privateOffer && s.directUntil != null && s.directUntil <= now;
  const confirmDue = !s.confirmed && left <= 3 * hour && left > hour;
  const canMove =
    !assigned ||
    (!s.move &&
      left > 0 &&
      (s.confirmed || left > hour) &&
      !booking.dispatch?.instant?.departure?.started);
  const act = async (action: ScheduledAction, confirmation?: string) => {
    const newTime =
      action === 'move' || (action === 'replace' && assigned && time)
        ? Date.parse(time)
        : undefined;
    if (newTime !== undefined && (!Number.isFinite(newTime) || newTime <= Date.now() + hour)) {
      setError('Chọn giờ mới cách hiện tại hơn 60 phút.');
      return;
    }
    if (confirmation && !window.confirm(confirmation)) return;
    setError('');
    setBusy(true);
    try {
      await bookingsApi.scheduledAction(
        booking.id,
        s.version,
        action,
        newTime ? new Date(newTime).toISOString() : undefined,
      );
      setTime('');
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không cập nhật được lịch.');
      await reload();
    } finally {
      setBusy(false);
    }
  };
  const button = (action: ScheduledAction, label: string, question?: string) => (
    <button
      type="button"
      className="rounded-lg border border-hairline bg-page px-3 py-2 font-medium text-accent-ink disabled:opacity-50"
      disabled={busy}
      onClick={() => void act(action, question)}
    >
      {label}
    </button>
  );
  return (
    <div className="my-3 space-y-2 rounded-xl bg-surface p-3 text-sm">
      {assigned ? (
        <>
          {s.confirmed ? (
            <p>Nhân viên đã xác nhận giữ ca.</p>
          ) : confirmDue ? (
            <p>Cần xác nhận giữ ca trước {dateTime(Date.parse(booking.startTime) - hour)}.</p>
          ) : left > 3 * hour ? (
            <p>Nhân viên xác nhận giữ ca trước giờ hẹn 3 tiếng.</p>
          ) : null}
          {!customer && confirmDue && button('confirm', 'Xác nhận giữ ca')}
          {!customer && !booking.dispatch?.instant?.departure?.started && (
            <p>Hãy bật Online và GPS khi xuất phát.</p>
          )}
          {s.move && (
            <div className="space-y-2">
              <p>
                Đề nghị đổi sang {dateTime(s.move.startTime)}. Lịch cũ được giữ đến khi nhân viên
                đồng ý. Hạn trả lời {dateTime(s.move.expires)}.
              </p>
              {!customer && s.move.expires > now && (
                <div className="flex flex-wrap gap-2">
                  {button('approve', 'Đồng ý đổi lịch')}
                  {button('reject', 'Từ chối đổi lịch')}
                </div>
              )}
            </div>
          )}
          {customer && s.declined && (
            <p>
              Yêu cầu đổi lịch không được chấp thuận. Bạn có thể giữ lịch cũ hoặc chọn giờ mới và
              tìm người khác.
            </p>
          )}
        </>
      ) : (
        <>
          {series && (
            <p className="font-medium">
              Cả chuỗi gồm {count} ca ·{' '}
              {urgent
                ? 'Chưa có người nhận. Hãy đặt lại hoặc hủy cả chuỗi.'
                : 'Đang tìm một nhân viên nhận trọn lịch.'}
            </p>
          )}
          {s.phase === 'choice' ? (
            <p>
              Đã đến giờ hẹn. Nếu không phản hồi trước {dateTime(s.until!)}, lịch sẽ tự hủy miễn
              phí.
            </p>
          ) : s.phase === 'wait' ? (
            <p>Đang chờ thêm đến {dateTime(s.until!)}.</p>
          ) : privateOffer ? (
            <p>
              {expired || s.declined
                ? 'Lời mời riêng không được nhận.'
                : 'Đã gửi riêng. Hạn phản hồi ' + dateTime(s.directUntil!)}
            </p>
          ) : !series && s.urgent ? (
            <p>Đang tìm thêm nhân viên Online cho giờ hẹn này.</p>
          ) : s.expanded && !urgent ? (
            <p>Đã chờ 24 giờ. Hệ thống tiếp tục tìm trong phạm vi rộng hơn.</p>
          ) : !series ? (
            <p>Đang tìm nhân viên cho ca đặt trước.</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {!series && !s.exclusive && s.phase === 'choice' && button('wait', 'Chờ thêm 30 phút')}
            {expired &&
              !urgent &&
              button('replace', 'Tìm nhân viên khác', 'Mở đơn cho các nhân viên phù hợp khác?')}
            {series &&
              !urgent &&
              s.phase === 'board' &&
              now - s.created >= 86400000 &&
              button(
                'split',
                'Tách chuỗi',
                'Đồng ý để các nhân viên khác nhau nhận từng ca trong ' + count + ' ca?',
              )}
            {button(
              'cancel',
              series ? 'Hủy miễn phí toàn bộ chuỗi' : 'Hủy miễn phí',
              series ? 'Hủy miễn phí toàn bộ ' + count + ' ca?' : 'Hủy miễn phí ca này?',
            )}
          </div>
        </>
      )}
      {customer && canMove && (
        <details open={urgent || undefined}>
          <summary className="cursor-pointer font-medium text-accent-ink">
            {series ? 'Đặt lại toàn bộ chuỗi' : assigned ? 'Đề nghị đổi lịch' : 'Đổi giờ'}
          </summary>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label>
              {series ? 'Giờ mới của ca đầu' : 'Giờ mới'} (sau hơn 60 phút)
              <input
                type="datetime-local"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="mt-1 block h-10 max-w-full rounded-lg border border-hairline bg-page px-2"
              />
            </label>
            {button(
              'move',
              assigned ? 'Gửi yêu cầu' : series ? 'Đặt lại ' + count + ' ca' : 'Xác nhận đổi giờ',
              series ? 'Dời toàn bộ ' + count + ' ca theo giờ mới của ca đầu?' : undefined,
            )}
            {assigned &&
              s.declined &&
              button(
                'replace',
                'Tìm người khác',
                'Gỡ lịch của nhân viên hiện tại và tìm người khác ' +
                  (time ? 'lúc ' + dateTime(time) : 'vào giờ cũ') +
                  '?',
              )}
          </div>
        </details>
      )}
      {error && (
        <p role="alert" className="text-status-err">
          {error}
        </p>
      )}
    </div>
  );
}
