import { Check, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ekycApi } from '../../api/ekyc.api';
import { StatusDot } from '../../components/StatusDot';
import type { AdminEkycVerification, EkycStatus } from '../../types';

const STATUS_FILTERS: Array<{ value: '' | EkycStatus; label: string }> = [
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'VERIFIED', label: 'Đã duyệt' },
  { value: 'REJECTED', label: 'Từ chối' },
  { value: '', label: 'Tất cả' },
];

export function AdminEkycPage() {
  const [statusFilter, setStatusFilter] = useState<'' | EkycStatus>('PENDING');
  const [items, setItems] = useState<AdminEkycVerification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    ekycApi
      .listAdmin(statusFilter || undefined)
      .then((res) => {
        if (!active) return;
        setItems(res);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách eKYC');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter]);

  const handleDecision = async (id: string, status: 'VERIFIED' | 'REJECTED') => {
    try {
      const updated = await ekycApi.decideAdmin(id, {
        status,
        reason: reasons[id]?.trim() || undefined,
      });
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...updated } : item)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật quyết định eKYC');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await ekycApi.deleteAdmin(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa hồ sơ eKYC');
    }
  };

  return (
    <div className="animate-page-enter space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Duyệt hồ sơ eKYC
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Quản lý và duyệt hồ sơ xác minh danh tính nhân viên chăm sóc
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
            onClick={() => {
              setLoading(true);
              setStatusFilter(f.value);
            }}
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
        <p className="py-6 text-[14px] text-ink-muted">Đang tải hồ sơ eKYC...</p>
      ) : items.length === 0 ? (
        <div className="rounded-[16px] border border-hairline bg-page p-8 text-center text-[14px] text-ink-secondary">
          Không có hồ sơ eKYC nào trong bộ lọc này
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div
              key={item.id ?? item.userId}
              className="rounded-[16px] border border-hairline bg-page p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-medium text-ink">
                    {item.fullName} · <span className="font-mono">{item.idNumber}</span>
                  </h2>
                  <p className="mt-0.5 text-[13px] text-ink-secondary">
                    Ngày sinh: {item.dateOfBirth?.slice(0, 10)} · Ngày cấp:{' '}
                    {item.issueDate?.slice(0, 10) || '—'} · Nơi cấp: {item.issuePlace || '—'}
                  </p>
                  <p className="mt-0.5 text-[13px] text-ink-muted">
                    Địa chỉ: {item.address || '—'}
                  </p>
                </div>
                <StatusDot status={item.status} />
              </div>

              {item.reviewReason && (
                <div className="rounded-[10px] border border-amber-200 bg-amber-50 px-3.5 py-2 text-[13px] text-amber-900">
                  <span className="font-medium">Cần kiểm tra:</span> {item.reviewReason}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <div className="text-[12px] text-ink-muted">CCCD mặt trước</div>
                  <img
                    src={item.frontImage}
                    alt="CCCD mặt trước"
                    className="h-36 w-full rounded-[10px] border border-hairline object-cover bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <div className="text-[12px] text-ink-muted">CCCD mặt sau</div>
                  <img
                    src={item.backImage}
                    alt="CCCD mặt sau"
                    className="h-36 w-full rounded-[10px] border border-hairline object-cover bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <div className="text-[12px] text-ink-muted">
                    Chân dung ({item.livenessChallenges.length}/5 động tác)
                  </div>
                  <img
                    src={item.selfieImage}
                    alt="Selfie"
                    className="h-36 w-full rounded-[10px] border border-hairline object-cover bg-surface"
                  />
                </div>
              </div>

              {item.id && (
                <div className="flex flex-col gap-3 border-t border-hairline pt-4 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={reasons[item.id] ?? item.failureReason ?? ''}
                    onChange={(e) =>
                      setReasons((prev) => ({ ...prev, [item.id as string]: e.target.value }))
                    }
                    placeholder="Ghi chú duyệt hoặc lý do từ chối"
                    className="h-10 flex-1 rounded-[8px] border border-hairline-strong bg-surface px-3 text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-page"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDecision(item.id as string, 'VERIFIED')}
                      className="inline-flex h-10 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-[8px] bg-accent px-3.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover"
                    >
                      <Check size={15} strokeWidth={1.5} />
                      <span>Duyệt eKYC</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(item.id as string, 'REJECTED')}
                      className="inline-flex h-10 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-[8px] border border-hairline-strong bg-page px-3.5 text-[13px] font-medium text-status-err transition-colors duration-150 hover:bg-status-err/5"
                    >
                      <X size={15} strokeWidth={1.5} />
                      <span>Từ chối</span>
                    </button>
                    {item.status === 'REJECTED' && (
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id as string)}
                        className="inline-flex h-10 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-[8px] border border-status-err/30 bg-status-err/5 px-3.5 text-[13px] font-medium text-status-err transition-colors duration-150 hover:bg-status-err/10"
                      >
                        <Trash2 size={15} strokeWidth={1.5} />
                        <span>Xóa</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
