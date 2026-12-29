type StatusTone = 'ok' | 'warn' | 'err' | 'muted';

const STATUS_MAP: Record<string, { label: string; tone: StatusTone }> = {
  ACTIVE: { label: 'Đang hoạt động', tone: 'ok' },
  INACTIVE: { label: 'Chưa kích hoạt', tone: 'muted' },
  LOCKED: { label: 'Đã khóa', tone: 'err' },
  APPROVED: { label: 'Đã duyệt', tone: 'ok' },
  PENDING: { label: 'Chờ duyệt', tone: 'warn' },
  REJECTED: { label: 'Từ chối', tone: 'err' },
  PAUSED: { label: 'Tạm ngưng', tone: 'muted' },
  SUSPENDED: { label: 'Đình chỉ', tone: 'err' },
  UNVERIFIED: { label: 'Chưa xác minh', tone: 'muted' },
  VERIFIED: { label: 'Đã xác minh eKYC', tone: 'ok' },
  AVAILABLE: { label: 'Trống', tone: 'ok' },
  HELD: { label: 'Đang giữ', tone: 'warn' },
  BOOKED: { label: 'Đã chốt', tone: 'ok' },
  SEARCHING_CAREGIVER: { label: 'Đang tìm nhân viên', tone: 'warn' },
  WAITING_CAREGIVER: { label: 'Chờ phản hồi', tone: 'warn' },
  PENDING_PAYMENT: { label: 'Chờ thanh toán', tone: 'warn' },
  ARRIVED: { label: 'Đã đến', tone: 'ok' },
  CONFIRMED: { label: 'Đã xác nhận', tone: 'ok' },
  IN_PROGRESS: { label: 'Đang thực hiện', tone: 'ok' },
  COMPLETED: { label: 'Hoàn tất', tone: 'ok' },
  CANCELLED: { label: 'Đã hủy', tone: 'err' },
  EXPIRED: { label: 'Hết hạn', tone: 'muted' },
  NO_CAREGIVER_AVAILABLE: { label: 'Chưa có nhân viên', tone: 'muted' },
};

const DOT_COLOR: Record<StatusTone, string> = {
  ok: 'bg-status-ok',
  warn: 'bg-status-warn',
  err: 'bg-status-err',
  muted: 'bg-ink-muted',
};

export function StatusDot({ status, label }: { status: string; label?: string }) {
  const mapped = STATUS_MAP[status] ?? { label: status, tone: 'muted' as StatusTone };
  return (
    <span className="inline-flex items-center gap-2 text-[13px] leading-5 text-ink-secondary">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_COLOR[mapped.tone]}`} />
      <span>{label ?? mapped.label}</span>
    </span>
  );
}
