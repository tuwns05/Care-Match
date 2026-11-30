import { Check, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { profileApi } from '../../api/profile.api';
import { CodeTag } from '../../components/CodeTag';
import { StatusDot } from '../../components/StatusDot';
import {
  SPECIALTY_LABELS,
  type CaregiverProfile,
  type CaregiverStatus,
} from '../../types';

const STATUS_FILTERS: Array<{ value: '' | CaregiverStatus; label: string }> = [
  { value: '', label: 'Tất cả' },
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'APPROVED', label: 'Đã duyệt' },
  { value: 'REJECTED', label: 'Từ chối' },
];

export function AdminCaregiversPage() {
  const [statusFilter, setStatusFilter] = useState<'' | CaregiverStatus>('');
  const [items, setItems] = useState<CaregiverProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await profileApi.listCaregivers({
        status: statusFilter || undefined,
        page: 1,
        limit: 50,
      });
      setItems(res.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách hồ sơ');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDecision = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    try {
      const updated = await profileApi.approveCaregiver(id, {
        status,
        reason: reasons[id]?.trim() || undefined,
      });
      setItems((prev) => prev.map((c) => (c.id === id ? updated : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái duyệt');
    }
  };

  return (
    <div className="animate-page-enter space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Duyệt hồ sơ nhân viên
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Kiểm tra chứng chỉ và mô tả chuyên môn trước khi mở nhận ca
          </p>
        </div>
        <span className="font-mono text-[13px] tabular-nums text-ink-muted">
          {items.length} hồ sơ
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.value || 'all'}
            type="button"
            onClick={() => setStatusFilter(f.value)}
            className={`h-9 rounded-[8px] border px-3.5 text-[13px] font-medium transition-colors duration-150 ${
              statusFilter === f.value
                ? 'border-accent-border bg-accent-soft text-accent-ink'
                : 'border-hairline bg-page text-ink-secondary hover:text-ink'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-6 text-[14px] text-ink-muted">Đang tải hồ sơ</p>
      ) : items.length === 0 ? (
        <div className="rounded-[16px] border border-hairline bg-page p-8 text-center text-[14px] text-ink-secondary">
          Không có hồ sơ nào trong bộ lọc này
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((cg) => (
            <div
              key={cg.id}
              className="rounded-[16px] border border-hairline bg-page p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-medium text-ink">
                    {SPECIALTY_LABELS[cg.major]} · {cg.department}
                  </h2>
                  <p className="mt-0.5 text-[13px] text-ink-muted">
                    {cg.baseAddress} ·{' '}
                    <span className="font-mono tabular-nums">{cg.experienceYears} năm</span>
                  </p>
                </div>
                <StatusDot status={cg.status} />
              </div>

              <p className="text-[14px] leading-[1.6] text-ink-secondary">{cg.skillsDescription}</p>

              {Array.isArray(cg.certificates) && cg.certificates.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {cg.certificates.map((cert, idx) => (
                    <span key={idx} className="inline-flex items-center gap-1.5 text-[12px] text-ink-muted">
                      <CodeTag>{cert.certCode}</CodeTag>
                      {cert.expiryDate && (
                        <span className="font-mono tabular-nums">HSD {cert.expiryDate}</span>
                      )}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-3 border-t border-hairline pt-4 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={reasons[cg.id] ?? cg.approvalReason ?? ''}
                  onChange={(e) => setReasons((prev) => ({ ...prev, [cg.id]: e.target.value }))}
                  placeholder="Ghi chú duyệt hoặc lý do từ chối"
                  className="h-10 flex-1 rounded-[8px] border border-hairline-strong bg-surface px-3 text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-page"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDecision(cg.id, 'APPROVED')}
                    className="inline-flex h-10 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-[8px] bg-accent px-3.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover"
                  >
                    <Check size={15} strokeWidth={1.5} />
                    <span>Duyệt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision(cg.id, 'REJECTED')}
                    className="inline-flex h-10 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-[8px] border border-hairline-strong bg-page px-3.5 text-[13px] font-medium text-status-err transition-colors duration-150 hover:bg-status-err/5"
                  >
                    <X size={15} strokeWidth={1.5} />
                    <span>Từ chối</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
