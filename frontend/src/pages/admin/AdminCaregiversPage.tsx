import { SessionReviews } from '../caregiver/OnlinePanel';
import { GPSReviews } from '../ShiftPanel';
import { bookingsApi } from '../../api/bookings.api';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  FileSearch,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { profileApi } from '../../api/profile.api';
import { CodeTag } from '../../components/CodeTag';
import { StatusDot } from '../../components/StatusDot';
import {
  isMedicalSpecialty,
  SPECIALTY_LABELS,
  type CaregiverProfile,
  type CaregiverStatus,
  type CertificateVerification,
  type CertPortalLiveDetail,
  type CertVerificationStatus,
} from '../../types';

const STATUS_FILTERS: Array<{ value: '' | CaregiverStatus; label: string }> = [
  { value: '', label: 'Tất cả' },
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'APPROVED', label: 'Đã duyệt' },
  { value: 'REJECTED', label: 'Từ chối' },
];

const GROUP_FILTERS: Array<{ value: '' | 'GENERAL' | 'MEDICAL'; label: string }> = [
  { value: '', label: 'Tất cả nhóm' },
  { value: 'GENERAL', label: 'Chăm sóc thông thường' },
  { value: 'MEDICAL', label: 'Y tế chuyên môn (CCHN)' },
];

const POLL_INTERVAL_MS = 2500;
const POLL_TIMEOUT_MS = 30000;

function normalizeCertCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s*([/-])\s*/g, '$1')
    .replace(/\s+/g, ' ');
}

function CertVerificationBadge({ status }: { status?: CertVerificationStatus }) {
  if (!status) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
        Chưa kiểm tra
      </span>
    );
  }

  switch (status) {
    case 'CHECKING':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent-ink">
          <Loader2 size={12} className="animate-spin" />
          Đang kiểm tra...
        </span>
      );
    case 'MATCH':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
          <ShieldCheck size={12} />
          Khớp cổng y tế
        </span>
      );
    case 'NAME_MISMATCH':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-status-err/30 bg-status-err/10 px-2.5 py-0.5 text-[11px] font-medium text-status-err">
          <ShieldAlert size={12} />
          Lệch họ tên
        </span>
      );
    case 'NOT_FOUND':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-status-err/30 bg-status-err/10 px-2.5 py-0.5 text-[11px] font-medium text-status-err">
          <ShieldAlert size={12} />
          Không tìm thấy mã
        </span>
      );
    case 'UNABLE_TO_CHECK':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-700">
          <AlertTriangle size={12} />
          Cần kiểm tra tay
        </span>
      );
  }
}

function ReviewIncidents() {
  const [rows, set] = useState<Awaited<ReturnType<typeof bookingsApi.incidents>>>([]);
  const [message, notify] = useState('');
  async function refresh() {
    try {
      set(await bookingsApi.incidents());
    } catch {
      notify('Không tải được vi phạm');
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <details className="rounded-xl border border-hairline p-4 text-sm">
      <summary className="cursor-pointer font-medium">
        Xem xét vi phạm nhận ca · {rows.length}
      </summary>
      {rows.map((r) => (
        <div
          key={r.booking_id + r.caregiver_id}
          className="mt-3 flex flex-wrap justify-between gap-3 border-t border-hairline pt-3"
        >
          <span>
            Ca {r.booking_id.slice(0, 8)} · Nhân viên {r.caregiver_id.slice(0, 8)} ·{' '}
            {new Date(r.at).toLocaleString('vi-VN')} · {r.reason} · −{r.points} điểm ·{' '}
            {r.violations} lần trong 30 ngày
          </span>
          <button
            className="font-medium text-accent-ink"
            onClick={async () => {
              if (!window.confirm('Xác nhận miễn phạt và tính lại uy tín?')) return;
              try {
                await bookingsApi.waive(r.booking_id, r.caregiver_id);
                await refresh();
              } catch {
                notify('Không thể miễn phạt');
              }
            }}
          >
            Miễn phạt
          </button>
        </div>
      ))}
      {message}
    </details>
  );
}

export function AdminCaregiversPage() {
  const [statusFilter, setStatusFilter] = useState<'' | CaregiverStatus>('');
  const [groupFilter, setGroupFilter] = useState<'' | 'GENERAL' | 'MEDICAL'>('');
  const [items, setItems] = useState<CaregiverProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [recheckingIds, setRecheckingIds] = useState<Record<string, boolean>>({});
  const [pollTimeouts, setPollTimeouts] = useState<Record<string, string>>({});
  const [rowWarnings, setRowWarnings] = useState<Record<string, string>>({});
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [portalDetailLoading, setPortalDetailLoading] = useState(false);
  const [portalDetail, setPortalDetail] = useState<CertPortalLiveDetail | null>(null);

  const openPortalSearchWithCopy = async (url: string, certNumber: string) => {
    try {
      await navigator.clipboard.writeText(certNumber);
      setCopiedNotice(
        `Đã copy mã "${certNumber}" — dán (Ctrl+V) vào ô tìm kiếm trên cổng tra cứu.`,
      );
      window.setTimeout(() => setCopiedNotice(null), 5000);
    } catch {
      // Ignore clipboard denial
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const openLivePortalDetail = async (caregiverId: string, verificationId: string) => {
    setPortalDetailLoading(true);
    setPortalDetail(null);
    try {
      const detail = await profileApi.getCertificatePortalDetail(caregiverId, verificationId);
      setPortalDetail(detail);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tải hồ sơ chi tiết trực tiếp từ cổng',
      );
    } finally {
      setPortalDetailLoading(false);
    }
  };

  const pollTimersRef = useRef<Record<string, number>>({});

  const stopPolling = useCallback((caregiverId: string) => {
    const timer = pollTimersRef.current[caregiverId];
    if (timer) {
      window.clearTimeout(timer);
      delete pollTimersRef.current[caregiverId];
    }
    setRecheckingIds((prev) => {
      if (!prev[caregiverId]) return prev;
      const next = { ...prev };
      delete next[caregiverId];
      return next;
    });
  }, []);

  useEffect(() => {
    const timers = pollTimersRef.current;
    return () => {
      Object.values(timers).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  const startPolling = useCallback(
    (caregiverId: string) => {
      stopPolling(caregiverId);
      setRecheckingIds((prev) => ({ ...prev, [caregiverId]: true }));
      setPollTimeouts((prev) => {
        if (!prev[caregiverId]) return prev;
        const next = { ...prev };
        delete next[caregiverId];
        return next;
      });

      const startedAt = Date.now();

      const tick = async () => {
        try {
          const res = await profileApi.getCaregiverCertificateVerifications(caregiverId);
          setItems((prev) =>
            prev.map((cg) =>
              cg.id === caregiverId ? { ...cg, certificateVerifications: res.items } : cg,
            ),
          );

          const stillChecking = res.items.some((v) => v.status === 'CHECKING');
          if (!stillChecking) {
            stopPolling(caregiverId);
            return;
          }

          if (Date.now() - startedAt >= POLL_TIMEOUT_MS) {
            stopPolling(caregiverId);
            setPollTimeouts((prev) => ({
              ...prev,
              [caregiverId]: 'Chưa có kết quả sau 30 giây, vui lòng bấm kiểm tra lại sau.',
            }));
            return;
          }

          pollTimersRef.current[caregiverId] = window.setTimeout(() => {
            void tick();
          }, POLL_INTERVAL_MS);
        } catch {
          stopPolling(caregiverId);
          setPollTimeouts((prev) => ({
            ...prev,
            [caregiverId]: 'Không thể cập nhật trạng thái kiểm tra, vui lòng thử lại.',
          }));
        }
      };

      pollTimersRef.current[caregiverId] = window.setTimeout(() => {
        void tick();
      }, POLL_INTERVAL_MS);
    },
    [stopPolling],
  );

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

      for (const cg of res.items) {
        if (cg.certificateVerifications?.some((v) => v.status === 'CHECKING')) {
          startPolling(cg.id);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách hồ sơ');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, startPolling]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRecheck = async (caregiverId: string) => {
    setError(null);
    setRowWarnings((prev) => {
      const next = { ...prev };
      delete next[caregiverId];
      return next;
    });
    setRecheckingIds((prev) => ({ ...prev, [caregiverId]: true }));
    try {
      await profileApi.verifyCaregiverCertificates(caregiverId);
      const latest = await profileApi.getCaregiverCertificateVerifications(caregiverId);
      setItems((prev) =>
        prev.map((cg) =>
          cg.id === caregiverId ? { ...cg, certificateVerifications: latest.items } : cg,
        ),
      );
      if (latest.items.some((v) => v.status === 'CHECKING')) {
        startPolling(caregiverId);
      } else {
        stopPolling(caregiverId);
      }
    } catch (err) {
      stopPolling(caregiverId);
      setError(err instanceof Error ? err.message : 'Không thể kích hoạt bot kiểm tra chứng chỉ');
    }
  };

  const hasUnmatchedCertificate = (cg: CaregiverProfile): boolean => {
    if (!isMedicalSpecialty(cg.major)) {
      return false;
    }
    const verifiable = (cg.certificates || []).filter((c) => c.certNumber?.trim());
    if (verifiable.length === 0) {
      return false;
    }
    const verificationsByNorm = new Map<string, CertificateVerification>(
      (cg.certificateVerifications || []).map((v) => [v.normalizedCertNumber, v]),
    );
    return verifiable.some((cert) => {
      const v = verificationsByNorm.get(normalizeCertCode(cert.certNumber || ''));
      return !v || v.status !== 'MATCH';
    });
  };

  const handleDecision = async (cg: CaregiverProfile, status: 'APPROVED' | 'REJECTED') => {
    const isMedical = isMedicalSpecialty(cg.major);
    const hasCert = (cg.certificates || []).some((c) => Boolean(c.certNumber?.trim()));
    if (status === 'APPROVED' && isMedical && !hasCert) {
      setRowWarnings((prev) => ({
        ...prev,
        [cg.id]: 'Hồ sơ nhân viên y tế chưa có số CCHN — không thể duyệt.',
      }));
      return;
    }

    const reasonText = (reasons[cg.id] ?? cg.approvalReason ?? '').trim();
    if (status === 'APPROVED' && hasUnmatchedCertificate(cg) && !reasonText) {
      setRowWarnings((prev) => ({
        ...prev,
        [cg.id]:
          'Hồ sơ có chứng chỉ hành nghề chưa ở trạng thái MATCH — bắt buộc nhập lý do trước khi duyệt.',
      }));
      return;
    }

    setRowWarnings((prev) => {
      const next = { ...prev };
      delete next[cg.id];
      return next;
    });

    try {
      const updated = await profileApi.approveCaregiver(cg.id, {
        status,
        reason: reasonText || undefined,
      });
      setItems((prev) => prev.map((c) => (c.id === cg.id ? updated : c)));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái duyệt');
    }
  };

  const filteredItems = items.filter((cg) => {
    if (groupFilter === 'GENERAL') return !isMedicalSpecialty(cg.major);
    if (groupFilter === 'MEDICAL') return isMedicalSpecialty(cg.major);
    return true;
  });

  return (
    <div className="animate-page-enter space-y-6">
      <SessionReviews />
      <GPSReviews />
      <ReviewIncidents />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Duyệt hồ sơ nhân viên
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Nhóm y tế chuyên môn bắt buộc tra cứu CCHN trên cổng y tế; nhóm chăm sóc thông thường
            duyệt dựa trên eKYC và hồ sơ
          </p>
        </div>
        <span className="font-mono text-[13px] tabular-nums text-ink-muted">
          {filteredItems.length} hồ sơ
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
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

        <span aria-hidden="true" className="hidden h-5 w-px bg-hairline sm:inline-block" />

        <div className="flex flex-wrap gap-2">
          {GROUP_FILTERS.map((f) => (
            <button
              key={f.value || 'all-groups'}
              type="button"
              onClick={() => setGroupFilter(f.value)}
              className={`h-9 rounded-[8px] border px-3.5 text-[13px] font-medium transition-colors duration-150 ${
                groupFilter === f.value
                  ? 'border-accent-border bg-accent-soft text-accent-ink'
                  : 'border-hairline bg-page text-ink-secondary hover:text-ink'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
          {error}
        </div>
      )}

      {copiedNotice && (
        <div className="rounded-[12px] border border-accent-border bg-accent-soft px-4 py-2.5 text-[13px] text-accent-ink">
          {copiedNotice}
        </div>
      )}

      {loading ? (
        <p className="py-6 text-[14px] text-ink-muted">Đang tải hồ sơ</p>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-[16px] border border-hairline bg-page p-8 text-center text-[14px] text-ink-secondary">
          Không có hồ sơ nào trong bộ lọc này
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((cg) => {
            const isMedical = isMedicalSpecialty(cg.major);
            const verificationsByNorm = new Map<string, CertificateVerification>(
              (cg.certificateVerifications || []).map((v) => [v.normalizedCertNumber, v]),
            );
            const hasVerifiableCert = (cg.certificates || []).some((c) => c.certNumber?.trim());
            const isRechecking = Boolean(recheckingIds[cg.id]);
            const needsReason = hasUnmatchedCertificate(cg);

            return (
              <div
                key={cg.id}
                className="rounded-[16px] border border-hairline bg-page p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[16px] font-medium text-ink">
                        {SPECIALTY_LABELS[cg.major]} · {cg.department}
                      </h2>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          isMedical
                            ? 'border-accent-border bg-accent-soft text-accent-ink'
                            : 'border-hairline bg-surface text-ink-secondary'
                        }`}
                      >
                        {isMedical
                          ? 'Y tế chuyên môn · Bắt buộc CCHN'
                          : 'Chăm sóc thông thường · Không cần CCHN'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[13px] text-ink-muted">
                      {cg.baseAddress} ·{' '}
                      <span className="font-mono tabular-nums">{cg.experienceYears} năm</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {isMedical && hasVerifiableCert && (
                      <button
                        type="button"
                        disabled={isRechecking}
                        onClick={() => void handleRecheck(cg.id)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-hairline bg-surface px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:text-ink disabled:opacity-60"
                      >
                        <RefreshCw size={13} className={isRechecking ? 'animate-spin' : ''} />
                        <span>{isRechecking ? 'Đang tra cứu...' : 'Kiểm tra lại CCHN'}</span>
                      </button>
                    )}
                    <StatusDot status={cg.status} />
                  </div>
                </div>

                <p className="text-[14px] leading-[1.6] text-ink-secondary">
                  {cg.skillsDescription}
                </p>

                {pollTimeouts[cg.id] && (
                  <div className="rounded-[10px] border border-amber-500/30 bg-amber-500/5 px-3.5 py-2 text-[13px] text-amber-700">
                    {pollTimeouts[cg.id]}
                  </div>
                )}

                {Array.isArray(cg.certificates) && cg.certificates.length > 0 && (
                  <div className="space-y-2.5">
                    {cg.certificates.map((cert, idx) => {
                      const norm = cert.certNumber ? normalizeCertCode(cert.certNumber) : '';
                      const verification = norm ? verificationsByNorm.get(norm) : undefined;

                      return (
                        <div
                          key={idx}
                          className="rounded-[12px] border border-hairline bg-surface/60 p-3.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
                              <CodeTag>{cert.certCode}</CodeTag>
                              {cert.certNumber ? (
                                <span className="font-mono font-medium text-ink">
                                  Số CCHN: {cert.certNumber}
                                </span>
                              ) : (
                                <span className="italic text-ink-muted">Chưa nhập số CCHN</span>
                              )}
                              {cert.issuingAuthority && <span>· {cert.issuingAuthority}</span>}
                              {cert.expiryDate && (
                                <span className="font-mono tabular-nums">
                                  · HSD {cert.expiryDate}
                                </span>
                              )}
                            </div>

                            {cert.certNumber && (
                              <div className="flex flex-wrap items-center gap-2">
                                <CertVerificationBadge status={verification?.status} />
                                {verification?.matchedData && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void openLivePortalDetail(cg.id, verification.id)
                                    }
                                    className="inline-flex items-center gap-1 rounded-[6px] border border-accent-border bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-ink hover:opacity-90"
                                  >
                                    <FileSearch size={12} />
                                    <span>Xem hồ sơ trên cổng</span>
                                  </button>
                                )}
                                {verification && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const searchUrl =
                                        verification.sourcePortal === 'HANOI_SUCKHOETHUDO'
                                          ? 'https://suckhoethudo.vn/data-lookup'
                                          : 'https://tracuu.medinet.org.vn/tim-kiem-nang-cao';
                                      void openPortalSearchWithCopy(
                                        searchUrl,
                                        verification.certNumber,
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 text-[12px] font-medium text-ink-secondary hover:text-ink"
                                    title="Copy số CCHN và mở đúng trang tra cứu"
                                  >
                                    <span>Mở trang tra cứu</span>
                                    <ExternalLink size={12} />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {cert.certImage && (
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => setZoomedImage(cert.certImage!)}
                                className="group relative overflow-hidden rounded-[8px] border border-hairline bg-page"
                                title="Bấm để phóng to ảnh chứng chỉ"
                              >
                                <img
                                  src={cert.certImage}
                                  alt={`Ảnh CCHN ${cert.certNumber || idx + 1}`}
                                  className="h-24 w-20 object-cover transition-transform group-hover:scale-105"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => setZoomedImage(cert.certImage!)}
                                className="text-[12px] font-medium text-accent-ink hover:underline"
                              >
                                Xem ảnh chứng chỉ gốc
                              </button>
                            </div>
                          )}

                          {verification && verification.status !== 'CHECKING' && (
                            <div className="rounded-[8px] border border-hairline bg-page px-3 py-2 text-[12px] space-y-1">
                              {verification.expectedName && (
                                <p className="text-ink-secondary">
                                  <span className="font-medium text-ink">Họ tên hồ sơ:</span>{' '}
                                  {verification.expectedName}{' '}
                                  <span className="text-ink-muted">
                                    (
                                    {verification.nameSource === 'EKYC'
                                      ? 'đã xác thực eKYC'
                                      : 'tài khoản'}
                                    )
                                  </span>
                                </p>
                              )}

                              {verification.matchedData && (
                                <>
                                  <p className="text-ink-secondary">
                                    <span className="font-medium text-ink">Họ tên trên cổng:</span>{' '}
                                    {verification.matchedData.fullName}
                                    {verification.matchedData.issueDate &&
                                      ` · Cấp ngày ${verification.matchedData.issueDate}`}
                                  </p>
                                  <p className="text-ink-secondary">
                                    <span className="font-medium text-ink">Chuyên môn:</span>{' '}
                                    {[
                                      verification.matchedData.professionalTitle,
                                      verification.matchedData.practiceScope,
                                    ]
                                      .filter(Boolean)
                                      .join(' — ') || 'Không có thông tin'}
                                  </p>
                                  <p className="text-ink-muted">
                                    {[
                                      verification.matchedData.issuingAuthority,
                                      verification.matchedData.practiceStatus,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                    {verification.checkedAt &&
                                      ` · Kiểm tra lúc ${new Date(
                                        verification.checkedAt,
                                      ).toLocaleString('vi-VN')}`}
                                  </p>
                                </>
                              )}

                              {verification.specialtyWarning && (
                                <p className="font-medium text-amber-700">
                                  Cảnh báo: Chức danh/phạm vi trên cổng có thể chưa khớp chuyên
                                  ngành khai báo ({SPECIALTY_LABELS[cg.major]}).
                                </p>
                              )}

                              {verification.errorMessage && (
                                <p className="text-status-err">{verification.errorMessage}</p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {rowWarnings[cg.id] && (
                  <div className="rounded-[10px] border border-status-err/30 bg-status-err/5 px-3.5 py-2 text-[13px] text-status-err">
                    {rowWarnings[cg.id]}
                  </div>
                )}

                {cg.status !== 'APPROVED' ? (
                  <div className="flex flex-col gap-3 border-t border-hairline pt-4 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={reasons[cg.id] ?? cg.approvalReason ?? ''}
                      onChange={(e) => setReasons((prev) => ({ ...prev, [cg.id]: e.target.value }))}
                      placeholder={
                        needsReason
                          ? 'Bắt buộc nhập lý do nếu duyệt (CCHN chưa khớp)'
                          : 'Ghi chú duyệt hoặc lý do từ chối'
                      }
                      className="h-10 flex-1 rounded-[8px] border border-hairline-strong bg-surface px-3 text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-page"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDecision(cg, 'APPROVED')}
                        className="inline-flex h-10 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-[8px] bg-accent px-3.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover"
                      >
                        <Check size={15} strokeWidth={1.5} />
                        <span>Duyệt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDecision(cg, 'REJECTED')}
                        className="inline-flex h-10 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-[8px] border border-hairline-strong bg-page px-3.5 text-[13px] font-medium text-status-err transition-colors duration-150 hover:bg-status-err/5"
                      >
                        <X size={15} strokeWidth={1.5} />
                        <span>Từ chối</span>
                      </button>
                    </div>
                  </div>
                ) : cg.approvalReason ? (
                  <p className="border-t border-hairline pt-3 text-[13px] text-ink-secondary">
                    <span className="font-medium text-ink">Ghi chú duyệt:</span> {cg.approvalReason}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {(portalDetailLoading || portalDetail) && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!portalDetailLoading) setPortalDetail(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-3xl overflow-auto rounded-[16px] border border-hairline bg-page p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-hairline pb-3">
              <div>
                <h3 className="text-[17px] font-medium text-ink">
                  Hồ sơ trực tiếp từ cổng tra cứu
                </h3>
                {portalDetail && (
                  <p className="mt-0.5 font-mono text-[12px] text-ink-muted">
                    {portalDetail.sourcePortal} · {portalDetail.certNumber}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPortalDetail(null)}
                aria-label="Đóng"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            {portalDetailLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-[14px] text-ink-muted">
                <Loader2 size={18} className="animate-spin" />
                <span>Đang tải hồ sơ chi tiết trực tiếp từ cổng y tế...</span>
              </div>
            ) : portalDetail ? (
              <div className="space-y-4">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {portalDetail.fields.map((f, idx) => (
                    <div
                      key={idx}
                      className="rounded-[10px] border border-hairline bg-surface px-3.5 py-2.5"
                    >
                      <p className="text-[11px] font-medium text-ink-muted">{f.label}</p>
                      <p className="mt-0.5 text-[13px] text-ink">{f.value}</p>
                    </div>
                  ))}
                </div>

                {portalDetail.workplaces.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-[13px] font-medium text-ink">
                      Nơi công tác ghi nhận trên cổng ({portalDetail.workplaces.length})
                    </h4>
                    <div className="space-y-2">
                      {portalDetail.workplaces.map((wp, idx) => (
                        <div
                          key={idx}
                          className="rounded-[10px] border border-hairline bg-surface/60 px-3.5 py-2.5 text-[12px] space-y-1"
                        >
                          <p className="font-medium text-ink">{wp.facility}</p>
                          {(wp.position || wp.department) && (
                            <p className="text-ink-secondary">
                              {[wp.position, wp.department].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          {wp.address && <p className="text-ink-muted">{wp.address}</p>}
                          {(wp.startDate || wp.endDate) && (
                            <p className="font-mono text-[11px] text-ink-muted">
                              Từ {wp.startDate || '—'} đến {wp.endDate || 'hiện tại'}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-3">
                  <button
                    type="button"
                    onClick={() =>
                      void openPortalSearchWithCopy(
                        portalDetail.searchPageUrl,
                        portalDetail.certNumber,
                      )
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-accent px-3.5 text-[12px] font-medium text-white hover:bg-accent-hover"
                  >
                    <span>Mở trang tra cứu (tự copy mã)</span>
                    <ExternalLink size={13} />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {zoomedImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomedImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-[90vw] overflow-auto rounded-[12px] bg-page p-2"
          >
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              aria-label="Đóng ảnh"
              className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
            >
              <X size={16} />
            </button>
            <img
              src={zoomedImage}
              alt="Ảnh chứng chỉ hành nghề phóng to"
              className="max-h-[85vh] max-w-[85vw] rounded-[8px] object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
