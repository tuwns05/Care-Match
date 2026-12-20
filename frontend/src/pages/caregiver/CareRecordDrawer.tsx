import { ClipboardPlus } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CARE_RECORD_TYPE_LABELS,
  careRecordsApi,
  type CareRecord,
  type CareRecordNoteType,
  type VitalSigns,
} from '../../api/care-records.api';
import { ApiError } from '../../api/client';

const NOTE_TYPES = Object.keys(CARE_RECORD_TYPE_LABELS) as CareRecordNoteType[];

function formatRecordedAt(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function VitalSignsLine({ vitalSigns }: { vitalSigns: VitalSigns | null }) {
  if (!vitalSigns) return null;
  const parts: string[] = [];
  if (vitalSigns.bloodPressure) parts.push(`HA ${vitalSigns.bloodPressure}`);
  if (vitalSigns.heartRate !== undefined) parts.push(`Mạch ${vitalSigns.heartRate}`);
  if (vitalSigns.temperature !== undefined) parts.push(`Nhiệt ${vitalSigns.temperature}°C`);
  if (vitalSigns.spo2 !== undefined) parts.push(`SpO2 ${vitalSigns.spo2}%`);
  if (parts.length === 0) return null;

  return (
    <p className="mt-1.5 font-mono text-[12px] tabular-nums text-ink-secondary">
      {parts.join(' · ')}
    </p>
  );
}

export function CareRecordDrawer({ bookingId }: { bookingId: string }) {
  const [records, setRecords] = useState<CareRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [noteType, setNoteType] = useState<CareRecordNoteType>('OBSERVATION');
  const [bloodPressure, setBloodPressure] = useState('');
  const [heartRate, setHeartRate] = useState('');
  const [temperature, setTemperature] = useState('');
  const [spo2, setSpo2] = useState('');
  const [content, setContent] = useState('');

  const loadRecords = useCallback(async () => {
    try {
      const res = await careRecordsApi.listByBooking(bookingId);
      setRecords(res.items);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải hồ sơ chăm sóc');
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    let active = true;
    careRecordsApi
      .listByBooking(bookingId)
      .then((res) => {
        if (!active) return;
        setRecords(res.items);
        setError('');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Không thể tải hồ sơ chăm sóc');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bookingId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!content.trim()) {
      setError('Vui lòng nhập nội dung ghi chú chăm sóc');
      return;
    }

    const vitalSigns: VitalSigns = {};
    if (bloodPressure.trim()) vitalSigns.bloodPressure = bloodPressure.trim();
    if (heartRate.trim()) vitalSigns.heartRate = Number(heartRate);
    if (temperature.trim()) vitalSigns.temperature = Number(temperature);
    if (spo2.trim()) vitalSigns.spo2 = Number(spo2);

    setSaving(true);
    setError('');
    try {
      await careRecordsApi.create({
        bookingId,
        noteType,
        vitalSigns: Object.keys(vitalSigns).length > 0 ? vitalSigns : undefined,
        content: content.trim(),
      });
      setContent('');
      setBloodPressure('');
      setHeartRate('');
      setTemperature('');
      setSpo2('');
      await loadRecords();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể lưu hồ sơ chăm sóc');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="animate-panel-swap mt-4 space-y-4 border-t border-hairline pt-4">
      <div className="space-y-2">
        <p className="text-[13px] font-medium text-ink">Nhật ký chăm sóc đã ghi</p>

        {loading ? (
          <p className="text-[13px] text-ink-muted">Đang tải ghi chú</p>
        ) : records.length === 0 ? (
          <p className="text-[13px] text-ink-muted">Chưa có ghi chú nào cho ca này</p>
        ) : (
          <ul className="space-y-2">
            {records.map((record) => (
              <li
                key={record.id}
                className="rounded-[10px] border border-hairline bg-surface px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="font-medium text-ink">
                    {CARE_RECORD_TYPE_LABELS[record.noteType] ?? record.noteType}
                  </span>
                  <span className="font-mono tabular-nums text-ink-muted">
                    {formatRecordedAt(record.recordedAt)}
                  </span>
                </div>
                <VitalSignsLine vitalSigns={record.vitalSigns} />
                <p className="mt-1.5 text-[13px] leading-5 text-ink-secondary">{record.content}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 rounded-[10px] bg-surface p-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="block text-[12px] font-medium text-ink-secondary">Loại ghi chú</label>
            <select
              value={noteType}
              onChange={(e) => setNoteType(e.target.value as CareRecordNoteType)}
              className="h-9 w-full rounded-[8px] border border-hairline-strong bg-page px-2.5 text-[13px] text-ink focus:border-accent"
            >
              {NOTE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {CARE_RECORD_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[12px] font-medium text-ink-secondary">
              Huyết áp (tuỳ chọn)
            </label>
            <input
              type="text"
              value={bloodPressure}
              onChange={(e) => setBloodPressure(e.target.value)}
              placeholder="120/80"
              className="h-9 w-full rounded-[8px] border border-hairline-strong bg-page px-2.5 font-mono text-[13px] tabular-nums text-ink placeholder:text-ink-muted focus:border-accent"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1">
            <label className="block text-[12px] text-ink-secondary">Nhịp tim</label>
            <input
              type="number"
              min={30}
              max={240}
              value={heartRate}
              onChange={(e) => setHeartRate(e.target.value)}
              placeholder="75"
              className="h-9 w-full rounded-[8px] border border-hairline-strong bg-page px-2.5 font-mono text-[13px] tabular-nums text-ink placeholder:text-ink-muted focus:border-accent"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[12px] text-ink-secondary">Nhiệt độ (°C)</label>
            <input
              type="number"
              step="0.1"
              min={33}
              max={43}
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
              placeholder="36.6"
              className="h-9 w-full rounded-[8px] border border-hairline-strong bg-page px-2.5 font-mono text-[13px] tabular-nums text-ink placeholder:text-ink-muted focus:border-accent"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[12px] text-ink-secondary">SpO2 (%)</label>
            <input
              type="number"
              min={50}
              max={100}
              value={spo2}
              onChange={(e) => setSpo2(e.target.value)}
              placeholder="98"
              className="h-9 w-full rounded-[8px] border border-hairline-strong bg-page px-2.5 font-mono text-[13px] tabular-nums text-ink placeholder:text-ink-muted focus:border-accent"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="block text-[12px] font-medium text-ink-secondary">Nội dung ca</label>
          <textarea
            rows={2}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Ghi nhận tình trạng bệnh nhân, thuốc đã dùng hoặc dặn dò sau ca"
            className="w-full rounded-[8px] border border-hairline-strong bg-page px-3 py-2 text-[13px] leading-5 text-ink placeholder:text-ink-muted focus:border-accent"
          />
        </div>

        {error && (
          <div className="rounded-[8px] border border-status-err/25 bg-status-err/5 px-3 py-2 text-[13px] text-status-err">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-accent px-3.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
        >
          <ClipboardPlus size={15} strokeWidth={1.5} />
          <span>{saving ? 'Đang lưu' : 'Lưu ghi chú'}</span>
        </button>
      </form>
    </div>
  );
}
