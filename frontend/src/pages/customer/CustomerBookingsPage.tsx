import { BookingBilling } from '../BookingBilling';
import { CustomerDispute } from '../AttendanceEvidence';
import { ScheduledActions } from '../ScheduledActions';
import { JourneyPanel } from '../JourneyPanel';
import { useClaims, ClaimPanel } from '../Claims';
import { ShiftPanel } from '../ShiftPanel';
import { Clock, FileText, MapPin, Phone, RefreshCcw, Star, User, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { bookingsApi, type Booking } from '../../api/bookings.api';
import {
  CARE_RECORD_TYPE_LABELS,
  careRecordsApi,
  type CareRecord,
} from '../../api/care-records.api';
import { catalogApi } from '../../api/catalog.api';
import { ApiError } from '../../api/client';
import { profileApi } from '../../api/profile.api';
import { StatusDot } from '../../components/StatusDot';
import { formatVnd, SPECIALTY_LABELS, type CareService, type Patient } from '../../types';

type BookingFilter = 'all' | 'active' | 'history';

const ACTIVE_STATUSES = new Set([
  'SEARCHING_CAREGIVER',
  'WAITING_CAREGIVER',
  'PENDING_PAYMENT',
  'CONFIRMED',
  'ARRIVED',
  'IN_PROGRESS',
]);

const CANCELLABLE_STATUSES = new Set([
  'SEARCHING_CAREGIVER',
  'WAITING_CAREGIVER',
  'PENDING_PAYMENT',
  'CONFIRMED',
  'ARRIVED',
]);

const RECORD_STATUSES = new Set(['IN_PROGRESS', 'COMPLETED']);

function formatShiftRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const datePart = start.toLocaleDateString('vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const startTime = start.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const endTime = end.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${datePart} · ${startTime}–${endTime}`;
}

function getPaymentBadge(booking: Booking): { label: string; className: string } {
  if (booking.status === 'CANCELLED' && Number(booking.cancellationFee) > 0)
    return {
      label: 'Phí hủy · ' + formatVnd(Number(booking.cancellationFee)),
      className: 'border-hairline bg-surface text-ink-secondary',
    };
  if (booking.billing) {
    const label =
      booking.billing.stage === 'PENDING'
        ? 'Chờ thanh toán'
        : booking.paymentStatus === 'REFUNDED'
          ? 'Đã hoàn tiền'
          : booking.status === 'CANCELLED'
            ? 'Đã hủy'
            : (booking.paymentProvider === 'PAYOS'
                ? 'QR payOS'
                : booking.paymentProvider === 'CASH'
                  ? 'Tiền mặt'
                  : 'Ví') +
              (booking.billing.stage === 'DEPOSIT'
                ? ' · Đã cọc'
                : booking.paymentStatus === 'PAID'
                  ? ' · Đã thanh toán'
                  : '');
    return { label, className: 'border-hairline bg-surface text-ink-secondary' };
  }
  if (booking.status === 'CANCELLED' && booking.paymentProvider === 'CASH')
    return { label: 'Hủy miễn phí', className: 'border-hairline bg-surface text-ink-secondary' };
  if (booking.paymentStatus === 'HELD' || booking.paymentStatus === 'RELEASED') {
    return {
      label: booking.paymentStatus === 'HELD' ? 'Ví · Đang tạm giữ' : 'Đã giải phóng tiền giữ',
      className: 'border-hairline bg-surface text-ink-secondary',
    };
  }
  if (booking.paymentStatus === 'REFUNDED') {
    return {
      label: 'Đã hoàn tiền',
      className: 'border-hairline bg-surface text-ink-secondary',
    };
  }
  if (booking.paymentProvider === 'CASH') {
    return booking.paymentStatus === 'PAID'
      ? {
          label: 'Tiền mặt · Đã thu',
          className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
        }
      : {
          label: 'Tiền mặt · Trả sau ca',
          className: 'border-amber-200 bg-amber-50 text-amber-800',
        };
  }
  if (booking.paymentStatus === 'PAID') {
    return {
      label: 'Ví · Đã thanh toán',
      className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    };
  }
  return {
    label: 'Chưa thanh toán',
    className: 'border-hairline bg-surface text-ink-secondary',
  };
}

export function CustomerBookingsPage() {
  const claims = useClaims();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [services, setServices] = useState<CareService[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [filter, setFilter] = useState<BookingFilter>('all');
  const [now, setNow] = useState(Date.now);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [favorites, setFavorites] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    bookingsApi
      .favorites()
      .then(setFavorites)
      .catch(() => setError('Không tải được mục yêu thích'));
  }, []);

  const [success, setSuccess] = useState('');

  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [workingId, setWorkingId] = useState<string | null>(null);

  const [openRecordId, setOpenRecordId] = useState<string | null>(null);
  const [recordsByBooking, setRecordsByBooking] = useState<Record<string, CareRecord[]>>({});
  const [loadingRecordId, setLoadingRecordId] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    try {
      const page = await bookingsApi.listAllMine();
      setNow(Date.now());
      setBookings(page.items);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách lịch đã đặt');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      bookingsApi.listAllMine(),
      catalogApi.listServices(1, 100),
      profileApi.listMyPatients(1, 100),
    ])
      .then(([bookingRes, serviceRes, patientRes]) => {
        if (!active) return;
        if (bookingRes.status === 'fulfilled') {
          setNow(Date.now());
          setBookings(bookingRes.value.items);
          setError('');
        } else {
          const reason = bookingRes.reason;
          setError(
            reason instanceof ApiError ? reason.message : 'Không thể tải danh sách lịch đã đặt',
          );
        }
        if (serviceRes.status === 'fulfilled') {
          setServices(serviceRes.value.items);
        }
        if (patientRes.status === 'fulfilled') {
          setPatients(patientRes.value.items);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loading && window.location.hash.startsWith('#booking-'))
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: 'center' });
  }, [loading]);
  const pendingRoots = new Set(
    bookings
      .filter(
        (b) =>
          b.seriesId === b.id &&
          b.dispatch?.scheduled &&
          !b.caregiverId &&
          ACTIVE_STATUSES.has(b.status),
      )
      .map((b) => b.id),
  );
  const completedCount = bookings.filter((b) => b.status === 'COMPLETED').length;
  const refreshClaims = claims.refresh;
  useEffect(() => {
    if (completedCount) void refreshClaims();
  }, [completedCount, refreshClaims]);
  const activeShift = bookings.some(
    (b) =>
      b.status === 'IN_PROGRESS' ||
      b.status === 'PENDING_PAYMENT' ||
      b.status === 'ARRIVED' ||
      ((b.dispatch?.instant || b.dispatch?.scheduled) &&
        ['CONFIRMED', 'SEARCHING_CAREGIVER', 'WAITING_CAREGIVER'].includes(b.status)),
  );
  async function choose(id: string, action: 'wait' | 'schedule', time?: string) {
    setWorkingId(id);
    try {
      await bookingsApi.choice(id, action, time ? new Date(time).toISOString() : undefined);
      await loadBookings();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể cập nhật đơn');
    } finally {
      setWorkingId(null);
    }
  }
  useEffect(() => {
    if (!activeShift) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadBookings();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [activeShift, loadBookings]);
  const serviceNameMap = useMemo(
    () => new Map(services.map((svc) => [svc.id, svc.name])),
    [services],
  );
  const patientNameMap = useMemo(
    () => new Map(patients.map((pat) => [pat.id, pat.fullName])),
    [patients],
  );

  const activeCount = useMemo(
    () => bookings.filter((b) => ACTIVE_STATUSES.has(b.status)).length,
    [bookings],
  );
  const historyCount = bookings.length - activeCount;

  const visibleBookings = useMemo(() => {
    if (filter === 'active') return bookings.filter((b) => ACTIVE_STATUSES.has(b.status));
    if (filter === 'history') return bookings.filter((b) => !ACTIVE_STATUSES.has(b.status));
    return bookings;
  }, [bookings, filter]);

  const handleCancel = async (bookingId: string) => {
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      setError('Vui lòng nhập lý do hủy lịch');
      return;
    }
    setWorkingId(bookingId);
    setError('');
    setSuccess('');
    try {
      await bookingsApi.cancel(bookingId, trimmed);
      setCancellingId(null);
      setCancelReason('');
      setSuccess('Đã hủy lịch đặt thành công');
      await loadBookings();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể hủy lịch đặt');
    } finally {
      setWorkingId(null);
    }
  };

  const toggleRecords = async (bookingId: string) => {
    if (openRecordId === bookingId) {
      setOpenRecordId(null);
      return;
    }
    setOpenRecordId(bookingId);
    if (recordsByBooking[bookingId]) return;
    setLoadingRecordId(bookingId);
    try {
      const res = await careRecordsApi.listByBooking(bookingId);
      setRecordsByBooking((prev) => ({ ...prev, [bookingId]: res.items }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải hồ sơ chăm sóc');
    } finally {
      setLoadingRecordId(null);
    }
  };

  const tabs: Array<{ id: BookingFilter; label: string; count: number }> = [
    { id: 'all', label: 'Tất cả', count: bookings.length },
    { id: 'active', label: 'Đang xử lý', count: activeCount },
    { id: 'history', label: 'Lịch sử', count: historyCount },
  ];

  return (
    <div className="animate-page-enter space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Lịch đã đặt
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Theo dõi trạng thái đơn, phương thức thanh toán và hồ sơ chăm sóc từng ca
          </p>
        </div>

        <button
          type="button"
          onClick={() => void Promise.all([loadBookings(), claims.refresh()])}
          className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-hairline bg-page px-3 text-[13px] font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
        >
          <RefreshCcw size={15} strokeWidth={1.5} />
          <span>Làm mới</span>
        </button>
      </header>

      {error && (
        <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
          {error}
        </div>
      )}
      {success && (
        <div
          role="status"
          className="rounded-[12px] border border-accent-border bg-accent-soft px-4 py-3 text-[14px] text-accent-ink"
        >
          {success}
        </div>
      )}

      <div
        role="tablist"
        aria-label="Phân loại lịch đã đặt"
        className="flex flex-wrap gap-1 rounded-[12px] border border-hairline bg-page p-1 sm:w-fit"
      >
        {tabs.map((tab) => {
          const selected = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setFilter(tab.id)}
              className={`inline-flex h-9 items-center justify-center gap-2 rounded-[8px] px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors ${
                selected
                  ? 'bg-accent-soft text-accent-ink'
                  : 'text-ink-secondary hover:bg-surface hover:text-ink'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[12px] tabular-nums opacity-75">{tab.count}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-[16px] border border-hairline bg-page p-6 text-[14px] text-ink-muted">
          Đang tải danh sách lịch đã đặt
        </div>
      ) : visibleBookings.length === 0 ? (
        <div className="rounded-[16px] border border-hairline bg-page p-10 text-center space-y-3">
          <p className="text-[15px] font-medium text-ink">Chưa có lịch đặt nào</p>
          <p className="text-[13px] text-ink-secondary">
            Chọn dịch vụ và khung giờ phù hợp để đặt lịch chăm sóc tại nhà
          </p>
          <div>
            <Link
              to="/booking"
              className="inline-flex h-10 items-center rounded-[10px] bg-accent px-5 text-[14px] font-medium text-white transition-colors hover:bg-accent-hover"
            >
              Đặt lịch ngay
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleBookings.map((booking) => {
            const serviceName = serviceNameMap.get(booking.serviceId) ?? 'Dịch vụ chăm sóc tại nhà';
            const patientName = patientNameMap.get(booking.patientId);
            const paymentBadge = getPaymentBadge(booking);
            const pendingSeries =
              !booking.caregiverId && booking.seriesId && pendingRoots.has(booking.seriesId);
            const canCancel =
              CANCELLABLE_STATUSES.has(booking.status) &&
              booking.billing?.stage !== 'PENDING' &&
              !booking.attendance?.evidencePending &&
              !(!booking.caregiverId && (booking.dispatch?.scheduled || pendingSeries));
            const canViewRecords = RECORD_STATUSES.has(booking.status);
            const isCancelling = cancellingId === booking.id;
            const isRecordOpen = openRecordId === booking.id;
            const records = recordsByBooking[booking.id] ?? [];

            return (
              <article
                id={'booking-' + booking.id}
                key={booking.id}
                className="rounded-[16px] border border-hairline bg-page p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-[13px] font-medium text-ink">
                        #{booking.id.slice(0, 8).toUpperCase()}
                      </span>
                      <StatusDot status={booking.status} />
                      <span
                        className={`rounded-[6px] border px-2 py-0.5 text-[11px] font-medium ${paymentBadge.className}`}
                      >
                        {paymentBadge.label}
                      </span>
                    </div>
                    <h2 className="text-[16px] font-medium text-ink">{serviceName}</h2>
                  </div>
                  <p className="font-mono text-[16px] font-medium tabular-nums text-ink">
                    {formatVnd(Number(booking.totalAmount))}
                  </p>
                </div>

                <div className="grid gap-1.5 text-[13px] text-ink-secondary sm:grid-cols-2">
                  <p className="flex items-center gap-2 font-mono tabular-nums">
                    <Clock size={15} strokeWidth={1.5} className="shrink-0 text-ink-muted" />
                    <span>
                      {!booking.dispatch?.scheduled &&
                      booking.dispatch?.instant?.asap &&
                      !booking.caregiverId
                        ? 'Sớm nhất trong 60 phút · ' +
                          Math.round(
                            (Date.parse(booking.endTime) - Date.parse(booking.startTime)) / 60000,
                          ) +
                          ' phút'
                        : formatShiftRange(booking.startTime, booking.endTime)}
                    </span>
                  </p>
                  {patientName && (
                    <p className="flex items-center gap-2">
                      <User size={15} strokeWidth={1.5} className="shrink-0 text-ink-muted" />
                      <span>{patientName}</span>
                    </p>
                  )}
                  <p className="flex items-start gap-2 sm:col-span-2">
                    <MapPin
                      size={15}
                      strokeWidth={1.5}
                      className="mt-0.5 shrink-0 text-ink-muted"
                    />
                    <span>{booking.serviceAddress}</span>
                  </p>
                </div>

                {booking.assignedCaregiver && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-accent-border bg-accent-soft/50 px-3.5 py-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="flex items-center gap-1.5 text-[12px] font-medium text-accent-ink">
                        <UserCheck size={14} strokeWidth={1.75} className="shrink-0" />
                        <span>Nhân viên phụ trách</span>
                      </p>
                      <p className="text-[14px] font-medium text-ink">
                        {booking.assignedCaregiver.fullName || 'Nhân viên chăm sóc'}
                        {booking.assignedCaregiver.major && (
                          <span className="font-normal text-ink-secondary">
                            {' '}
                            · {SPECIALTY_LABELS[booking.assignedCaregiver.major]}
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-ink-secondary">
                        {booking.assignedCaregiver.department && (
                          <span>{booking.assignedCaregiver.department}</span>
                        )}
                        {booking.assignedCaregiver.experienceYears != null && (
                          <span className="font-mono tabular-nums">
                            {booking.assignedCaregiver.experienceYears} năm kinh nghiệm
                          </span>
                        )}
                        {booking.assignedCaregiver.ratingCount > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-ink">
                            <Star size={12} className="fill-amber-400 text-amber-400" />
                            <span>{booking.assignedCaregiver.ratingAvg.toFixed(1)}</span>
                            <span className="text-ink-muted">
                              ({booking.assignedCaregiver.ratingCount})
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    {booking.assignedCaregiver.phone && (
                      <a
                        href={`tel:${booking.assignedCaregiver.phone}`}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] border border-hairline-strong bg-page px-3 font-mono text-[13px] tabular-nums text-ink transition-colors hover:bg-surface"
                      >
                        <Phone size={14} strokeWidth={1.5} className="text-accent-ink" />
                        <span>{booking.assignedCaregiver.phone}</span>
                      </a>
                    )}
                  </div>
                )}

                {booking.symptomNote && (
                  <div className="rounded-[10px] border border-hairline bg-surface px-3.5 py-2.5">
                    <p className="text-[12px] font-medium text-ink-secondary">Mô tả nhu cầu</p>
                    <p className="mt-0.5 text-[13px] leading-5 text-ink">{booking.symptomNote}</p>
                  </div>
                )}

                {booking.status === 'COMPLETED' &&
                  (claims.error ? (
                    <p role="alert">{claims.error}</p>
                  ) : (
                    <ClaimPanel
                      row={claims.rows.find((r) => r.booking_id === booking.id)}
                      reload={claims.refresh}
                    />
                  ))}
                {pendingSeries && booking.seriesId !== booking.id && (
                  <a
                    className="inline-block text-sm text-accent-ink underline"
                    href={'#booking-' + booking.seriesId}
                  >
                    Xem ca đầu để thay đổi toàn bộ chuỗi
                  </a>
                )}
                <ScheduledActions now={now} booking={booking} customer reload={loadBookings} />
                {!booking.dispatch?.scheduled &&
                  booking.dispatch?.instant &&
                  ['SEARCHING_CAREGIVER', 'WAITING_CAREGIVER'].includes(booking.status) && (
                    <div className="space-y-2 text-sm">
                      {booking.dispatch.instant.phase === 'choice' ? (
                        <>
                          <p>
                            Chưa tìm được người. Chọn trước{' '}
                            {new Date(booking.dispatch.deadline).toLocaleTimeString('vi-VN')} hoặc
                            hủy miễn phí.
                          </p>
                          {(booking.dispatch.instant.asap ||
                            Date.parse(booking.startTime) > now) && (
                            <button
                              className="font-medium text-accent-ink"
                              disabled={workingId === booking.id}
                              onClick={() => choose(booking.id, 'wait')}
                            >
                              Chờ thêm tối đa 15 phút
                            </button>
                          )}
                          {booking.billing ? (
                            <button
                              type="button"
                              disabled={workingId === booking.id}
                              className="block font-medium text-accent-ink"
                              onClick={async () => {
                                if (
                                  !window.confirm(
                                    'Hủy miễn phí đơn đặt ngay và mở trang đặt trước để xem báo giá, cọc 10%?',
                                  )
                                )
                                  return;
                                setWorkingId(booking.id);
                                try {
                                  await bookingsApi.cancel(booking.id, 'Đổi sang đặt trước');
                                  window.location.assign('/booking?serviceId=' + booking.serviceId);
                                } catch (e) {
                                  setError(e instanceof Error ? e.message : 'Không thể hủy đơn');
                                  setWorkingId(null);
                                }
                              }}
                            >
                              Hủy miễn phí và đặt lịch mới
                            </button>
                          ) : (
                            <form
                              className="flex flex-wrap items-center gap-2"
                              onSubmit={(e) => {
                                e.preventDefault();
                                void choose(
                                  booking.id,
                                  'schedule',
                                  String(new FormData(e.currentTarget).get('start')),
                                );
                              }}
                            >
                              <input
                                className="rounded border border-hairline p-2"
                                aria-label="Giờ đặt trước"
                                name="start"
                                type="datetime-local"
                                required
                              />
                              <button
                                className="font-medium text-accent-ink"
                                disabled={workingId === booking.id}
                              >
                                Đặt trước sau hơn 60 phút
                              </button>
                            </form>
                          )}
                        </>
                      ) : (
                        <p>
                          Đang tìm nhân viên Online đến{' '}
                          {new Date(booking.dispatch.deadline).toLocaleTimeString('vi-VN')}
                        </p>
                      )}
                    </div>
                  )}
                {booking.status === 'CONFIRMED' && booking.dispatch?.instant?.departure && (
                  <JourneyPanel
                    key={
                      booking.id +
                      '-' +
                      booking.caregiverId +
                      '-' +
                      booking.dispatch.instant.departure.from
                    }
                    booking={booking}
                  />
                )}
                <ShiftPanel booking={booking} customer reload={loadBookings} />
                <BookingBilling now={now} booking={booking} reload={loadBookings} />
                {booking.attendance?.evidencePending && <p>Đang xét báo cáo khách vắng mặt.</p>}
                {booking.billing &&
                  booking.paymentProvider === 'CASH' &&
                  booking.cancelReason === 'CUSTOMER_NO_SHOW' &&
                  booking.paymentStatus !== 'REFUNDED' && <CustomerDispute id={booking.id} />}
                {booking.cancelReason && (
                  <p className="text-[13px] text-ink-muted">
                    Lý do:{' '}
                    {booking.cancelReason === 'CUSTOMER_NO_SHOW'
                      ? 'Khách vắng mặt'
                      : booking.cancelReason === 'CAREGIVER_NO_SHOW'
                        ? 'Nhân viên vắng mặt'
                        : booking.cancelReason}
                  </p>
                )}

                {booking.status === 'NO_CAREGIVER_AVAILABLE' && (
                  <p className="text-[13px] text-ink-secondary">
                    Chưa có nhân viên phù hợp với khung giờ này. Bạn có thể chọn khung giờ hoặc dịch
                    vụ khác
                  </p>
                )}

                {booking.status === 'CONFIRMED' &&
                  booking.requiresArrival &&
                  (booking.billing || ['CASH', 'WALLET'].includes(booking.paymentProvider ?? '')) &&
                  now < Date.parse(booking.endTime) &&
                  now - Date.parse(booking.startTime) >= 900000 && (
                    <div className="flex flex-wrap items-center gap-4 rounded-lg bg-surface p-4 text-sm">
                      <span>
                        {booking.attendance?.wait
                          ? 'Đang chờ nhân viên'
                          : 'Nhân viên chưa xác nhận đã đến'}
                      </span>
                      {(['wait', 'replace'] as const)
                        .filter(
                          (action) =>
                            action === 'wait' || Date.parse(booking.endTime) > now + 900000,
                        )
                        .map((action) => (
                          <button
                            key={action}
                            disabled={workingId !== null}
                            className="font-medium text-accent-ink"
                            onClick={async () => {
                              setWorkingId(booking.id);
                              try {
                                await bookingsApi.attendance(booking.id, action);
                                await loadBookings();
                              } catch (e) {
                                setError(
                                  e instanceof Error ? e.message : 'Không cập nhật được lịch',
                                );
                              } finally {
                                setWorkingId(null);
                              }
                            }}
                          >
                            {action === 'wait' ? 'Tiếp tục chờ' : 'Tìm người thay thế'}
                          </button>
                        ))}
                      <span>
                        Bạn có thể hủy miễn phí.{' '}
                        {Date.parse(booking.endTime) > now + 900000
                          ? 'Nếu đổi người, giờ bắt đầu mới là 15 phút nữa và giờ kết thúc giữ nguyên.'
                          : 'Còn tối đa 15 phút nên không thể đổi người.'}
                      </span>
                    </div>
                  )}
                {!booking.billing &&
                  booking.status === 'ARRIVED' &&
                  booking.arrivedAt &&
                  Date.parse(booking.arrivedAt) <= Date.parse(booking.startTime) && (
                    <p className="text-sm text-ink-secondary">
                      Hủy từ giờ bắt đầu ca sẽ mất{' '}
                      {formatVnd(
                        Math.round(Number(booking.grossAmount ?? booking.totalAmount) / 10),
                      )}{' '}
                      và không hoàn mã ưu đãi.
                    </p>
                  )}
                {booking.seriesId && (
                  <p className="text-sm text-ink-secondary">
                    Lịch tuần · {booking.seriesId.slice(0, 8)}
                    {!booking.caregiverId && !booking.dispatch?.replacing && canCancel
                      ? ' · Hủy sẽ áp dụng cho cả chuỗi đang tìm'
                      : ''}
                  </p>
                )}
                {booking.caregiverId && booking.status === 'COMPLETED' && (
                  <div className="flex flex-wrap gap-4 text-sm">
                    <button
                      className="font-medium text-accent-ink"
                      onClick={() =>
                        bookingsApi
                          .favorite(
                            booking.caregiverId!,
                            !favorites.some((v) => v.id === booking.caregiverId),
                          )
                          .then(setFavorites)
                          .catch(() => setError('Không lưu được lựa chọn'))
                      }
                    >
                      {favorites.some((v) => v.id === booking.caregiverId)
                        ? 'Bỏ yêu thích'
                        : 'Thêm vào yêu thích'}
                    </button>
                    {favorites.some((v) => v.id === booking.caregiverId) && (
                      <Link
                        to={`/booking?serviceId=${booking.serviceId}&preferredId=${booking.caregiverId}`}
                      >
                        Đặt lại nhân viên này
                      </Link>
                    )}
                  </div>
                )}
                {(canCancel || canViewRecords) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {canViewRecords && (
                      <button
                        type="button"
                        onClick={() => void toggleRecords(booking.id)}
                        className={`inline-flex h-9 items-center gap-2 rounded-[8px] border px-3.5 text-[13px] font-medium transition-colors ${
                          isRecordOpen
                            ? 'border-accent-border bg-accent-soft text-accent-ink'
                            : 'border-hairline bg-page text-ink-secondary hover:bg-surface hover:text-ink'
                        }`}
                      >
                        <FileText size={15} strokeWidth={1.5} />
                        <span>Hồ sơ chăm sóc</span>
                      </button>
                    )}

                    {canCancel && (
                      <button
                        type="button"
                        disabled={workingId !== null}
                        onClick={() => {
                          setCancellingId(isCancelling ? null : booking.id);
                          setCancelReason('');
                        }}
                        className="inline-flex h-9 items-center rounded-[8px] border border-hairline bg-page px-3.5 text-[13px] font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-status-err disabled:opacity-60"
                      >
                        Hủy lịch
                      </button>
                    )}
                  </div>
                )}

                {canCancel && isCancelling && (
                  <div className="space-y-2.5 rounded-[10px] bg-surface p-3">
                    {booking.billing?.scheduled && (
                      <p>
                        Hủy trước giờ hẹn từ 5 giờ được hoàn toàn bộ cọc. Hủy muộn hơn có thể mất
                        50–100% cọc tùy bằng chứng di chuyển.
                      </p>
                    )}
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Nhập lý do hủy lịch"
                      className="h-9 w-full rounded-[8px] border border-hairline-strong bg-page px-3 text-[13px] text-ink focus:border-accent"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={workingId !== null}
                        onClick={() => void handleCancel(booking.id)}
                        className="h-9 rounded-[8px] border border-status-err/30 bg-status-err/10 px-3.5 text-[13px] font-medium text-status-err disabled:opacity-60"
                      >
                        Xác nhận hủy
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancellingId(null)}
                        className="h-9 rounded-[8px] px-3 text-[13px] text-ink-secondary hover:text-ink"
                      >
                        Đóng
                      </button>
                    </div>
                  </div>
                )}

                {isRecordOpen && (
                  <div className="rounded-[12px] border border-hairline bg-surface p-4 space-y-3">
                    <p className="text-[13px] font-medium text-ink">Ghi chú hồ sơ chăm sóc</p>
                    {loadingRecordId === booking.id ? (
                      <p className="text-[13px] text-ink-muted">Đang tải hồ sơ</p>
                    ) : records.length === 0 ? (
                      <p className="text-[13px] text-ink-muted">
                        Nhân viên chưa ghi chú hồ sơ cho ca này
                      </p>
                    ) : (
                      <ul className="space-y-2.5">
                        {records.map((rec) => {
                          const vitals = [
                            rec.vitalSigns?.bloodPressure
                              ? `HA ${rec.vitalSigns.bloodPressure}`
                              : null,
                            rec.vitalSigns?.heartRate != null
                              ? `Nhịp tim ${rec.vitalSigns.heartRate} bpm`
                              : null,
                            rec.vitalSigns?.temperature != null
                              ? `Nhiệt độ ${rec.vitalSigns.temperature}°C`
                              : null,
                            rec.vitalSigns?.spo2 != null ? `SpO2 ${rec.vitalSigns.spo2}%` : null,
                          ].filter(Boolean);
                          return (
                            <li
                              key={rec.id}
                              className="rounded-[10px] border border-hairline bg-page p-3 space-y-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                                <span className="font-medium text-accent-ink">
                                  {CARE_RECORD_TYPE_LABELS[rec.noteType]}
                                </span>
                                <span className="font-mono tabular-nums text-ink-muted">
                                  {new Date(rec.recordedAt).toLocaleString('vi-VN')}
                                </span>
                              </div>
                              {vitals.length > 0 && (
                                <p className="font-mono text-[12px] tabular-nums text-ink-secondary">
                                  {vitals.join(' · ')}
                                </p>
                              )}
                              <p className="whitespace-pre-wrap break-words text-[13px] leading-5 text-ink">
                                {rec.content}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
