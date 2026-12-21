import { Check, Clock, FileText, MapPin, RefreshCcw, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { bookingsApi, type Booking } from '../../api/bookings.api';
import { ApiError } from '../../api/client';
import { StatusDot } from '../../components/StatusDot';
import type { CaregiverShellContext } from '../../layouts/CaregiverShell';
import { formatVnd } from '../../types';
import { CareRecordDrawer } from './CareRecordDrawer';
import { ShiftSchedulePanel } from './ShiftSchedulePanel';

type WorkspaceTab = 'invitations' | 'active' | 'history';

const REJECT_REASONS = ['Bận đột xuất', 'Khoảng cách xa', 'Chưa phù hợp chuyên môn'];
const HISTORY_STATUSES = new Set([
  'COMPLETED',
  'CANCELLED',
  'NO_CAREGIVER_AVAILABLE',
  'EXPIRED',
]);

function formatShiftRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const datePart = start.toLocaleDateString('vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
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

export function CaregiverBookingsPage() {
  const shellContext = useOutletContext<CaregiverShellContext | undefined>();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('invitations');
  const [invitations, setInvitations] = useState<Booking[]>([]);
  const [activeBookings, setActiveBookings] = useState<Booking[]>([]);
  const [historyBookings, setHistoryBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState(REJECT_REASONS[0]);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [openRecordId, setOpenRecordId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [pending, mine] = await Promise.all([
        bookingsApi.listPendingInvitations(),
        bookingsApi.listMine({ page: 1, limit: 100 }),
      ]);
      setInvitations(pending);
      setActiveBookings(
        mine.items.filter((b) => b.status === 'CONFIRMED' || b.status === 'IN_PROGRESS'),
      );
      setHistoryBookings(mine.items.filter((b) => HISTORY_STATUSES.has(b.status)));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách ca');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const sync = () => {
      Promise.all([
        bookingsApi.listPendingInvitations(),
        bookingsApi.listMine({ page: 1, limit: 100 }),
      ])
        .then(([pending, mine]) => {
          if (!active) return;
          setInvitations(pending);
          setActiveBookings(
            mine.items.filter((b) => b.status === 'CONFIRMED' || b.status === 'IN_PROGRESS'),
          );
          setHistoryBookings(mine.items.filter((b) => HISTORY_STATUSES.has(b.status)));
          setError('');
        })
        .catch((err: unknown) => {
          if (!active) return;
          setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách ca');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    sync();
    const timer = window.setInterval(sync, 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const handleAccept = async (bookingId: string) => {
    setWorkingId(bookingId);
    setError('');
    setSuccess('');
    try {
      await bookingsApi.respondToInvitation(bookingId, true);
      setSuccess('Đã nhận ca chăm sóc');
      setActiveTab('active');
      await loadData();
      shellContext?.refreshReadiness();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể nhận ca');
    } finally {
      setWorkingId(null);
    }
  };

  const handleReject = async (bookingId: string) => {
    setWorkingId(bookingId);
    setError('');
    setSuccess('');
    try {
      await bookingsApi.respondToInvitation(bookingId, false, rejectReason.trim() || undefined);
      setRejectingId(null);
      setSuccess('Đã từ chối lời mời và trả lại ca trống');
      await loadData();
      shellContext?.refreshReadiness();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể từ chối lời mời');
    } finally {
      setWorkingId(null);
    }
  };

  const handleCancel = async (bookingId: string) => {
    if (!cancelReason.trim()) {
      setError('Vui lòng nhập lý do hủy ca');
      return;
    }
    setWorkingId(bookingId);
    setError('');
    setSuccess('');
    try {
      await bookingsApi.cancel(bookingId, cancelReason.trim());
      setCancellingId(null);
      setCancelReason('');
      setSuccess('Đã hủy ca và trả lịch về trống');
      await loadData();
      shellContext?.refreshReadiness();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể hủy ca');
    } finally {
      setWorkingId(null);
    }
  };

  const handleShiftAction = async (booking: Booking, action: 'checkIn' | 'checkOut') => {
    setWorkingId(booking.id);
    setError('');
    setSuccess('');
    try {
      if (action === 'checkIn') {
        await bookingsApi.checkIn(booking.id);
        setOpenRecordId(booking.id);
        setSuccess('Đã bắt đầu ca chăm sóc');
      } else {
        const result = await bookingsApi.checkOut(booking.id);
        setSuccess(
          booking.paymentProvider === 'CASH' || !result.settlement
            ? `Đã hoàn tất ca và xác nhận thu ${formatVnd(Number(booking.totalAmount))} tiền mặt`
            : `Đã hoàn tất ca. Thu nhập cộng vào ví: ${formatVnd(result.settlement.caregiverAmount)}`,
        );
        setActiveTab('history');
      }
      await loadData();
      shellContext?.refreshReadiness();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể cập nhật trạng thái ca');
    } finally {
      setWorkingId(null);
    }
  };

  const tabs: { id: WorkspaceTab; label: string; count: number }[] = [
    { id: 'invitations', label: 'Lời mời chờ nhận', count: invitations.length },
    { id: 'active', label: 'Đang phụ trách', count: activeBookings.length },
    { id: 'history', label: 'Lịch sử ca', count: historyBookings.length },
  ];

  return (
    <div className="animate-page-enter space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Ca rảnh & Nhận ca
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Quản lý lịch rảnh, phản hồi lời mời trong 90 giây và ghi hồ sơ chăm sóc
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-[12px] text-ink-muted sm:inline">Tự làm mới 10 giây</span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-hairline bg-page px-3 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface hover:text-ink"
          >
            <RefreshCcw size={15} strokeWidth={1.5} />
            <span>Làm mới</span>
          </button>
        </div>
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

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="space-y-4">
          <div
            role="tablist"
            aria-label="Phân loại ca làm việc"
            className="flex flex-wrap gap-1 rounded-[12px] border border-hairline bg-page p-1"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-[8px] px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 ${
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
              Đang tải danh sách ca
            </div>
          ) : activeTab === 'invitations' ? (
            invitations.length === 0 ? (
              <div className="rounded-[16px] border border-hairline bg-page p-8 text-center">
                <p className="text-[15px] font-medium text-ink">Chưa có lời mời nhận ca</p>
                <p className="mt-1 text-[13px] text-ink-secondary">
                  Khai thêm ca rảnh ở bảng bên phải để hệ thống tự động gửi lời mời phù hợp
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {invitations.map((booking) => {
                  const isRejecting = rejectingId === booking.id;
                  return (
                    <article
                      key={booking.id}
                      className="rounded-[16px] border border-hairline bg-page p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-mono text-[13px] font-medium text-ink">
                              #{booking.id.slice(0, 8)}
                            </span>
                            <StatusDot status={booking.status} />
                            {booking.paymentProvider === 'CASH' && (
                              <span className="rounded-[6px] border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                Thu tiền mặt
                              </span>
                            )}
                          </div>
                          <p className="flex items-center gap-2 font-mono text-[13px] tabular-nums text-ink-secondary">
                            <Clock size={15} strokeWidth={1.5} className="shrink-0 text-ink-muted" />
                            <span>{formatShiftRange(booking.startTime, booking.endTime)}</span>
                          </p>
                        </div>
                        <p className="font-mono text-[16px] font-medium tabular-nums text-ink">
                          {formatVnd(Number(booking.totalAmount))}
                        </p>
                      </div>

                      <p className="mt-3 flex items-start gap-2 text-[13px] text-ink-secondary">
                        <MapPin
                          size={15}
                          strokeWidth={1.5}
                          className="mt-0.5 shrink-0 text-ink-muted"
                        />
                        <span>{booking.serviceAddress}</span>
                      </p>

                      {booking.symptomNote && (
                        <div className="mt-3 rounded-[10px] border border-hairline bg-surface px-3.5 py-2.5">
                          <p className="text-[12px] font-medium text-ink-secondary">
                            Ghi chú tình trạng
                          </p>
                          <p className="mt-1 text-[13px] leading-5 text-ink">
                            {booking.symptomNote}
                          </p>
                        </div>
                      )}

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={workingId !== null}
                          onClick={() => void handleAccept(booking.id)}
                          className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-accent px-4 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
                        >
                          <Check size={15} strokeWidth={1.5} />
                          <span>Nhận ca</span>
                        </button>
                        <button
                          type="button"
                          disabled={workingId !== null}
                          onClick={() => {
                            setRejectingId(isRejecting ? null : booking.id);
                            setRejectReason(REJECT_REASONS[0]);
                          }}
                          className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-hairline bg-page px-3.5 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface hover:text-ink disabled:opacity-60"
                        >
                          <X size={15} strokeWidth={1.5} />
                          <span>Từ chối</span>
                        </button>
                      </div>

                      {isRejecting && (
                        <div className="animate-panel-swap mt-3 space-y-2.5 rounded-[10px] bg-surface p-3">
                          <div className="flex flex-wrap gap-1.5">
                            {REJECT_REASONS.map((reason) => (
                              <button
                                key={reason}
                                type="button"
                                onClick={() => setRejectReason(reason)}
                                className={`rounded-[8px] border px-2.5 py-1 text-[12px] transition-colors ${
                                  rejectReason === reason
                                    ? 'border-accent-border bg-accent-soft text-accent-ink'
                                    : 'border-hairline bg-page text-ink-secondary hover:text-ink'
                                }`}
                              >
                                {reason}
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="Nhập lý do từ chối"
                            className="h-9 w-full rounded-[8px] border border-hairline-strong bg-page px-3 text-[13px] text-ink focus:border-accent"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={workingId !== null}
                              onClick={() => void handleReject(booking.id)}
                              className="h-9 rounded-[8px] border border-status-err/30 bg-status-err/10 px-3.5 text-[13px] font-medium text-status-err disabled:opacity-60"
                            >
                              Xác nhận từ chối
                            </button>
                            <button
                              type="button"
                              onClick={() => setRejectingId(null)}
                              className="h-9 rounded-[8px] px-3 text-[13px] text-ink-secondary hover:text-ink"
                            >
                              Đóng
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )
          ) : activeTab === 'active' ? (
            activeBookings.length === 0 ? (
              <div className="rounded-[16px] border border-hairline bg-page p-8 text-center">
                <p className="text-[15px] font-medium text-ink">Chưa có ca đang phụ trách</p>
                <p className="mt-1 text-[13px] text-ink-secondary">
                  Khi bạn nhận lời mời, ca sẽ chuyển sang đây để bắt đầu và ghi hồ sơ
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {activeBookings.map((booking) => {
                  const isCancelling = cancellingId === booking.id;
                  const isRecordOpen = openRecordId === booking.id;
                  return (
                    <article
                      key={booking.id}
                      className="rounded-[16px] border border-hairline bg-page p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-mono text-[13px] font-medium text-ink">
                              #{booking.id.slice(0, 8)}
                            </span>
                            <StatusDot status={booking.status} />
                            {booking.paymentProvider === 'CASH' && (
                              <span className="rounded-[6px] border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                Thu tiền mặt
                              </span>
                            )}
                          </div>
                          <p className="flex items-center gap-2 font-mono text-[13px] tabular-nums text-ink-secondary">
                            <Clock size={15} strokeWidth={1.5} className="shrink-0 text-ink-muted" />
                            <span>{formatShiftRange(booking.startTime, booking.endTime)}</span>
                          </p>
                        </div>
                        <p className="font-mono text-[16px] font-medium tabular-nums text-ink">
                          {formatVnd(Number(booking.totalAmount))}
                        </p>
                      </div>

                      <p className="mt-3 flex items-start gap-2 text-[13px] text-ink-secondary">
                        <MapPin
                          size={15}
                          strokeWidth={1.5}
                          className="mt-0.5 shrink-0 text-ink-muted"
                        />
                        <span>{booking.serviceAddress}</span>
                      </p>

                      {booking.symptomNote && (
                        <div className="mt-3 rounded-[10px] border border-hairline bg-surface px-3.5 py-2.5">
                          <p className="text-[12px] font-medium text-ink-secondary">
                            Ghi chú tình trạng
                          </p>
                          <p className="mt-1 text-[13px] leading-5 text-ink">
                            {booking.symptomNote}
                          </p>
                        </div>
                      )}

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        {booking.status === 'CONFIRMED' ? (
                          <>
                            <button
                              type="button"
                              disabled={workingId !== null}
                              onClick={() => void handleShiftAction(booking, 'checkIn')}
                              className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-accent px-4 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
                            >
                              Bắt đầu ca
                            </button>
                            <button
                              type="button"
                              disabled={workingId !== null}
                              onClick={() => {
                                setCancellingId(isCancelling ? null : booking.id);
                                setCancelReason('');
                              }}
                              className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-hairline bg-page px-3.5 text-[13px] font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-status-err disabled:opacity-60"
                            >
                              Hủy ca
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={workingId !== null}
                              onClick={() => void handleShiftAction(booking, 'checkOut')}
                              className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-accent px-4 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
                            >
                              {booking.paymentProvider === 'CASH'
                                ? 'Hoàn tất & đã thu tiền mặt'
                                : 'Hoàn tất ca'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setOpenRecordId(isRecordOpen ? null : booking.id)}
                              className={`inline-flex h-9 items-center gap-2 rounded-[8px] border px-3.5 text-[13px] font-medium transition-colors ${
                                isRecordOpen
                                  ? 'border-accent-border bg-accent-soft text-accent-ink'
                                  : 'border-hairline bg-page text-ink-secondary hover:bg-surface hover:text-ink'
                              }`}
                            >
                              <FileText size={15} strokeWidth={1.5} />
                              <span>Hồ sơ chăm sóc</span>
                            </button>
                          </>
                        )}
                      </div>

                      {isCancelling && (
                        <div className="animate-panel-swap mt-3 space-y-2.5 rounded-[10px] bg-surface p-3">
                          <input
                            type="text"
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="Nhập lý do hủy ca"
                            className="h-9 w-full rounded-[8px] border border-hairline-strong bg-page px-3 text-[13px] text-ink focus:border-accent"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={workingId !== null}
                              onClick={() => void handleCancel(booking.id)}
                              className="h-9 rounded-[8px] border border-status-err/30 bg-status-err/10 px-3.5 text-[13px] font-medium text-status-err disabled:opacity-60"
                            >
                              Xác nhận hủy ca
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

                      {isRecordOpen && <CareRecordDrawer bookingId={booking.id} />}
                    </article>
                  );
                })}
              </div>
            )
          ) : historyBookings.length === 0 ? (
            <div className="rounded-[16px] border border-hairline bg-page p-8 text-center">
              <p className="text-[15px] font-medium text-ink">Chưa có lịch sử ca</p>
              <p className="mt-1 text-[13px] text-ink-secondary">
                Các ca hoàn tất hoặc đã hủy sẽ hiển thị tại đây
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {historyBookings.map((booking) => {
                const isRecordOpen = openRecordId === booking.id;
                const canViewRecords = booking.status === 'COMPLETED';
                return (
                  <article
                    key={booking.id}
                    className="rounded-[16px] border border-hairline bg-page p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-[13px] font-medium text-ink">
                            #{booking.id.slice(0, 8)}
                          </span>
                          <StatusDot status={booking.status} />
                          {booking.paymentProvider === 'CASH' && booking.paymentStatus === 'PAID' && (
                            <span className="rounded-[6px] border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Tiền mặt · Đã thu
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[13px] tabular-nums text-ink-secondary">
                          {formatShiftRange(booking.startTime, booking.endTime)}
                        </p>
                      </div>
                      <p className="font-mono text-[15px] font-medium tabular-nums text-ink">
                        {formatVnd(Number(booking.totalAmount))}
                      </p>
                    </div>

                    <p className="mt-2 text-[13px] text-ink-secondary">{booking.serviceAddress}</p>
                    {booking.cancelReason && (
                      <p className="mt-2 text-[13px] text-ink-muted">
                        Lý do: {booking.cancelReason}
                      </p>
                    )}

                    {canViewRecords && (
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={() => setOpenRecordId(isRecordOpen ? null : booking.id)}
                          className={`inline-flex h-9 items-center gap-2 rounded-[8px] border px-3.5 text-[13px] font-medium transition-colors ${
                            isRecordOpen
                              ? 'border-accent-border bg-accent-soft text-accent-ink'
                              : 'border-hairline bg-page text-ink-secondary hover:bg-surface hover:text-ink'
                          }`}
                        >
                          <FileText size={15} strokeWidth={1.5} />
                          <span>Hồ sơ chăm sóc</span>
                        </button>
                      </div>
                    )}

                    {isRecordOpen && canViewRecords && <CareRecordDrawer bookingId={booking.id} />}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <div className="lg:sticky lg:top-6">
          <ShiftSchedulePanel onSchedulesChanged={shellContext?.refreshReadiness} />
        </div>
      </div>
    </div>
  );
}
