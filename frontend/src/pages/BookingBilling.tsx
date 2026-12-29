import { paymentDeadline, cashToCollect } from './booking-payment';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { bookingsApi, type Booking } from '../api/bookings.api';
import { formatVnd } from '../types';

const button =
  'rounded-lg border border-accent-border bg-page px-3 py-2 text-accent-ink disabled:opacity-50';

export function Countdown({ until }: { until: number }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.ceil((until - now) / 1000);
  return (
    <span className="font-mono tabular-nums">
      {left > 0 ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : 'Đã hết hạn'}
    </span>
  );
}

export function BookingBilling({
  booking,
  now,
  reload,
}: {
  booking: Booking;
  now: number;
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const bill = booking.billing;
  if (!bill) return null;
  const pending = bill.stage === 'PENDING';
  const balance =
    bill.stage === 'DEPOSIT' && booking.status === 'ARRIVED' && booking.paymentProvider !== 'CASH';
  const expires = pending ? bill.expiresAt : balance ? paymentDeadline(booking) : undefined;
  const expired = !!expires && expires <= now;
  const walletPending =
    pending && (bill.scheduled ? bill.depositProvider : booking.paymentProvider) === 'WALLET';
  async function act(action: Parameters<typeof bookingsApi.billing>[1]) {
    if (expires && Date.now() >= expires && action !== 'refresh') {
      setNotice('Đã hết hạn thanh toán.');
      await reload();
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const updated = await bookingsApi.billing(booking.id, action);
      if (action === 'refresh' && updated.billing?.stage === bill?.stage)
        setNotice('Chưa nhận được xác nhận thanh toán.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Không cập nhật được thanh toán');
    } finally {
      await reload();
      setBusy(false);
    }
  }
  return (
    <section className="space-y-2 rounded-xl bg-surface p-4 text-sm">
      <p>
        Giá gốc {formatVnd(bill.base)}{' '}
        {bill.fees.map((f) => (
          <span key={f.label}>
            {' '}
            · {f.label} +{formatVnd(f.amount)}
          </span>
        ))}
      </p>
      {bill.scheduled && (
        <p>
          Cọc {formatVnd(bill.deposit)}{' '}
          {booking.status === 'COMPLETED'
            ? booking.paymentProvider === 'CASH' && (
                <> · Thu tiền mặt {formatVnd(cashToCollect(booking))}</>
              )
            : bill.stage !== 'CLOSED' && <> · Còn lại {formatVnd(bill.remaining)}</>}
        </p>
      )}
      {bill.stage === 'CLOSED' && (
        <Link className="text-accent-ink underline" to="/wallet">
          Kiểm tra khoản hoàn và phí trong ví
        </Link>
      )}
      {pending && bill.groupId !== booking.id ? (
        <a className="text-accent-ink underline" href={'#booking-' + bill.groupId}>
          Thanh toán tại đơn đầu chuỗi
        </a>
      ) : (
        (pending || balance) && (
          <>
            <p className="font-medium">
              {pending
                ? bill.scheduled
                  ? 'Cọc trước khi tìm nhân viên'
                  : 'Thanh toán trước khi tìm nhân viên'
                : 'Thanh toán trước khi bắt đầu ca'}{' '}
              · {formatVnd(pending ? bill.initial : bill.remaining)}{' '}
              {expires && (
                <>
                  · <Countdown until={expires} />
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {bill.payUrl && /^https:\/\//i.test(bill.payUrl) && !expired && (
                <a
                  className={button}
                  href={bill.payUrl}
                  onClick={(e) => {
                    if (expires && Date.now() >= expires) {
                      e.preventDefault();
                      setNotice('QR đã hết hạn.');
                      void reload();
                    }
                  }}
                  target="_blank"
                  rel="noreferrer"
                >
                  Mở QR payOS
                </a>
              )}
              {(pending || bill.payUrl) && (
                <button className={button} disabled={busy} onClick={() => act('refresh')}>
                  {walletPending && !expired
                    ? 'Thử lại bằng ví'
                    : pending && !expired && !bill.payUrl
                      ? 'Tiếp tục thanh toán'
                      : 'Kiểm tra thanh toán'}
                </button>
              )}
              {walletPending && !expired && (
                <Link className={button} to="/wallet">
                  Nạp ví
                </Link>
              )}
              {balance && !expired && (
                <>
                  {!bill.payUrl && (
                    <button className={button} disabled={busy} onClick={() => act('balance')}>
                      {booking.paymentProvider === 'WALLET' ? 'Tạm giữ từ ví' : 'Tạo QR payOS'}
                    </button>
                  )}
                  {booking.paymentProvider === 'WALLET' && (
                    <Link className={button} to="/wallet">
                      Nạp ví
                    </Link>
                  )}
                  <button className={button} disabled={busy} onClick={() => act('cash')}>
                    Đổi sang tiền mặt
                  </button>
                </>
              )}
              {pending && (
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Hủy yêu cầu đặt lịch và QR cho toàn bộ đơn?'))
                      void act('cancel');
                  }}
                >
                  Hủy yêu cầu
                </button>
              )}
            </div>
            {notice && <p role="status">{notice}</p>}
          </>
        )
      )}
    </section>
  );
}
