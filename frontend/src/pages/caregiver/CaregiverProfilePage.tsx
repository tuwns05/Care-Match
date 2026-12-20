import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { catalogApi } from '../../api/catalog.api';
import { ApiError } from '../../api/client';
import { profileApi, type CaregiverProfileInput } from '../../api/profile.api';
import { StatusDot } from '../../components/StatusDot';
import type { CaregiverShellContext } from '../../layouts/CaregiverShell';
import {
  formatUserCertLabel,
  isGeneralCareService,
  isMedicalSpecialty,
  MEDICAL_CREDENTIAL_OPTIONS,
  type CaregiverCertificate,
  type CaregiverProfile,
  type CareService,
  type MedicalCredentialOption,
  type Specialty,
} from '../../types';

const DEFAULT_OPERATING_AREA = {
  baseAddress: 'Gia Lai',
  baseLat: 13.983333,
  baseLon: 108.0,
} as const;

function suggestCertCodeByMajor(major: Specialty): string {
  switch (major) {
    case 'DOCTOR':
      return 'CERT_DOCTOR';
    case 'THERAPIST':
      return 'CERT_REHAB';
    case 'NURSE':
    default:
      return 'CERT_NURSING';
  }
}

async function compressCertImageToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc tệp ảnh chứng chỉ'));
      el.src = objectUrl;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh');
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/jpeg', 0.88);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function defaultDepartmentByMajor(major: Specialty): string {
  switch (major) {
    case 'CAREGIVER':
      return 'Chăm sóc thông thường';
    case 'DOCTOR':
      return 'Bác sĩ chăm sóc tại nhà';
    case 'THERAPIST':
      return 'Vật lý trị liệu & Phục hồi chức năng';
    case 'NURSE':
    default:
      return 'Điều dưỡng chuyên môn';
  }
}

interface CertScanState {
  scanning: boolean;
  confidence?: 'high' | 'medium' | 'low';
  warnings?: string[];
  error?: string;
}

export function CaregiverProfilePage() {
  const shellContext = useOutletContext<CaregiverShellContext | undefined>();
  const [profile, setProfile] = useState<CaregiverProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [major, setMajor] = useState<Specialty>('DOCTOR');
  const [experienceYears, setExperienceYears] = useState(2);
  const [skillsDescription, setSkillsDescription] = useState('');
  const [certificates, setCertificates] = useState<CaregiverCertificate[]>([
    {
      certCode: 'CERT_DOCTOR',
      certNumber: '',
      issuingAuthority: '',
      expiryDate: '2028-12-31',
      certImage: '',
    },
  ]);
  const [catalogServices, setCatalogServices] = useState<CareService[]>([]);
  const [scanStates, setScanStates] = useState<Record<number, CertScanState>>({});

  useEffect(() => {
    let active = true;
    catalogApi
      .listServices(1, 100)
      .then((res) => {
        if (!active || !Array.isArray(res.items)) return;
        setCatalogServices(res.items.filter((svc) => svc.isActive));
      })
      .catch(() => {
        // Keep MEDICAL_CREDENTIAL_OPTIONS if catalog-service is offline
      });
    return () => {
      active = false;
    };
  }, []);

  const allCertCodeOptions = useMemo(() => {
    const map = new Map<string, MedicalCredentialOption>(
      MEDICAL_CREDENTIAL_OPTIONS.map((o) => [o.code, o]),
    );
    for (const svc of catalogServices) {
      const code = svc.requiredCertCode?.trim().toUpperCase();
      if (code && !isGeneralCareService(code) && !map.has(code)) {
        map.set(code, { code, label: svc.name });
      }
    }
    for (const cert of certificates) {
      const code = cert.certCode?.trim().toUpperCase();
      if (code && !map.has(code)) {
        map.set(code, { code, label: formatUserCertLabel(code) ?? code });
      }
    }
    return Array.from(map.values());
  }, [catalogServices, certificates]);

  useEffect(() => {
    let active = true;
    profileApi
      .getMyCaregiverProfile()
      .then((res) => {
        if (!active) return;
        setProfile(res);
        setMajor(res.major);
        setExperienceYears(res.experienceYears);
        setSkillsDescription(res.skillsDescription ?? '');
        if (Array.isArray(res.certificates) && res.certificates.length > 0) {
          setCertificates(res.certificates);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (!(err instanceof ApiError && err.statusCode === 404)) {
          setError(err instanceof Error ? err.message : 'Không thể tải hồ sơ nhân viên');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updateCert = (index: number, patch: Partial<CaregiverCertificate>) => {
    setCertificates((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  };

  const runOcrOnImage = async (index: number, imageDataUrl: string) => {
    setScanStates((prev) => ({ ...prev, [index]: { scanning: true } }));
    try {
      const ocr = await profileApi.ocrCertificate(imageDataUrl);
      updateCert(index, {
        certImage: imageDataUrl,
        ...(ocr.certNumber ? { certNumber: ocr.certNumber } : {}),
        ...(ocr.issuingAuthority ? { issuingAuthority: ocr.issuingAuthority } : {}),
      });
      setScanStates((prev) => ({
        ...prev,
        [index]: {
          scanning: false,
          confidence: ocr.confidence,
          warnings: ocr.warnings,
        },
      }));
    } catch (err) {
      setScanStates((prev) => ({
        ...prev,
        [index]: {
          scanning: false,
          error: err instanceof Error ? err.message : 'Không thể quét ảnh chứng chỉ',
        },
      }));
    }
  };

  const handleCertImageUpload = async (index: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanStates((prev) => ({ ...prev, [index]: { scanning: true } }));
    try {
      const dataUrl = await compressCertImageToDataUrl(file);
      updateCert(index, { certImage: dataUrl });
      await runOcrOnImage(index, dataUrl);
    } catch (err) {
      setScanStates((prev) => ({
        ...prev,
        [index]: {
          scanning: false,
          error: err instanceof Error ? err.message : 'Không thể đọc tệp ảnh',
        },
      }));
    }
  };

  const isMedical = isMedicalSpecialty(major);

  const roleServices = useMemo(
    () =>
      catalogServices.filter((svc) =>
        isMedical
          ? !isGeneralCareService(svc.requiredCertCode)
          : isGeneralCareService(svc.requiredCertCode),
      ),
    [catalogServices, isMedical],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);

    if (!skillsDescription.trim()) {
      setError('Vui lòng mô tả kinh nghiệm chăm sóc của bạn');
      return;
    }

    const normalizedCerts = isMedical
      ? certificates
          .filter((c) => c.certCode.trim() !== '' || Boolean(c.certNumber?.trim()))
          .map((c) => ({
            certCode: c.certCode.trim() || suggestCertCodeByMajor(major),
            certNumber: c.certNumber?.trim() || undefined,
            issuingAuthority: c.issuingAuthority?.trim() || undefined,
            expiryDate: c.expiryDate || undefined,
            certImage: c.certImage || undefined,
          }))
      : [];

    if (isMedical && !normalizedCerts.some((c) => Boolean(c.certNumber))) {
      setError('Nhân viên y tế bắt buộc khai báo ít nhất 1 chứng chỉ hành nghề (Số CCHN)');
      return;
    }

    setSaving(true);
    const payload: CaregiverProfileInput = {
      major,
      department: defaultDepartmentByMajor(major),
      experienceYears: Number(experienceYears) || 0,
      skillsDescription: skillsDescription.trim(),
      certificates: normalizedCerts,
      baseAddress: DEFAULT_OPERATING_AREA.baseAddress,
      baseLat: DEFAULT_OPERATING_AREA.baseLat,
      baseLon: DEFAULT_OPERATING_AREA.baseLon,
    };

    try {
      const saved = profile
        ? await profileApi.updateMyCaregiverProfile(payload)
        : await profileApi.createMyCaregiverProfile(payload);
      setProfile(saved);
      shellContext?.refreshReadiness();
      setMessage(
        isMedical
          ? profile
            ? 'Đã cập nhật hồ sơ chuyên môn. Hệ thống đang tự động đối chiếu lại chứng chỉ hành nghề'
            : 'Đã gửi hồ sơ nhân viên y tế. Hệ thống đang tự động đối chiếu chứng chỉ hành nghề trước khi duyệt'
          : saved.status === 'APPROVED'
            ? 'Hồ sơ đã được kích hoạt. Bạn có thể khai ca rảnh và nhận ca ngay'
            : profile
              ? 'Đã cập nhật hồ sơ chăm sóc viên'
              : 'Đã lưu hồ sơ chăm sóc viên. Hoàn tất xác minh eKYC để mở lịch rảnh và nhận ca',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu hồ sơ');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="py-8 text-[14px] text-ink-muted">Đang tải hồ sơ hành nghề</p>;
  }

  const anyScanning = Object.values(scanStates).some((s) => s.scanning);

  return (
    <div className="animate-page-enter mx-auto max-w-[820px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Hồ sơ hành nghề
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            {isMedical
              ? 'Nhóm Y tế chuyên môn: tải ảnh chứng chỉ hành nghề để hệ thống quét mã CCHN và tra cứu tự động trên cổng Bộ Y tế / Sở Y tế.'
              : 'Nhóm Chăm sóc thông thường (người cao tuổi, mẹ & bé, hỗ trợ sinh hoạt): không yêu cầu nộp CCHN, chỉ cần xác minh eKYC và mô tả kinh nghiệm.'}
          </p>
        </div>
        {profile && <StatusDot status={profile.status} />}
      </div>

      {profile?.approvalReason && (
        <div className="rounded-[12px] border border-hairline bg-surface px-4 py-3 text-[14px] text-ink-secondary">
          <span className="font-medium text-ink">Ghi chú duyệt hồ sơ:</span>{' '}
          {profile.approvalReason}
        </div>
      )}

      {shellContext && shellContext.ekycStatus !== 'VERIFIED' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-hairline-strong bg-surface px-4 py-3">
          <p className="text-[14px] text-ink-secondary">
            Bạn cần hoàn tất xác minh danh tính (eKYC) trước khi mở chức năng khai ca rảnh và nhận
            ca
          </p>
          <Link
            to="/caregiver/ekyc"
            className="inline-flex h-9 shrink-0 items-center rounded-[8px] bg-accent px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-accent-hover"
          >
            Đi tới eKYC
          </Link>
        </div>
      )}

      {profile?.status === 'APPROVED' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-accent-border bg-accent-soft px-4 py-3">
          <p className="text-[14px] text-accent-ink">
            Hồ sơ đã được duyệt. Khai báo ca rảnh để hệ thống tự động gửi lời mời nhận ca phù hợp
          </p>
          <Link
            to="/caregiver/bookings"
            className="inline-flex h-9 shrink-0 items-center rounded-[8px] bg-accent px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-accent-hover"
          >
            Mở lịch rảnh & nhận ca
          </Link>
        </div>
      )}

      {message && (
        <div className="rounded-[12px] border border-accent-border bg-accent-soft px-4 py-3 text-[14px] text-accent-ink">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-[16px] border border-hairline bg-page p-5 sm:p-8 space-y-6"
      >
        <div className="space-y-1.5">
          <label className="block text-[13px] font-medium text-ink">Nhóm nhân sự</label>
          <div className="grid grid-cols-1 gap-2 rounded-[10px] border border-hairline bg-surface p-1 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setMajor('CAREGIVER');
              }}
              className={`h-10 rounded-[8px] px-3 text-[14px] font-medium transition-colors duration-150 ${
                !isMedical
                  ? 'border border-accent-border bg-accent-soft text-accent-ink'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Nhân viên chăm sóc (Không cần CCHN)
            </button>
            <button
              type="button"
              onClick={() => {
                const nextMajor: Specialty = isMedical ? major : 'NURSE';
                setMajor(nextMajor);
                setCertificates((prev) =>
                  prev.length === 0
                    ? [
                        {
                          certCode: suggestCertCodeByMajor(nextMajor),
                          certNumber: '',
                          issuingAuthority: '',
                          expiryDate: '2028-12-31',
                          certImage: '',
                        },
                      ]
                    : prev,
                );
              }}
              className={`h-10 rounded-[8px] px-3 text-[14px] font-medium transition-colors duration-150 ${
                isMedical
                  ? 'border border-accent-border bg-accent-soft text-accent-ink'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Nhân viên Y tế (Bắt buộc CCHN)
            </button>
          </div>
        </div>

        <div className={`grid gap-4 ${isMedical ? 'sm:grid-cols-2' : 'sm:grid-cols-1'}`}>
          {isMedical && (
            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Chuyên ngành</label>
              <select
                value={major}
                onChange={(e) => {
                  const nextMajor = e.target.value as Specialty;
                  setMajor(nextMajor);
                  setCertificates((prev) => {
                    if (prev.length === 0) {
                      return [
                        {
                          certCode: suggestCertCodeByMajor(nextMajor),
                          certNumber: '',
                          issuingAuthority: '',
                          expiryDate: '2028-12-31',
                          certImage: '',
                        },
                      ];
                    }
                    if (!profile) {
                      return prev.map((c, idx) =>
                        idx === 0 && !c.certImage
                          ? { ...c, certCode: suggestCertCodeByMajor(nextMajor) }
                          : c,
                      );
                    }
                    return prev;
                  });
                }}
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[15px] text-ink focus:border-accent focus:bg-page"
              >
                <option value="DOCTOR">Bác sĩ</option>
                <option value="NURSE">Điều dưỡng</option>
                <option value="THERAPIST">Vật lý trị liệu</option>
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-ink">Số năm kinh nghiệm</label>
            <input
              type="number"
              min={0}
              max={50}
              required
              value={experienceYears}
              onChange={(e) => setExperienceYears(Number(e.target.value))}
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 font-mono text-[15px] tabular-nums text-ink focus:border-accent focus:bg-page"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[13px] font-medium text-ink">Danh mục chăm sóc hiện có</p>
              <p className="mt-0.5 text-[12px] text-ink-muted">
                Tham khảo các dịch vụ đang mở cho nhóm{' '}
                {isMedical ? 'Nhân viên Y tế' : 'Chăm sóc viên'} để mô tả đúng kinh nghiệm của bạn
                bên dưới
              </p>
            </div>
            <span className="shrink-0 font-mono text-[12px] tabular-nums text-ink-muted">
              {roleServices.length} mục
            </span>
          </div>

          {roleServices.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-hairline-strong bg-surface px-4 py-5 text-center text-[13px] text-ink-muted">
              Chưa có danh mục nào mở cho nhóm nhân sự này
            </div>
          ) : (
            <ul className="divide-y divide-hairline overflow-hidden rounded-[12px] border border-hairline bg-surface/50">
              {roleServices.map((svc) => {
                const certLabel = formatUserCertLabel(svc.requiredCertCode);
                return (
                  <li key={svc.id} className="px-4 py-3 space-y-0.5">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-[14px] leading-[1.35] font-medium text-ink">
                        {svc.name}
                      </span>
                      {certLabel && (
                        <span className="text-[11px] font-medium text-accent-ink">
                          {certLabel}
                        </span>
                      )}
                    </div>
                    {svc.description && (
                      <p className="text-[12px] leading-[1.45] text-ink-secondary">
                        {svc.description}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="skills-description" className="block text-[13px] font-medium text-ink">
            Mô tả kinh nghiệm &amp; kỹ năng
          </label>
          <p className="text-[12px] text-ink-muted">
            Ghi rõ các nhóm chăm sóc, ca bệnh hoặc kỹ năng bạn có kinh nghiệm thực tế để hệ thống
            ghép đơn chính xác hơn
          </p>
          <textarea
            id="skills-description"
            rows={4}
            required
            value={skillsDescription}
            onChange={(e) => setSkillsDescription(e.target.value)}
            placeholder={
              isMedical
                ? 'Ví dụ: 3 năm điều dưỡng ngoại khoa, thành thạo thay băng vô khuẩn hậu phẫu, tiêm truyền theo y lệnh và theo dõi sinh hiệu tại nhà'
                : 'Ví dụ: 2 năm chăm sóc người cao tuổi tại nhà, hỗ trợ ăn uống, vệ sinh cá nhân và nhắc uống thuốc đúng giờ'
            }
            className="w-full rounded-[10px] border border-hairline-strong bg-surface p-3.5 text-[14px] leading-[1.6] text-ink focus:border-accent focus:bg-page"
          />
        </div>

        {!isMedical ? (
          <div className="rounded-[12px] border border-accent-border bg-accent-soft px-4 py-3 text-[13px] leading-[1.6] text-accent-ink">
            Nhóm <span className="font-medium">Chăm sóc viên</span> đảm nhận các dịch vụ chăm sóc
            thông thường (chăm sóc người cao tuổi, chăm sóc mẹ &amp; bé, hỗ trợ sinh hoạt) nên{' '}
            <span className="font-medium">không bắt buộc nộp chứng chỉ hành nghề (CCHN)</span>. Chỉ
            cần hoàn tất xác minh danh tính (eKYC) và mô tả rõ kinh nghiệm chăm sóc.
          </div>
        ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-[13px] font-medium text-ink">
              Ảnh chứng chỉ hành nghề (CCHN)
            </label>
            <button
              type="button"
              onClick={() =>
                setCertificates((prev) => [
                  ...prev,
                  {
                    certCode: suggestCertCodeByMajor(major),
                    certNumber: '',
                    issuingAuthority: '',
                    expiryDate: '2028-12-31',
                    certImage: '',
                  },
                ])
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-hairline bg-surface px-3 text-[13px] font-medium text-ink-secondary hover:text-ink"
            >
              <Plus size={14} strokeWidth={1.5} />
              <span>Thêm chứng chỉ</span>
            </button>
          </div>

          <p className="text-[12px] text-ink-muted">
            Tải ảnh chụp rõ mặt trước chứng chỉ hành nghề. Hệ thống sẽ tự động đọc{' '}
            <span className="font-medium text-ink">Số CCHN</span> và{' '}
            <span className="font-medium text-ink">Nơi cấp</span> rồi đối chiếu trên cổng thông tin
            y tế
          </p>

          <div className="space-y-3">
            {certificates.map((cert, idx) => {
              const scan = scanStates[idx];
              return (
                <div
                  key={idx}
                  className="rounded-[14px] border border-hairline bg-surface p-4 space-y-3"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    {/* Upload / Preview box */}
                    <div className="w-full sm:w-44 shrink-0 space-y-2">
                      {cert.certImage ? (
                        <div className="relative overflow-hidden rounded-[10px] border border-hairline bg-page">
                          <img
                            src={cert.certImage}
                            alt={`Ảnh CCHN ${idx + 1}`}
                            className="h-44 w-full object-cover"
                          />
                          {scan?.scanning && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-ink/60 text-white text-[12px] font-medium">
                              <Loader2 size={18} className="animate-spin" />
                              <span>Đang quét ảnh...</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <label className="flex h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed border-hairline-strong bg-page px-3 text-center transition-colors hover:border-accent">
                          <ImagePlus size={22} className="text-ink-muted" />
                          <span className="text-[12px] font-medium text-ink">
                            Tải ảnh chứng chỉ CCHN
                          </span>
                          <span className="text-[11px] text-ink-muted">JPG, PNG, WebP</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => void handleCertImageUpload(idx, e)}
                            className="hidden"
                          />
                        </label>
                      )}

                      {cert.certImage && (
                        <div className="flex items-center gap-1.5">
                          <label className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-hairline bg-page px-2 text-[12px] font-medium text-ink-secondary hover:text-ink">
                            <ImagePlus size={13} />
                            <span>Đổi ảnh</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => void handleCertImageUpload(idx, e)}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={scan?.scanning}
                            onClick={() => void runOcrOnImage(idx, cert.certImage!)}
                            className="inline-flex h-8 items-center justify-center gap-1 rounded-[8px] border border-hairline bg-page px-2 text-[12px] font-medium text-accent-ink hover:bg-accent-soft disabled:opacity-60"
                            title="Quét lại số CCHN từ ảnh"
                          >
                            <RefreshCw
                              size={13}
                              className={scan?.scanning ? 'animate-spin' : ''}
                            />
                            <span>Quét lại</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Extracted Fields */}
                    <div className="flex-1 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                          <ScanLine size={14} className="text-accent-ink" />
                          <span>Thông tin trích xuất từ ảnh</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCertificates((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Xóa chứng chỉ"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-status-err/10 hover:text-status-err"
                        >
                          <Trash2 size={15} strokeWidth={1.5} />
                        </button>
                      </div>

                      {scan?.scanning && (
                        <p className="text-[12px] text-accent-ink">
                          Đang dùng OCR đọc số chứng chỉ hành nghề từ ảnh...
                        </p>
                      )}

                      {!scan?.scanning && scan?.confidence === 'high' && cert.certNumber && (
                        <div className="inline-flex items-center gap-1.5 rounded-[8px] border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[12px] font-medium text-emerald-700">
                          <CheckCircle2 size={13} />
                          <span>Đã quét tự động số CCHN: {cert.certNumber}</span>
                        </div>
                      )}

                      {scan?.warnings && scan.warnings.length > 0 && (
                        <div className="rounded-[8px] border border-amber-500/30 bg-amber-500/5 px-3 py-1.5 text-[12px] text-amber-700">
                          {scan.warnings.join(' ')}
                        </div>
                      )}

                      {scan?.error && (
                        <div className="rounded-[8px] border border-status-err/30 bg-status-err/5 px-3 py-1.5 text-[12px] text-status-err">
                          {scan.error}
                        </div>
                      )}

                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-ink-muted">
                            Số CCHN (tự quét từ ảnh)
                          </label>
                          <input
                            type="text"
                            value={cert.certNumber || ''}
                            onChange={(e) => updateCert(idx, { certNumber: e.target.value })}
                            placeholder="Tải ảnh để tự quét (VD: 004115/HNO-CCHN)"
                            className="h-10 w-full rounded-[8px] border border-hairline-strong bg-page px-3 font-mono text-[13px] text-ink"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-ink-muted">
                            Nơi cấp (tự nhận diện)
                          </label>
                          <input
                            type="text"
                            value={cert.issuingAuthority || ''}
                            onChange={(e) => updateCert(idx, { issuingAuthority: e.target.value })}
                            placeholder="Sở Y tế TP. Hà Nội / TP.HCM / Bộ Y tế"
                            className="h-10 w-full rounded-[8px] border border-hairline-strong bg-page px-3 text-[13px] text-ink"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-ink-muted">
                            Văn bằng chuyên môn
                          </label>
                          <select
                            value={cert.certCode}
                            onChange={(e) => updateCert(idx, { certCode: e.target.value })}
                            className="h-10 w-full rounded-[8px] border border-hairline-strong bg-page px-3 text-[13px] text-ink"
                          >
                            {allCertCodeOptions.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-ink-muted">
                            Hạn sử dụng (nếu có)
                          </label>
                          <input
                            type="date"
                            value={cert.expiryDate || ''}
                            onChange={(e) => updateCert(idx, { expiryDate: e.target.value })}
                            className="h-10 w-full rounded-[8px] border border-hairline-strong bg-page px-3 font-mono text-[13px] text-ink"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        )}

        <div className="flex flex-col gap-4 border-t border-hairline pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 rounded-[12px] border border-hairline bg-surface px-4 py-3">
            <MapPin size={16} strokeWidth={1.5} className="shrink-0 text-ink-muted" />
            <div className="min-w-0">
              <p className="text-[12px] text-ink-muted">Khu vực hoạt động</p>
              <p className="text-[14px] font-medium text-ink">
                {DEFAULT_OPERATING_AREA.baseAddress}
                <span className="font-normal text-ink-secondary"> · Mặc định toàn hệ thống</span>
              </p>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || anyScanning}
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-[10px] bg-accent px-6 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
          >
            {saving
              ? 'Đang lưu'
              : anyScanning
                ? 'Đang quét ảnh'
                : profile
                  ? 'Cập nhật hồ sơ'
                  : 'Gửi hồ sơ chờ duyệt'}
          </button>
        </div>
      </form>
    </div>
  );
}
