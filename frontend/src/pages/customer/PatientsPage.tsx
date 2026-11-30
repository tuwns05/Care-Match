import { Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { catalogApi } from '../../api/catalog.api';
import { profileApi, type PatientInput } from '../../api/profile.api';
import { CodeTag } from '../../components/CodeTag';
import { useAuth } from '../../contexts/AuthContext';
import { formatVnd, type Patient, type Promotion } from '../../types';

const EMPTY_FORM: PatientInput = {
  fullName: '',
  relationship: 'Bản thân',
  dateOfBirth: '',
  gender: 'FEMALE',
  underlyingConditions: '',
  allergies: '',
};

export function PatientsPage() {
  const { user } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [targetMode, setTargetMode] = useState<'SELF' | 'FAMILY'>('SELF');
  const [form, setForm] = useState<PatientInput>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [promoCode, setPromoCode] = useState('');
  const [promoResult, setPromoResult] = useState<Promotion | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checkingPromo, setCheckingPromo] = useState(false);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await profileApi.listMyPatients();
      setPatients(res.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách hồ sơ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPatients();
  }, [loadPatients]);

  const openCreate = (mode: 'SELF' | 'FAMILY' = 'SELF') => {
    setEditingId(null);
    setTargetMode(mode);
    setForm({
      ...EMPTY_FORM,
      fullName: mode === 'SELF' ? user?.fullName || '' : '',
      relationship: mode === 'SELF' ? 'Bản thân' : '',
    });
    setShowForm(true);
  };

  const switchTargetMode = (mode: 'SELF' | 'FAMILY') => {
    setTargetMode(mode);
    if (mode === 'SELF') {
      setForm((prev) => ({
        ...prev,
        fullName: prev.fullName || user?.fullName || '',
        relationship: 'Bản thân',
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        fullName: prev.relationship === 'Bản thân' ? '' : prev.fullName,
        relationship: prev.relationship === 'Bản thân' ? '' : prev.relationship,
      }));
    }
  };

  const openEdit = (p: Patient) => {
    const isSelf = (p.relationship || '').trim().toLowerCase() === 'bản thân';
    setEditingId(p.id);
    setTargetMode(isSelf ? 'SELF' : 'FAMILY');
    setForm({
      fullName: p.fullName,
      relationship: p.relationship || '',
      dateOfBirth: p.dateOfBirth ? p.dateOfBirth.slice(0, 10) : '',
      gender: p.gender || 'FEMALE',
      underlyingConditions: p.underlyingConditions || '',
      allergies: p.allergies || '',
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload: PatientInput = {
        fullName: form.fullName.trim(),
        relationship:
          targetMode === 'SELF' ? 'Bản thân' : form.relationship?.trim() || 'Người thân',
        dateOfBirth: form.dateOfBirth || undefined,
        gender: form.gender || undefined,
        underlyingConditions: form.underlyingConditions?.trim() || undefined,
        allergies: form.allergies?.trim() || undefined,
      };
      if (editingId) {
        await profileApi.updatePatient(editingId, payload);
      } else {
        await profileApi.createPatient(payload);
      }
      setShowForm(false);
      await loadPatients();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu hồ sơ chăm sóc');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await profileApi.hidePatient(id);
      setPatients((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể ẩn hồ sơ');
    }
  };

  const handleCheckPromo = async (e: FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim()) return;
    setCheckingPromo(true);
    setPromoError(null);
    setPromoResult(null);
    try {
      const res = await catalogApi.validatePromotion(promoCode);
      setPromoResult(res);
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'Mã khuyến mãi không hợp lệ');
    } finally {
      setCheckingPromo(false);
    }
  };

  const hasSelfProfile = patients.some(
    (p) => (p.relationship || '').trim().toLowerCase() === 'bản thân',
  );

  return (
    <div className="animate-page-enter space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Hồ sơ chăm sóc
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Lưu thông tin bệnh nền và dị ứng cho chính bạn hoặc người thân trước khi đặt lịch
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!hasSelfProfile && (
            <button
              type="button"
              onClick={() => openCreate('SELF')}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] border border-accent-border bg-accent-soft px-4 text-[14px] font-medium text-accent-ink transition-colors duration-150 hover:bg-surface-tint active:scale-[0.98]"
            >
              <Plus size={16} strokeWidth={1.5} />
              <span>Hồ sơ bản thân</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreate(hasSelfProfile ? 'FAMILY' : 'SELF')}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-accent px-4 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98]"
          >
            <Plus size={16} strokeWidth={1.5} />
            <span>Thêm hồ sơ mới</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-[16px] border border-accent-border bg-surface p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[17px] font-medium text-ink">
              {editingId ? 'Cập nhật hồ sơ chăm sóc' : 'Tạo hồ sơ chăm sóc'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              aria-label="Đóng biểu mẫu"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-raised hover:text-ink"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>

          <div className="grid max-w-[360px] grid-cols-2 gap-1.5 rounded-[10px] border border-hairline bg-page p-1">
            <button
              type="button"
              onClick={() => switchTargetMode('SELF')}
              className={`h-9 rounded-[8px] text-[13px] font-medium transition-colors duration-150 ${
                targetMode === 'SELF'
                  ? 'border border-accent-border bg-accent-soft text-accent-ink'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Cho bản thân
            </button>
            <button
              type="button"
              onClick={() => switchTargetMode('FAMILY')}
              className={`h-9 rounded-[8px] text-[13px] font-medium transition-colors duration-150 ${
                targetMode === 'FAMILY'
                  ? 'border border-accent-border bg-accent-soft text-accent-ink'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Cho người thân
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Họ và tên</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder={targetMode === 'SELF' ? 'Họ và tên của bạn' : 'Nguyễn Văn Bình'}
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-page px-3.5 text-[15px] text-ink focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Đối tượng / Quan hệ</label>
              <input
                type="text"
                disabled={targetMode === 'SELF'}
                value={targetMode === 'SELF' ? 'Bản thân' : form.relationship || ''}
                onChange={(e) => setForm({ ...form, relationship: e.target.value })}
                placeholder="Bố, Mẹ, Ông, Bà, Con"
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-page px-3.5 text-[15px] text-ink focus:border-accent disabled:bg-surface-raised disabled:text-ink-secondary"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Ngày sinh</label>
              <input
                type="date"
                value={form.dateOfBirth || ''}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-page px-3.5 font-mono text-[14px] text-ink focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Giới tính</label>
              <select
                value={form.gender || 'FEMALE'}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-page px-3.5 text-[15px] text-ink focus:border-accent"
              >
                <option value="FEMALE">Nữ</option>
                <option value="MALE">Nam</option>
                <option value="OTHER">Khác</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Bệnh nền</label>
              <textarea
                rows={3}
                value={form.underlyingConditions || ''}
                onChange={(e) => setForm({ ...form, underlyingConditions: e.target.value })}
                placeholder="Tăng huyết áp, tiểu đường tuýp 2"
                className="w-full rounded-[10px] border border-hairline-strong bg-page p-3 text-[14px] text-ink focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Tiền sử dị ứng</label>
              <textarea
                rows={3}
                value={form.allergies || ''}
                onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                placeholder="Dị ứng thuốc hoặc thực phẩm (nếu có)"
                className="w-full rounded-[10px] border border-hairline-strong bg-page p-3 text-[14px] text-ink focus:border-accent"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-11 items-center rounded-[10px] bg-accent px-5 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
            >
              {saving ? 'Đang lưu' : editingId ? 'Lưu cập nhật' : 'Tạo hồ sơ'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="inline-flex h-11 items-center rounded-[10px] border border-hairline-strong bg-page px-4 text-[14px] font-medium text-ink-secondary hover:text-ink"
            >
              Hủy
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="py-6 text-[14px] text-ink-muted">Đang tải danh sách hồ sơ</p>
      ) : patients.length === 0 ? (
        <div className="rounded-[16px] border border-hairline bg-surface p-8 text-center text-[14px] text-ink-secondary">
          Chưa có hồ sơ chăm sóc nào. Bạn có thể tạo hồ sơ cho chính mình hoặc cho người thân
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {patients.map((p) => {
            const isSelf = (p.relationship || '').trim().toLowerCase() === 'bản thân';
            return (
              <article
                key={p.id}
                className="flex flex-col justify-between rounded-[16px] border border-hairline bg-page p-5 space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[17px] font-medium text-ink">{p.fullName}</h2>
                        {isSelf && (
                          <span className="rounded-[6px] border border-accent-border bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-ink">
                            Bản thân
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[13px] text-ink-muted">
                        {[
                          !isSelf ? p.relationship : null,
                          p.gender === 'MALE' ? 'Nam' : p.gender === 'FEMALE' ? 'Nữ' : p.gender,
                          p.dateOfBirth ? `Sinh ${p.dateOfBirth.slice(0, 10)}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Hồ sơ chăm sóc'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        aria-label={`Sửa ${p.fullName}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-ink-muted transition-colors duration-150 hover:bg-surface hover:text-ink"
                      >
                        <Pencil size={16} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p.id)}
                        aria-label={`Ẩn ${p.fullName}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-ink-muted transition-colors duration-150 hover:bg-status-err/10 hover:text-status-err"
                      >
                        <Trash2 size={16} strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>

                  <dl className="space-y-2 border-t border-hairline pt-3 text-[14px]">
                    <div>
                      <dt className="text-[12px] text-ink-muted">Bệnh nền</dt>
                      <dd className="mt-0.5 text-ink-secondary">
                        {p.underlyingConditions || 'Chưa ghi nhận'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-ink-muted">Dị ứng</dt>
                      <dd className="mt-0.5 text-ink-secondary">{p.allergies || 'Không'}</dd>
                    </div>
                  </dl>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Compact promotion validator bar */}
      <section className="rounded-[16px] border border-hairline bg-surface p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 text-[15px] font-medium text-ink">
          <Tag size={16} strokeWidth={1.5} className="text-accent" />
          <span>Kiểm tra mã khuyến mãi</span>
        </div>

        <form onSubmit={handleCheckPromo} className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={promoCode}
            onChange={(e) => setPromoCode(e.target.value)}
            placeholder="Nhập mã, ví dụ WELCOME50K"
            className="h-11 flex-1 rounded-[10px] border border-hairline-strong bg-page px-3.5 font-mono text-[14px] text-ink placeholder:font-sans placeholder:text-ink-muted focus:border-accent"
          />
          <button
            type="submit"
            disabled={checkingPromo}
            className="inline-flex h-11 items-center justify-center rounded-[10px] border border-accent-border bg-accent-soft px-5 text-[14px] font-medium text-accent-ink transition-colors duration-150 hover:bg-surface-tint"
          >
            {checkingPromo ? 'Đang kiểm tra' : 'Kiểm tra mã'}
          </button>
        </form>

        {promoError && <p className="text-[13px] text-status-err">{promoError}</p>}
        {promoResult && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-accent-border bg-page px-4 py-3 text-[14px]">
            <div className="flex items-center gap-2.5">
              <CodeTag>{promoResult.code}</CodeTag>
              <span className="text-ink">{promoResult.name}</span>
            </div>
            <span className="font-mono font-medium tabular-nums text-accent-ink">
              {promoResult.discountType === 'PERCENT'
                ? `Giảm ${promoResult.discountValue}%`
                : `Giảm ${formatVnd(promoResult.discountValue)}`}
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
