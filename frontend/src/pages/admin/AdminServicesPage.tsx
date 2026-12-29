import { TemplateEditor } from '../ShiftPanel';
import { EyeOff, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  catalogApi,
  type CreatePromotionInput,
  type CreateServiceInput,
} from '../../api/catalog.api';
import { CodeTag } from '../../components/CodeTag';
import { StatusDot } from '../../components/StatusDot';
import {
  formatRequiredCertLabel,
  formatVnd,
  isGeneralCareService,
  MEDICAL_CREDENTIAL_OPTIONS,
  UNIT_TYPE_LABELS,
  type CareService,
  type Promotion,
} from '../../types';

type RoleFilter = 'ALL' | 'CAREGIVER' | 'MEDICAL';

const EMPTY_PROMO: CreatePromotionInput = {
  code: '',
  name: '',
  discountType: 'FIXED',
  discountValue: 50000,
  startAt: '',
  endAt: '',
};

function toDateInput(value?: string | null): string {
  if (!value) return '';
  return value.slice(0, 10);
}

const EMPTY_SVC: CreateServiceInput = {
  code: '',
  name: '',
  description: '',
  requiredCertCode: 'NONE',
  unitPrice: 150000,
  unitType: 'HOUR',
  minDurationHours: 2,
};

function generateServiceCode(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return slug ? `SVC_${slug}` : '';
}

export function AdminServicesPage() {
  const [services, setServices] = useState<CareService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [codeEditedManually, setCodeEditedManually] = useState(false);
  const [roleGroup, setRoleGroup] = useState<'CAREGIVER' | 'MEDICAL'>('CAREGIVER');
  const [useCustomCertCode, setUseCustomCertCode] = useState(false);
  const [svcForm, setSvcForm] = useState<CreateServiceInput>(EMPTY_SVC);
  const [saving, setSaving] = useState(false);

  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [showPromoForm, setShowPromoForm] = useState(false);
  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [savingPromo, setSavingPromo] = useState(false);
  const [promoForm, setPromoForm] = useState<CreatePromotionInput>(EMPTY_PROMO);

  const load = useCallback(async () => {
    try {
      const [svcRes, promoRes] = await Promise.all([
        catalogApi.listServices(1, 100),
        catalogApi.listPromotions(1, 50),
      ]);
      setServices(svcRes.items);
      setPromotions(promoRes.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu danh mục');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([catalogApi.listServices(1, 100), catalogApi.listPromotions(1, 50)])
      .then(([svcRes, promoRes]) => {
        if (!active) return;
        setServices(svcRes.items);
        setPromotions(promoRes.items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu danh mục');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const medicalCertOptions = useMemo(() => {
    const map = new Map(
      MEDICAL_CREDENTIAL_OPTIONS.map((opt) => [
        opt.code,
        { code: opt.code, label: `${opt.label} (${opt.code})` },
      ]),
    );
    for (const svc of services) {
      const code = svc.requiredCertCode?.trim().toUpperCase();
      if (code && !isGeneralCareService(code) && !map.has(code)) {
        map.set(code, { code, label: code });
      }
    }
    return Array.from(map.values());
  }, [services]);

  const caregiverCount = services.filter((s) => isGeneralCareService(s.requiredCertCode)).length;
  const medicalCount = services.length - caregiverCount;

  const filteredServices = useMemo(() => {
    if (roleFilter === 'CAREGIVER') {
      return services.filter((s) => isGeneralCareService(s.requiredCertCode));
    }
    if (roleFilter === 'MEDICAL') {
      return services.filter((s) => !isGeneralCareService(s.requiredCertCode));
    }
    return services;
  }, [services, roleFilter]);

  const openCreateForm = () => {
    const initialGroup = roleFilter === 'MEDICAL' ? 'MEDICAL' : 'CAREGIVER';
    setEditingId(null);
    setCodeEditedManually(false);
    setRoleGroup(initialGroup);
    setUseCustomCertCode(false);
    setSvcForm({
      ...EMPTY_SVC,
      requiredCertCode: initialGroup === 'MEDICAL' ? 'CERT_NURSING' : 'NONE',
    });
    setShowForm(true);
  };

  const openEditForm = (svc: CareService) => {
    const isGeneral = isGeneralCareService(svc.requiredCertCode);
    const upperCode = (svc.requiredCertCode || 'NONE').trim().toUpperCase();
    const isPreset = medicalCertOptions.some((opt) => opt.code === upperCode);
    setEditingId(svc.id);
    setCodeEditedManually(true);
    setRoleGroup(isGeneral ? 'CAREGIVER' : 'MEDICAL');
    setUseCustomCertCode(!isGeneral && !isPreset);
    setSvcForm({
      code: svc.code,
      name: svc.name,
      description: svc.description || '',
      requiredCertCode: isGeneral ? 'NONE' : upperCode,
      unitPrice: svc.unitPrice,
      unitType: svc.unitType,
      minDurationHours: svc.minDurationHours,
    });
    setShowForm(true);
  };

  const handleSaveService = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const normalizedCertCode =
        roleGroup === 'CAREGIVER'
          ? 'NONE'
          : svcForm.requiredCertCode.trim().toUpperCase() || 'CERT_NURSING';
      const payload: CreateServiceInput = {
        ...svcForm,
        code: svcForm.code.trim().toUpperCase(),
        name: svcForm.name.trim(),
        requiredCertCode: normalizedCertCode,
        unitPrice: Number(svcForm.unitPrice),
        minDurationHours: Number(svcForm.minDurationHours || 1),
      };
      if (editingId) {
        await catalogApi.updateService(editingId, payload);
        setMessage('Đã cập nhật danh mục chăm sóc');
      } else {
        await catalogApi.createService(payload);
        setMessage('Đã mở danh mục mới — nhân viên đã có thể tham khảo khi đăng ký hồ sơ');
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu danh mục');
    } finally {
      setSaving(false);
    }
  };

  const handleHide = async (id: string) => {
    try {
      await catalogApi.hideService(id);
      setServices((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể ẩn danh mục');
    }
  };

  const openCreatePromoForm = () => {
    setEditingPromoId(null);
    setPromoForm(EMPTY_PROMO);
    setShowPromoForm(true);
  };

  const openEditPromoForm = (promo: Promotion) => {
    setEditingPromoId(promo.id);
    setPromoForm({
      code: promo.code,
      oncePerCustomer: promo.oncePerCustomer,
      name: promo.name,
      discountType: promo.discountType === 'PERCENT' ? 'PERCENT' : 'FIXED',
      discountValue: promo.discountValue,
      startAt: toDateInput(promo.startAt),
      endAt: toDateInput(promo.endAt),
    });
    setShowPromoForm(true);
  };

  const handleSavePromo = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPromo(true);
    setError(null);
    setMessage(null);
    try {
      const payload: CreatePromotionInput = {
        oncePerCustomer: !!promoForm.oncePerCustomer,
        code: promoForm.code.trim().toUpperCase(),
        name: promoForm.name.trim(),
        discountType: promoForm.discountType,
        discountValue: Number(promoForm.discountValue),
        startAt: promoForm.startAt ? promoForm.startAt : '',
        endAt: promoForm.endAt ? promoForm.endAt : '',
      };
      if (editingPromoId) {
        await catalogApi.updatePromotion(editingPromoId, payload);
        setMessage('Đã cập nhật mã khuyến mãi');
      } else {
        await catalogApi.createPromotion(payload);
        setMessage('Đã tạo mã khuyến mãi mới');
      }
      setShowPromoForm(false);
      setEditingPromoId(null);
      setPromoForm(EMPTY_PROMO);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu mã khuyến mãi');
    } finally {
      setSavingPromo(false);
    }
  };

  const handleTogglePromo = async (promo: Promotion) => {
    setError(null);
    setMessage(null);
    try {
      if (promo.isActive) {
        await catalogApi.hidePromotion(promo.id);
        setMessage(`Đã ẩn mã khuyến mãi ${promo.code}`);
      } else {
        await catalogApi.updatePromotion(promo.id, { isActive: true });
        setMessage(`Đã bật lại mã khuyến mãi ${promo.code}`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái khuyến mãi');
    }
  };

  const filterTabs: Array<{ key: RoleFilter; label: string; count: number }> = [
    { key: 'ALL', label: 'Tất cả', count: services.length },
    { key: 'CAREGIVER', label: 'Nhân viên chăm sóc', count: caregiverCount },
    { key: 'MEDICAL', label: 'Nhân viên Y tế', count: medicalCount },
  ];

  return (
    <div className="animate-page-enter space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Danh mục chăm sóc &amp; ưu đãi
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Quản lý danh mục cho 2 nhóm nhân sự và đơn giá. Danh mục mới sẽ tự hiện để nhân viên
            tham khảo khi đăng ký hồ sơ
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover"
        >
          <Plus size={16} strokeWidth={1.5} />
          <span>Mở thêm danh mục</span>
        </button>
      </div>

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

      {showForm && (
        <form
          onSubmit={handleSaveService}
          className="space-y-4 rounded-[16px] border border-accent-border bg-page p-5 sm:p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-medium text-ink">
              {editingId ? 'Sửa danh mục chăm sóc' : 'Mở danh mục chăm sóc mới'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              aria-label="Đóng biểu mẫu"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-ink">Nhóm nhân sự đảm nhận</label>
            <div className="grid grid-cols-1 gap-2 rounded-[10px] border border-hairline bg-surface p-1 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setRoleGroup('CAREGIVER');
                  setUseCustomCertCode(false);
                  setSvcForm((prev) => ({ ...prev, requiredCertCode: 'NONE' }));
                }}
                className={`h-10 rounded-[8px] px-3 text-[13px] font-medium transition-colors ${
                  roleGroup === 'CAREGIVER'
                    ? 'border border-accent-border bg-accent-soft text-accent-ink'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Nhân viên chăm sóc (Không cần CCHN)
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleGroup('MEDICAL');
                  setSvcForm((prev) => ({
                    ...prev,
                    requiredCertCode: isGeneralCareService(prev.requiredCertCode)
                      ? 'CERT_NURSING'
                      : prev.requiredCertCode,
                  }));
                }}
                className={`h-10 rounded-[8px] px-3 text-[13px] font-medium transition-colors ${
                  roleGroup === 'MEDICAL'
                    ? 'border border-accent-border bg-accent-soft text-accent-ink'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Nhân viên Y tế (Bắt buộc CCHN)
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-[13px] font-medium text-ink">Tên danh mục</label>
              <input
                type="text"
                required
                value={svcForm.name}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setSvcForm((prev) => ({
                    ...prev,
                    name: nextName,
                    code: codeEditedManually ? prev.code : generateServiceCode(nextName),
                  }));
                }}
                placeholder="Ví dụ: Chăm sóc bệnh nhân tiểu đường tại nhà"
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[14px] text-ink"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Mã danh mục</label>
              <input
                type="text"
                required
                value={svcForm.code}
                onChange={(e) => {
                  setCodeEditedManually(true);
                  setSvcForm({ ...svcForm, code: e.target.value });
                }}
                placeholder="SVC_ELDERLY_CARE"
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 font-mono text-[14px] text-ink"
              />
            </div>

            {roleGroup === 'MEDICAL' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[13px] font-medium text-ink">
                    Văn bằng chuyên môn yêu cầu
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setUseCustomCertCode((prev) => !prev);
                      if (useCustomCertCode) {
                        setSvcForm((prev) => ({ ...prev, requiredCertCode: 'CERT_NURSING' }));
                      }
                    }}
                    className="text-[12px] font-medium text-accent-ink hover:underline"
                  >
                    {useCustomCertCode ? 'Chọn mã có sẵn' : 'Mã chứng chỉ mới'}
                  </button>
                </div>

                {useCustomCertCode ? (
                  <input
                    type="text"
                    required
                    value={svcForm.requiredCertCode}
                    onChange={(e) =>
                      setSvcForm({ ...svcForm, requiredCertCode: e.target.value.toUpperCase() })
                    }
                    placeholder="CERT_DIABETES"
                    className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 font-mono text-[14px] text-ink"
                  />
                ) : (
                  <select
                    value={svcForm.requiredCertCode}
                    onChange={(e) => setSvcForm({ ...svcForm, requiredCertCode: e.target.value })}
                    className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 text-[14px] text-ink"
                  >
                    {medicalCertOptions.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Đơn giá (VNĐ)</label>
              <input
                type="number"
                min={0}
                required
                value={svcForm.unitPrice}
                onChange={(e) => setSvcForm({ ...svcForm, unitPrice: Number(e.target.value) })}
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 font-mono text-[14px] tabular-nums text-ink"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-[13px] font-medium text-ink">Đơn vị</label>
                <select
                  value={svcForm.unitType}
                  onChange={(e) => setSvcForm({ ...svcForm, unitType: e.target.value })}
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 text-[14px] text-ink"
                >
                  <option value="HOUR">Giờ</option>
                  <option value="SHIFT">Ca</option>
                  <option value="SESSION">Buổi</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-[13px] font-medium text-ink">Tối thiểu (giờ)</label>
                <input
                  type="number"
                  min={1}
                  value={svcForm.minDurationHours}
                  onChange={(e) =>
                    setSvcForm({ ...svcForm, minDurationHours: Number(e.target.value) })
                  }
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[14px] tabular-nums text-ink"
                />
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-[13px] font-medium text-ink">Mô tả phạm vi</label>
              <textarea
                rows={2}
                value={svcForm.description || ''}
                onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })}
                placeholder="Mô tả ngắn công việc để hiển thị cho khách đặt lịch và nhân viên đăng ký"
                className="w-full rounded-[10px] border border-hairline-strong bg-surface p-3 text-[14px] text-ink"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 items-center rounded-[10px] bg-accent px-5 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-60"
          >
            {saving ? 'Đang lưu' : 'Lưu danh mục'}
          </button>
        </form>
      )}

      <div
        role="tablist"
        aria-label="Lọc danh mục theo nhóm nhân sự"
        className="flex flex-wrap gap-1.5"
      >
        {filterTabs.map((tab) => {
          const active = roleFilter === tab.key;
          return (
            <button
              key={tab.key}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setRoleFilter(tab.key)}
              className={`inline-flex h-9 items-center gap-2 rounded-[8px] border px-3.5 text-[13px] font-medium transition-colors ${
                active
                  ? 'border-accent-border bg-accent-soft text-accent-ink'
                  : 'border-hairline bg-page text-ink-secondary hover:bg-surface hover:text-ink'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[12px] tabular-nums opacity-75">{tab.count}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <p className="text-[14px] text-ink-muted">Đang tải danh sách danh mục</p>
      ) : filteredServices.length === 0 ? (
        <div className="rounded-[16px] border border-hairline bg-page p-8 text-center text-[14px] text-ink-muted">
          Chưa có danh mục nào trong nhóm này
        </div>
      ) : (
        <div className="overflow-hidden rounded-[16px] border border-hairline bg-page">
          <div className="divide-y divide-hairline">
            {filteredServices.map((svc) => {
              const isGeneral = isGeneralCareService(svc.requiredCertCode);
              return (
                <div
                  key={svc.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CodeTag>{svc.code}</CodeTag>
                      <CodeTag>
                        {isGeneral
                          ? 'Nhân viên chăm sóc'
                          : formatRequiredCertLabel(svc.requiredCertCode)}
                      </CodeTag>
                    </div>
                    <p className="text-[15px] font-medium text-ink">{svc.name}</p>
                    <TemplateEditor id={svc.id} />
                    {svc.description && (
                      <p className="text-[13px] text-ink-secondary">{svc.description}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <span className="font-mono text-[14px] font-medium tabular-nums text-accent-ink">
                      {formatVnd(svc.unitPrice)}/{UNIT_TYPE_LABELS[svc.unitType] || svc.unitType}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(svc)}
                        aria-label={`Sửa ${svc.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface hover:text-ink"
                      >
                        <Pencil size={15} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHide(svc.id)}
                        aria-label={`Ẩn ${svc.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-ink-muted hover:bg-status-err/10 hover:text-status-err"
                      >
                        <EyeOff size={15} strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-[20px] font-medium tracking-[-0.015em] text-ink">Mã khuyến mãi</h2>
            <span className="font-mono text-[13px] tabular-nums text-ink-muted">
              {promotions.length} mã
            </span>
          </div>
          <button
            type="button"
            onClick={openCreatePromoForm}
            className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-accent-border bg-accent-soft px-4 text-[13px] font-medium text-accent-ink hover:bg-surface-tint"
          >
            <Plus size={15} strokeWidth={1.5} />
            <span>Tạo mã mới</span>
          </button>
        </div>

        {showPromoForm && (
          <form
            onSubmit={handleSavePromo}
            className="space-y-4 rounded-[16px] border border-accent-border bg-page p-5 sm:p-6"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-medium text-ink">
                {editingPromoId ? 'Sửa mã khuyến mãi' : 'Tạo mã khuyến mãi mới'}
              </h3>
              <button
                type="button"
                onClick={() => setShowPromoForm(false)}
                aria-label="Đóng biểu mẫu khuyến mãi"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-4">
                <label className="block text-[13px] font-medium text-ink">Mã khuyến mãi</label>
                <input
                  type="text"
                  required
                  value={promoForm.code}
                  onChange={(e) =>
                    setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })
                  }
                  placeholder="VD: CARE50K"
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] text-ink"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-8">
                <label className="block text-[13px] font-medium text-ink">Tên chương trình</label>
                <input
                  type="text"
                  required
                  value={promoForm.name}
                  onChange={(e) => setPromoForm({ ...promoForm, name: e.target.value })}
                  placeholder="Giảm 50.000đ cho đơn đầu tiên"
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 text-[14px] text-ink"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-3">
                <label className="block text-[13px] font-medium text-ink">Loại giảm giá</label>
                <select
                  value={promoForm.discountType}
                  onChange={(e) =>
                    setPromoForm({
                      ...promoForm,
                      discountType: e.target.value as 'FIXED' | 'PERCENT',
                    })
                  }
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 text-[14px] text-ink"
                >
                  <option value="FIXED">Số tiền (VNĐ)</option>
                  <option value="PERCENT">Phần trăm (%)</option>
                </select>
              </div>

              <div className="space-y-1.5 sm:col-span-3">
                <label className="block text-[13px] font-medium text-ink">Giá trị giảm</label>
                <input
                  type="number"
                  min={0}
                  max={promoForm.discountType === 'PERCENT' ? 100 : undefined}
                  required
                  value={promoForm.discountValue}
                  onChange={(e) =>
                    setPromoForm({ ...promoForm, discountValue: Number(e.target.value) })
                  }
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[14px] tabular-nums text-ink"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-3">
                <label className="block text-[13px] font-medium text-ink">Ngày bắt đầu</label>
                <input
                  type="date"
                  value={promoForm.startAt || ''}
                  onChange={(e) => setPromoForm({ ...promoForm, startAt: e.target.value })}
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] text-ink"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-3">
                <label className="block text-[13px] font-medium text-ink">Ngày kết thúc</label>
                <input
                  type="date"
                  value={promoForm.endAt || ''}
                  onChange={(e) => setPromoForm({ ...promoForm, endAt: e.target.value })}
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] text-ink"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={!!promoForm.oncePerCustomer}
                onChange={(e) => setPromoForm({ ...promoForm, oncePerCustomer: e.target.checked })}
              />
              Mỗi khách chỉ dùng một lần
            </label>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={savingPromo}
                className="inline-flex h-10 items-center rounded-[8px] bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-60"
              >
                {savingPromo ? 'Đang lưu' : editingPromoId ? 'Cập nhật mã' : 'Tạo mã khuyến mãi'}
              </button>
              <button
                type="button"
                onClick={() => setShowPromoForm(false)}
                className="inline-flex h-10 items-center rounded-[8px] border border-hairline px-4 text-[14px] font-medium text-ink-secondary hover:bg-surface"
              >
                Hủy
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <p className="text-[14px] text-ink-muted">Đang tải danh sách mã khuyến mãi</p>
        ) : promotions.length === 0 ? (
          <div className="rounded-[16px] border border-hairline bg-page p-8 text-center text-[14px] text-ink-muted">
            Chưa có mã khuyến mãi nào
          </div>
        ) : (
          <div className="overflow-hidden rounded-[16px] border border-hairline bg-page">
            <div className="divide-y divide-hairline">
              {promotions.map((promo) => {
                const startLabel = promo.startAt
                  ? new Date(promo.startAt).toLocaleDateString('vi-VN')
                  : null;
                const endLabel = promo.endAt
                  ? new Date(promo.endAt).toLocaleDateString('vi-VN')
                  : null;
                const periodLabel =
                  startLabel && endLabel
                    ? `${startLabel} – ${endLabel}`
                    : startLabel
                      ? `Từ ${startLabel}`
                      : endLabel
                        ? `Đến ${endLabel}`
                        : 'Không giới hạn thời gian';
                return (
                  <div
                    key={promo.id}
                    className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${
                      promo.isActive ? '' : 'bg-surface/40 opacity-75'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <CodeTag>{promo.code}</CodeTag>
                        <StatusDot
                          status={promo.isActive ? 'ACTIVE' : 'INACTIVE'}
                          label={promo.isActive ? 'Đang áp dụng' : 'Đã ẩn'}
                        />
                      </div>
                      <p className="text-[15px] font-medium text-ink">{promo.name}</p>
                      <p className="font-mono text-[12px] tabular-nums text-ink-muted">
                        {periodLabel}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <span className="font-mono text-[14px] font-medium tabular-nums text-accent-ink">
                        {promo.discountType === 'PERCENT'
                          ? `-${promo.discountValue}%`
                          : `-${formatVnd(promo.discountValue)}`}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditPromoForm(promo)}
                          aria-label={`Sửa ${promo.code}`}
                          title="Sửa mã khuyến mãi"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface hover:text-ink"
                        >
                          <Pencil size={15} strokeWidth={1.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTogglePromo(promo)}
                          aria-label={promo.isActive ? `Ẩn ${promo.code}` : `Bật lại ${promo.code}`}
                          title={promo.isActive ? 'Ẩn mã khuyến mãi' : 'Bật lại mã khuyến mãi'}
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-ink-muted ${
                            promo.isActive
                              ? 'hover:bg-status-err/10 hover:text-status-err'
                              : 'hover:bg-accent-soft hover:text-accent-ink'
                          }`}
                        >
                          {promo.isActive ? (
                            <EyeOff size={15} strokeWidth={1.5} />
                          ) : (
                            <RotateCcw size={15} strokeWidth={1.5} />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
