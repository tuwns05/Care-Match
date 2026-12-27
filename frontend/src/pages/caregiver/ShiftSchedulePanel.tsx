import { CalendarPlus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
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

const MIN_DURATION_MINUTES = 60;
const MAX_DURATION_MINUTES = 12 * 60;
const MAX_ADVANCE_DAYS = 60;

const SHIFT_PRESETS: ShiftPreset[] = [
  { id: 'morning', label: 'Sáng 07:30–11:30', start: '07:30', end: '11:30' },
  { id: 'afternoon', label: 'Chiều 13:30–17:30', start: '13:30', end: '17:30' },
  { id: 'evening', label: 'Tối 18:00–22:00', start: '18:00', end: '22:00' },
];

function formatDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getRelativeDateString(daysOffset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  return formatDateInput(date);
}

function isTimeInPast(dateStr: string, timeStr: string): boolean {
  return new Date(`${dateStr}T${timeStr}:00`).getTime() <= Date.now();
}

function getInitialShiftSelection() {
  const today = getRelativeDateString(0);
  const nextPreset = SHIFT_PRESETS.find((preset) => !isTimeInPast(today, preset.start));
  if (nextPreset) {
    return { workDate: today, startClock: nextPreset.start, endClock: nextPreset.end };
  }
  return {
    workDate: getRelativeDateString(1),
    startClock: SHIFT_PRESETS[0].start,
    endClock: SHIFT_PRESETS[0].end,
  };
}

function validateShiftInput(workDate: string, startClock: string, endClock: string): string | null {
  const start = new Date(`${workDate}T${startClock}:00`);
  const end = new Date(`${workDate}T${endClock}:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return 'Khung giờ không hợp lệ';
  }
  const now = new Date();
  if (start <= now) {
    return 'Không thể khai ca rảnh trong quá khứ';
  }
  const maxFuture = new Date(now.getTime() + MAX_ADVANCE_DAYS * 24 * 60 * 60 * 1000);
  if (start > maxFuture) {
    return `Chỉ được khai ca rảnh trong vòng ${MAX_ADVANCE_DAYS} ngày tới`;
  }
  if (end <= start) {
    return 'Giờ kết thúc phải sau giờ bắt đầu';
  }
  const durationMin = Math.round((end.getTime() - start.getTime()) / 60_000);
  if (durationMin < MIN_DURATION_MINUTES) {
    return 'Thời lượng mỗi ca rảnh tối thiểu 1 giờ';
  }
  if (durationMin > MAX_DURATION_MINUTES) {
    return 'Thời lượng mỗi ca rảnh tối đa 12 giờ';
  }
  return null;
}

function formatDurationLabel(
  startClock: string,
  endClock: string,
  workDate: string,
): string | null {
  const start = new Date(`${workDate}T${startClock}:00`);
  const end = new Date(`${workDate}T${endClock}:00`);
  const diffMin = Math.round((end.getTime() - start.getTime()) / 60_000);
  if (Number.isNaN(diffMin) || diffMin <= 0) return null;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (mins === 0) return `${hours} giờ`;
  return `${hours} giờ ${mins} phút`;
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

export function ShiftSchedulePanel({ onSchedulesChanged }: { onSchedulesChanged?: () => void }) {
  const initial = useMemo(() => getInitialShiftSelection(), []);
  const todayStr = useMemo(() => getRelativeDateString(0), []);
  const maxDateStr = useMemo(() => getRelativeDateString(MAX_ADVANCE_DAYS), []);

  const [schedules, setSchedules] = useState<CaregiverSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [weeks, setWeeks] = useState(1);
  const [workDate, setWorkDate] = useState(initial.workDate);
  const [startClock, setStartClock] = useState(initial.startClock);
  const [endClock, setEndClock] = useState(initial.endClock);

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

  const handleDateChange = (nextDate: string) => {
    setWorkDate(nextDate);
    setError('');
    if (isTimeInPast(nextDate, startClock)) {
      const nextPreset = SHIFT_PRESETS.find((preset) => !isTimeInPast(nextDate, preset.start));
      if (nextPreset) {
        setStartClock(nextPreset.start);
        setEndClock(nextPreset.end);
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const validationError = validateShiftInput(workDate, startClock, endClock);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      await schedulesApi.create({
        weeks,
        workDate,
        startTime: toLocalIso(workDate, startClock),
        endTime: toLocalIso(workDate, endClock),
      });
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
  const durationLabel = formatDurationLabel(startClock, endClock, workDate);
  const liveValidationError = validateShiftInput(workDate, startClock, endClock);

  return (
    <aside className="space-y-4 rounded-[16px] border border-hairline bg-page p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-medium text-ink">Lịch rảnh của bạn</h2>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Bạn có thể chọn đơn đặt trước mà không cần khai lịch rảnh.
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
            min={todayStr}
            max={maxDateStr}
            value={workDate}
            onChange={(e) => handleDateChange(e.target.value)}
            className="h-10 w-full rounded-[8px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] tabular-nums text-ink focus:border-accent focus:bg-page"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SHIFT_PRESETS.map((preset) => {
            const past = isTimeInPast(workDate, preset.start);
            const active = !past && startClock === preset.start && endClock === preset.end;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={past}
                onClick={() => {
                  setStartClock(preset.start);
                  setEndClock(preset.end);
                  setError('');
                }}
                className={`rounded-[8px] border px-2.5 py-1 text-[12px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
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
              onChange={(e) => {
                setStartClock(e.target.value);
                setError('');
              }}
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
              onChange={(e) => {
                setEndClock(e.target.value);
                setError('');
              }}
              className="h-10 w-full rounded-[8px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] tabular-nums text-ink focus:border-accent focus:bg-page"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[12px] text-ink-muted">
          <span>Tối thiểu 1 giờ · tối đa 12 giờ</span>
          {durationLabel && !liveValidationError && (
            <span className="font-mono tabular-nums text-ink-secondary">{durationLabel}</span>
          )}
        </div>

        {(error || liveValidationError) && (
          <div className="rounded-[8px] border border-status-err/25 bg-status-err/5 px-3 py-2 text-[13px] text-status-err">
            {error || liveValidationError}
          </div>
        )}
        {notice && !error && !liveValidationError && (
          <div
            role="status"
            className="rounded-[8px] border border-accent-border bg-accent-soft px-3 py-2 text-[13px] text-accent-ink"
          >
            {notice}
          </div>
        )}

        <label className="block text-sm">
          Lặp lại cùng thứ
          <select
            className="ml-2 rounded-lg border border-hairline bg-page px-2 py-2"
            value={weeks}
            onChange={(e) => setWeeks(Number(e.target.value))}
          >
            {Array.from({ length: 8 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i === 0 ? 'Một lần' : i + 1 + ' tuần'}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={submitting || Boolean(liveValidationError)}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] bg-accent px-4 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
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
