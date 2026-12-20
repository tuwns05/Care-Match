import { CalendarCheck, Check, Clock, MapPin, RefreshCcw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { bookingsApi, type Booking } from '../../api/bookings.api';
import { formatVnd } from '../../types';

function formatBookingTime(value: string) {
  return new Date(value).toLocaleString('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function BookingDetails({ booking }: { booking: Booking }) {
  return (
    <div className="mt-3 grid gap-2 text-[13px] text-ink-secondary sm:grid-cols-2">
      <p className="flex items-center gap-2">
        <Clock size={15} />
        {formatBookingTime(booking.startTime)}
      </p>
      <p className="flex items-center gap-2">
        <MapPin size={15} />
        <span className="truncate">{booking.serviceAddress}</span>
      </p>
      <p>Giá trị lịch khám: {formatVnd(Number(booking.totalAmount))}</p>
      <p>Mã dịch vụ: {booking.serviceId}</p>
    </div>
  );
}

export function CaregiverBookingsPage() {
  const [invitations, setInvitations] = useState<Booking[]>([]);
  const [myBookings, setMyBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchBookings = useCallback(
    () =>
      Promise.all([
        bookingsApi.listPendingInvitations(),
        bookingsApi.listMine({ page: 1, limit: 100 }),
      ]),
    [],
  );

  const updateBookings = (pending: Booking[], mine: { items: Booking[] }) => {
    setInvitations(pending);
    setMyBookings(
      mine.items.filter(
        (booking) => booking.status === 'CONFIRMED' || booking.status === 'IN_PROGRESS',
      ),
    );
    setError('');
  };

  const loadBookings = useCallback(async () => {
    try {
      const [pending, mine] = await fetchBookings();
      updateBookings(pending, mine);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải lịch khám');
    } finally {
      setLoading(false);
    }
  }, [fetchBookings]);

  useEffect(() => {
    let active = true;
    void fetchBookings()
      .then(([pending, mine]) => {
        if (active) updateBookings(pending, mine);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Không thể tải lịch khám');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchBookings]);

  const acceptBooking = async (bookingId: string) => {
    setWorkingId(bookingId);
    setError('');
    setSuccess('');
    try {
      await bookingsApi.respondToInvitation(bookingId);
      setSuccess('Đã nhận lịch khám.');
      await loadBookings();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể nhận lịch khám');
    } finally {
      setWorkingId(null);
    }
  };

  const updateBooking = async (booking: Booking, action: 'checkIn' | 'checkOut') => {
    setWorkingId(booking.id);
    setError('');
    setSuccess('');
    try {
      if (action === 'checkIn') {
        await bookingsApi.checkIn(booking.id);
        setSuccess('Đã bắt đầu ca chăm sóc.');
      } else {
        const result = await bookingsApi.checkOut(booking.id);
        setSuccess(
          `Đã hoàn tất ca. Thu nhập của bạn: ${formatVnd(result.settlement.caregiverAmount)}.`,
        );
      }
      await loadBookings();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể cập nhật lịch khám');
    } finally {
      setWorkingId(null);
    }
  };

  return (
    <div className="animate-page-enter space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-accent-ink">Điều phối chăm sóc</p>
          <h1 className="mt-1 text-[28px] font-medium tracking-[-0.02em] text-ink">Lịch khám</h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Nhận lịch, bắt đầu ca và hoàn tất để ghi nhận thu nhập vào ví
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadBookings()}
          aria-label="Làm mới lịch khám"
          className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-hairline bg-page px-3 text-[13px] font-medium text-ink-secondary hover:bg-surface"
        >
          <RefreshCcw size={15} />
          Làm mới
        </button>
      </div>

      {error && (
        <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="rounded-[12px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-[14px] text-emerald-700">
          {success}
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-[17px] font-medium text-ink">Lịch đang chờ nhận</h2>
        {loading ? (
          <p className="text-[14px] text-ink-muted">Đang tải lịch khám</p>
        ) : invitations.length === 0 ? (
          <div className="rounded-[12px] border border-hairline bg-page p-6 text-[14px] text-ink-muted">
            Hiện không có lịch khám mới
          </div>
        ) : (
          invitations.map((booking) => (
            <article key={booking.id} className="rounded-[12px] border border-hairline bg-page p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-[14px] font-medium text-ink">
                    Lịch khám · {booking.id.slice(0, 8)}
                  </p>
                  <BookingDetails booking={booking} />
                </div>
                <button
                  type="button"
                  disabled={workingId !== null}
                  onClick={() => void acceptBooking(booking.id)}
                  className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-accent px-4 text-[13px] font-semibold text-white disabled:opacity-60"
                >
                  <Check size={15} />
                  Nhận lịch
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-[17px] font-medium text-ink">
          <CalendarCheck size={18} />
          Lịch đã nhận
        </h2>
        {loading ? (
          <p className="text-[14px] text-ink-muted">Đang tải lịch khám</p>
        ) : myBookings.length === 0 ? (
          <div className="rounded-[12px] border border-hairline bg-page p-6 text-[14px] text-ink-muted">
            Bạn chưa có lịch khám đang xử lý
          </div>
        ) : (
          myBookings.map((booking) => (
            <article key={booking.id} className="rounded-[12px] border border-hairline bg-page p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-[14px] font-medium text-ink">
                    Lịch khám · {booking.id.slice(0, 8)}
                  </p>
                  <BookingDetails booking={booking} />
                </div>
                {booking.status === 'CONFIRMED' ? (
                  <button
                    type="button"
                    disabled={workingId !== null}
                    onClick={() => void updateBooking(booking, 'checkIn')}
                    className="h-10 rounded-[8px] border border-hairline px-4 text-[13px] font-semibold text-ink hover:bg-surface disabled:opacity-60"
                  >
                    Bắt đầu ca
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={workingId !== null}
                    onClick={() => void updateBooking(booking, 'checkOut')}
                    className="h-10 rounded-[8px] bg-accent px-4 text-[13px] font-semibold text-white disabled:opacity-60"
                  >
                    Hoàn tất ca
                  </button>
                )}
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
