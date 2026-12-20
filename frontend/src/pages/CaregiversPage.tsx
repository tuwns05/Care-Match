import { MapPin, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { profileApi } from '../api/profile.api';
import {
  formatUserCertLabel,
  SPECIALTY_LABELS,
  type CaregiverProfile,
  type Specialty,
} from '../types';

const SPECIALTY_FILTERS: Array<{ value: '' | Specialty; label: string }> = [
  { value: '', label: 'Tất cả' },
  { value: 'NURSE', label: 'Điều dưỡng' },
  { value: 'DOCTOR', label: 'Bác sĩ' },
  { value: 'THERAPIST', label: 'Vật lý trị liệu' },
  { value: 'CAREGIVER', label: 'Chăm sóc viên' },
];

export function CaregiversPage() {
  const [specialty, setSpecialty] = useState<'' | Specialty>('');
  const [items, setItems] = useState<CaregiverProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    profileApi
      .listCaregivers({ specialty: specialty || undefined, page: 1, limit: 30 })
      .then((res) => {
        if (active) {
          setItems(res.items);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Không thể tải danh sách');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [specialty]);

  return (
    <div className="animate-page-enter space-y-6">
      <div className="space-y-1">
        <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink md:text-[32px]">
          Đội ngũ điều dưỡng và chăm sóc viên
        </h1>
        <p className="text-[14px] text-ink-secondary">
          Đội ngũ đã xác minh danh tính và kiểm duyệt chuyên môn trước khi nhận ca
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {SPECIALTY_FILTERS.map((f) => {
          const active = specialty === f.value;
          return (
            <button
              key={f.value || 'all'}
              type="button"
              onClick={() => setSpecialty(f.value)}
              className={`h-9 rounded-[8px] border px-3.5 text-[14px] font-medium transition-colors duration-150 ease-standard ${
                active
                  ? 'border-accent-border bg-accent-soft text-accent-ink'
                  : 'border-hairline bg-page text-ink-secondary hover:bg-surface hover:text-ink'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-8 text-[14px] text-ink-muted">Đang tải danh sách nhân viên</p>
      ) : items.length === 0 ? (
        <div className="rounded-[16px] border border-hairline bg-surface p-8 text-center text-[14px] text-ink-secondary">
          Chưa có nhân viên nào đã duyệt thuộc chuyên ngành này
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((cg) => {
            const specialtyTags = Array.isArray(cg.certificates)
              ? Array.from(
                  new Set(
                    cg.certificates
                      .map((cert) => formatUserCertLabel(cert.certCode))
                      .filter((label): label is string => Boolean(label)),
                  ),
                )
              : [];

            return (
              <article
                key={cg.id}
                className="flex flex-col justify-between rounded-[16px] border border-hairline bg-page p-5 space-y-4"
              >
                <div className="space-y-3">
                  <div>
                    <h2 className="text-[17px] font-medium text-ink">
                      {SPECIALTY_LABELS[cg.major]} · {cg.department}
                    </h2>
                    <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink-muted">
                      <MapPin size={14} strokeWidth={1.5} className="shrink-0" />
                      <span>{cg.baseAddress}</span>
                    </p>
                  </div>

                  <p className="text-[14px] leading-[1.6] text-ink-secondary">
                    {cg.skillsDescription}
                  </p>

                  {specialtyTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {specialtyTags.map((label) => (
                        <span
                          key={label}
                          className="rounded-[6px] border border-hairline bg-surface px-2.5 py-0.5 text-[12px] text-ink-secondary"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-hairline pt-3 text-[13px] text-ink-secondary">
                  <span className="font-mono tabular-nums">
                    {cg.experienceYears} năm kinh nghiệm
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-ink">
                    <Star size={14} strokeWidth={1.5} className="text-accent" />
                    {cg.ratingCount > 0
                      ? `${cg.ratingAvg.toFixed(1)} (${cg.ratingCount})`
                      : 'Chưa có đánh giá'}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
