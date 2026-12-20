import { CalendarPlus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import {
  SCHEDULE_STATUS_LABELS,
  schedulesApi,
  type CaregiverSchedule,
} from '../../api/schedules.api';
import { StatusDot } from '../../components/StatusDot';

interface ShiftPreset {
  id: string;
  label: string;
  start: string;
  end: string;
}

const SHIFT_PRESETS: ShiftPreset[] = [
  { id: 'morning', label: 'Sáng 07:30–11:30', start: '07:30', end: '11:30' },
  { id: 'afternoon', label: 'Chiều 13:30–17:30', start: '13:30', end: '17:30' },
  { id: 'evening', label: 'Tối 18:00–22:00', start: '18:00', end: '22:00' },
];

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toLocalIso(dateStr: string, timeStr: string): string {
  return new Date(`${dateStr}T${timeStr}:00`).toISOString();
}

function formatShiftDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString('vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
}

function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function ShiftSchedulePanel({
  onSchedulesChanged,
}: {
  onSchedulesChanged?: () => void;
}) {
  const [schedules, setSchedules] = useState<CaregiverSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [workDate, setWorkDate] = useState(getTodayDateString);
  const [startClock, setStartClock] = useState('07:30');
  const [endClock, setEndClock] = useState('11:30');

  const loadSchedules = useCallback(async () => {
    try {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const res = await schedulesApi.listMine({ from: startOfToday.toISOString() });
      setSchedules(res.items);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải lịch rảnh');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    schedulesApi
      .listMine({ from: startOfToday.toISOString() })
      .then((res) => {
        if (!active) return;
        setSchedules(res.items);
        setError('');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Không thể tải lịch rảnh');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const startTime = toLocalIso(workDate, startClock);
    const endTime = toLocalIso(workDate, endClock);
    if (new Date(endTime) <= new Date(startTime)) {
      setError('Giờ kết thúc phải sau giờ bắt đầu');
      return;
    }

    setSubmitting(true);
    try {
      await schedulesApi.create({ workDate, startTime, endTime });
      setNotice('Đã thêm ca rảnh');
      await loadSchedules();
      onSchedulesChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể thêm ca rảnh');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setError('');
    setNotice('');
    try {
      await schedulesApi.remove(id);
      setNotice('Đã xóa ca rảnh');
      await loadSchedules();
      onSchedulesChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể xóa ca rảnh');
    } finally {
      setDeletingId(null);
    }
  };

  const availableCount = schedules.filter((s) => s.status === 'AVAILABLE').length;

  return (
    <aside className="space-y-4 rounded-[16px] border border-hairline bg-page p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-medium text-ink">Lịch rảnh của bạn</h2>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Chỉ ca trống mới được ghép đơn tự động
          </p>
        </div>
        <span className="shrink-0 font-mono text-[12px] tabular-nums text-ink-muted">
          {availableCount} trống
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 border-t border-hairline pt-4">
        <div className="space-y-1">
          <label htmlFor="shift-date" className="block text-[12px] font-medium text-ink-secondary">
            Ngày làm việc
          </label>
          <input
            id="shift-date"
            type="date"
            required
            value={workDate}
            onChange={(e) => setWorkDate(e.target.value)}
            className="h-10 w-full rounded-[8px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] tabular-nums text-ink focus:border-accent focus:bg-page"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SHIFT_PRESETS.map((preset) => {
            const active = startClock === preset.start && endClock === preset.end;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setStartClock(preset.start);
                  setEndClock(preset.end);
                }}
                className={`rounded-[8px] border px-2.5 py-1 text-[12px] font-medium transition-colors duration-150 ${
                  active
                    ? 'border-accent-border bg-accent-soft text-accent-ink'
                    : 'border-hairline bg-page text-ink-secondary hover:bg-surface hover:text-ink'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label
              htmlFor="shift-start"
              className="block text-[12px] font-medium text-ink-secondary"
            >
              Bắt đầu
            </label>
            <input
              id="shift-start"
              type="time"
              required
              value={startClock}
              onChange={(e) => setStartClock(e.target.value)}
              className="h-10 w-full rounded-[8px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] tabular-nums text-ink focus:border-accent focus:bg-page"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="shift-end" className="block text-[12px] font-medium text-ink-secondary">
              Kết thúc
            </label>
            <input
              id="shift-end"
              type="time"
              required
              value={endClock}
              onChange={(e) => setEndClock(e.target.value)}
              className="h-10 w-full rounded-[8px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] tabular-nums text-ink focus:border-accent focus:bg-page"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-[8px] border border-status-err/25 bg-status-err/5 px-3 py-2 text-[13px] text-status-err">
            {error}
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="rounded-[8px] border border-accent-border bg-accent-soft px-3 py-2 text-[13px] text-accent-ink"
          >
            {notice}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] bg-accent px-4 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
        >
          <CalendarPlus size={16} strokeWidth={1.5} />
          <span>{submitting ? 'Đang lưu' : 'Thêm ca rảnh'}</span>
        </button>
      </form>

      <div className="space-y-2 border-t border-hairline pt-4">
        <p className="text-[12px] font-medium text-ink-secondary">Ca sắp tới</p>

        {loading ? (
          <p className="py-2 text-[13px] text-ink-muted">Đang tải lịch</p>
        ) : schedules.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-hairline-strong bg-surface px-3 py-4 text-center text-[13px] text-ink-muted">
            Chưa có ca rảnh nào được khai báo
          </div>
        ) : (
          <ul className="space-y-2">
            {schedules.map((slot) => (
              <li
                key={slot.id}
                className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline bg-surface px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-ink">
                    {formatShiftDate(slot.workDate)}
                  </p>
                  <p className="font-mono text-[12px] tabular-nums text-ink-secondary">
                    {formatClock(slot.startTime)}–{formatClock(slot.endTime)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <StatusDot
                    status={slot.status}
                    label={SCHEDULE_STATUS_LABELS[slot.status] ?? slot.status}
                  />
                  {slot.status === 'AVAILABLE' && (
                    <button
                      type="button"
                      disabled={deletingId === slot.id}
                      onClick={() => void handleDelete(slot.id)}
                      aria-label="Xóa ca rảnh"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-ink-muted transition-colors duration-150 hover:bg-page hover:text-status-err disabled:opacity-50"
                    >
                      <Trash2 size={15} strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
