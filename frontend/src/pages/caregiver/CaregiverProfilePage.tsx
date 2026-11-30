import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { profileApi, type CaregiverProfileInput } from '../../api/profile.api';
import { StatusDot } from '../../components/StatusDot';
import type { CaregiverCertificate, CaregiverProfile, Specialty } from '../../types';

export function CaregiverProfilePage() {
  const [profile, setProfile] = useState<CaregiverProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [major, setMajor] = useState<Specialty>('NURSE');
  const [department, setDepartment] = useState('');
  const [experienceYears, setExperienceYears] = useState(2);
  const [skillsDescription, setSkillsDescription] = useState('');
  const [baseAddress, setBaseAddress] = useState('');
  const [baseLat, setBaseLat] = useState(10.776889);
  const [baseLon, setBaseLon] = useState(106.700806);
  const [certificates, setCertificates] = useState<CaregiverCertificate[]>([
    { certCode: 'CERT_ELDERLY', certNumber: '', expiryDate: '2028-12-31' },
  ]);

  useEffect(() => {
    let active = true;
    profileApi
      .getMyCaregiverProfile()
      .then((res) => {
        if (!active) return;
        setProfile(res);
        setMajor(res.major);
        setDepartment(res.department);
        setExperienceYears(res.experienceYears);
        setSkillsDescription(res.skillsDescription);
        setBaseAddress(res.baseAddress);
        setBaseLat(res.baseLat);
        setBaseLon(res.baseLon);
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);

    const payload: CaregiverProfileInput = {
      major,
      department: department.trim(),
      experienceYears: Number(experienceYears) || 0,
      skillsDescription: skillsDescription.trim(),
      certificates: certificates.filter((c) => c.certCode.trim() !== ''),
      baseAddress: baseAddress.trim(),
      baseLat: Number(baseLat),
      baseLon: Number(baseLon),
    };

    try {
      const saved = profile
        ? await profileApi.updateMyCaregiverProfile(payload)
        : await profileApi.createMyCaregiverProfile(payload);
      setProfile(saved);
      setMessage(
        profile
          ? 'Đã cập nhật hồ sơ chuyên môn'
          : 'Đã gửi hồ sơ nhân viên. Trạng thái hiện tại là chờ quản trị viên duyệt',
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

  return (
    <div className="animate-page-enter mx-auto max-w-[820px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Hồ sơ hành nghề
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Mô tả kỹ năng và chứng chỉ rõ ràng giúp hệ thống ghép đúng ca chăm sóc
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
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-ink">Chuyên ngành</label>
            <select
              value={major}
              onChange={(e) => setMajor(e.target.value as Specialty)}
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[15px] text-ink focus:border-accent focus:bg-page"
            >
              <option value="NURSE">Điều dưỡng</option>
              <option value="DOCTOR">Bác sĩ</option>
              <option value="THERAPIST">Vật lý trị liệu</option>
              <option value="CAREGIVER">Chăm sóc viên</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-ink">Khoa công tác</label>
            <input
              type="text"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Nội thần kinh - Phục hồi chức năng"
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[14px] text-ink focus:border-accent focus:bg-page"
            />
          </div>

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

        <div className="space-y-1.5">
          <label className="block text-[13px] font-medium text-ink">
            Mô tả kỹ năng và nhóm bệnh đã chăm sóc
          </label>
          <textarea
            rows={4}
            required
            value={skillsDescription}
            onChange={(e) => setSkillsDescription(e.target.value)}
            placeholder="Chăm sóc bệnh nhân tai biến, phục hồi vận động sau đột quỵ, thay băng vết mổ, theo dõi sinh hiệu người cao tuổi"
            className="w-full rounded-[10px] border border-hairline-strong bg-surface p-3.5 text-[14px] leading-[1.6] text-ink focus:border-accent focus:bg-page"
          />
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-[13px] font-medium text-ink">Chứng chỉ hành nghề</label>
            <button
              type="button"
              onClick={() =>
                setCertificates((prev) => [
                  ...prev,
                  { certCode: '', certNumber: '', expiryDate: '2028-12-31' },
                ])
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-hairline bg-surface px-3 text-[13px] font-medium text-ink-secondary hover:text-ink"
            >
              <Plus size={14} strokeWidth={1.5} />
              <span>Thêm chứng chỉ</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {certificates.map((cert, idx) => (
              <div
                key={idx}
                className="grid gap-2.5 rounded-[12px] border border-hairline bg-surface p-3 sm:grid-cols-12"
              >
                <input
                  type="text"
                  value={cert.certCode}
                  onChange={(e) => updateCert(idx, { certCode: e.target.value.toUpperCase() })}
                  placeholder="CERT_ELDERLY"
                  className="h-10 rounded-[8px] border border-hairline-strong bg-page px-3 font-mono text-[13px] text-ink sm:col-span-4"
                />
                <input
                  type="text"
                  value={cert.certNumber || ''}
                  onChange={(e) => updateCert(idx, { certNumber: e.target.value })}
                  placeholder="Số chứng chỉ"
                  className="h-10 rounded-[8px] border border-hairline-strong bg-page px-3 font-mono text-[13px] text-ink sm:col-span-4"
                />
                <input
                  type="date"
                  value={cert.expiryDate || ''}
                  onChange={(e) => updateCert(idx, { expiryDate: e.target.value })}
                  className="h-10 rounded-[8px] border border-hairline-strong bg-page px-3 font-mono text-[13px] text-ink sm:col-span-3"
                />
                <button
                  type="button"
                  onClick={() => setCertificates((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Xóa chứng chỉ"
                  className="inline-flex h-10 items-center justify-center rounded-[8px] text-ink-muted hover:bg-status-err/10 hover:text-status-err sm:col-span-1"
                >
                  <Trash2 size={15} strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-12">
          <div className="space-y-1.5 sm:col-span-6">
            <label className="block text-[13px] font-medium text-ink">Khu vực hoạt động</label>
            <input
              type="text"
              required
              value={baseAddress}
              onChange={(e) => setBaseAddress(e.target.value)}
              placeholder="Quận 1, TP.HCM"
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[14px] text-ink focus:border-accent focus:bg-page"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <label className="block text-[13px] font-medium text-ink">Vĩ độ (Lat)</label>
            <input
              type="number"
              step="any"
              required
              value={baseLat}
              onChange={(e) => setBaseLat(Number(e.target.value))}
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] tabular-nums text-ink focus:border-accent focus:bg-page"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <label className="block text-[13px] font-medium text-ink">Kinh độ (Lon)</label>
            <input
              type="number"
              step="any"
              required
              value={baseLon}
              onChange={(e) => setBaseLon(Number(e.target.value))}
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] tabular-nums text-ink focus:border-accent focus:bg-page"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-11 items-center rounded-[10px] bg-accent px-6 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
        >
          {saving ? 'Đang lưu' : profile ? 'Cập nhật hồ sơ' : 'Gửi hồ sơ chờ duyệt'}
        </button>
      </form>
    </div>
  );
}
