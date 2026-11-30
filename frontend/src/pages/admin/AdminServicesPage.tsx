import { EyeOff, Pencil, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  catalogApi,
  type CreatePromotionInput,
  type CreateServiceInput,
} from '../../api/catalog.api';
import { CodeTag } from '../../components/CodeTag';
import { formatVnd, UNIT_TYPE_LABELS, type CareService } from '../../types';

const EMPTY_SVC: CreateServiceInput = {
  code: '',
  name: '',
  description: '',
  requiredCertCode: 'CERT_ELDERLY',
  unitPrice: 150000,
  unitType: 'HOUR',
  minDurationHours: 2,
};

export function AdminServicesPage() {
  const [services, setServices] = useState<CareService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [svcForm, setSvcForm] = useState<CreateServiceInput>(EMPTY_SVC);
  const [saving, setSaving] = useState(false);

  const [promoForm, setPromoForm] = useState<CreatePromotionInput>({
    code: '',
    name: '',
    discountType: 'FIXED',
    discountValue: 50000,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await catalogApi.listServices(1, 50);
      setServices(res.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh mục dịch vụ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveService = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const payload: CreateServiceInput = {
        ...svcForm,
        unitPrice: Number(svcForm.unitPrice),
        minDurationHours: Number(svcForm.minDurationHours || 1),
      };
      if (editingId) {
        await catalogApi.updateService(editingId, payload);
        setMessage('Đã cập nhật dịch vụ');
      } else {
        await catalogApi.createService(payload);
        setMessage('Đã thêm dịch vụ mới');
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu dịch vụ');
    } finally {
      setSaving(false);
    }
  };

  const handleHide = async (id: string) => {
    try {
      await catalogApi.hideService(id);
      setServices((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể ẩn dịch vụ');
    }
  };

  const handleCreatePromo = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await catalogApi.createPromotion({
        ...promoForm,
        discountValue: Number(promoForm.discountValue),
      });
      setPromoForm({ code: '', name: '', discountType: 'FIXED', discountValue: 50000 });
      setMessage('Đã tạo mã khuyến mãi mới');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo mã khuyến mãi');
    }
  };

  return (
    <div className="animate-page-enter space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Dịch vụ và khuyến mãi
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Quản lý bảng giá dịch vụ, mã chứng chỉ bắt buộc và mã giảm giá
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingId(null);
            setSvcForm(EMPTY_SVC);
            setShowForm(true);
          }}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover"
        >
          <Plus size={16} strokeWidth={1.5} />
          <span>Thêm dịch vụ</span>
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
          className="rounded-[16px] border border-accent-border bg-page p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-medium text-ink">
              {editingId ? 'Sửa gói dịch vụ' : 'Tạo gói dịch vụ mới'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Mã dịch vụ</label>
              <input
                type="text"
                required
                value={svcForm.code}
                onChange={(e) => setSvcForm({ ...svcForm, code: e.target.value })}
                placeholder="SVC_ELDERLY_CARE"
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 font-mono text-[14px] text-ink"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[13px] font-medium text-ink">Chứng chỉ yêu cầu</label>
              <input
                type="text"
                required
                value={svcForm.requiredCertCode}
                onChange={(e) => setSvcForm({ ...svcForm, requiredCertCode: e.target.value })}
                placeholder="CERT_ELDERLY"
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 font-mono text-[14px] text-ink"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-[13px] font-medium text-ink">Tên dịch vụ</label>
              <input
                type="text"
                required
                value={svcForm.name}
                onChange={(e) => setSvcForm({ ...svcForm, name: e.target.value })}
                placeholder="Chăm sóc người cao tuổi tại nhà"
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[14px] text-ink"
              />
            </div>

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
              <label className="block text-[13px] font-medium text-ink">Mô tả</label>
              <textarea
                rows={2}
                value={svcForm.description || ''}
                onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })}
                className="w-full rounded-[10px] border border-hairline-strong bg-surface p-3 text-[14px] text-ink"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 items-center rounded-[10px] bg-accent px-5 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-60"
          >
            {saving ? 'Đang lưu' : 'Lưu dịch vụ'}
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-[14px] text-ink-muted">Đang tải danh sách dịch vụ</p>
      ) : (
        <div className="overflow-hidden rounded-[16px] border border-hairline bg-page">
          <div className="divide-y divide-hairline">
            {services.map((svc) => (
              <div
                key={svc.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CodeTag>{svc.code}</CodeTag>
                    <CodeTag>{svc.requiredCertCode}</CodeTag>
                  </div>
                  <p className="text-[15px] font-medium text-ink">{svc.name}</p>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <span className="font-mono text-[14px] font-medium tabular-nums text-accent-ink">
                    {formatVnd(svc.unitPrice)}/{UNIT_TYPE_LABELS[svc.unitType] || svc.unitType}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(svc.id);
                        setSvcForm({
                          code: svc.code,
                          name: svc.name,
                          description: svc.description || '',
                          requiredCertCode: svc.requiredCertCode,
                          unitPrice: svc.unitPrice,
                          unitType: svc.unitType,
                          minDurationHours: svc.minDurationHours,
                        });
                        setShowForm(true);
                      }}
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
            ))}
          </div>
        </div>
      )}

      <form
        onSubmit={handleCreatePromo}
        className="rounded-[16px] border border-hairline bg-page p-5 sm:p-6 space-y-4"
      >
        <h2 className="text-[17px] font-medium text-ink">Tạo mã khuyến mãi</h2>
        <div className="grid gap-3 sm:grid-cols-12">
          <input
            type="text"
            required
            value={promoForm.code}
            onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value })}
            placeholder="Mã (vd: CARE50K)"
            className="h-11 rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[13px] text-ink sm:col-span-3"
          />
          <input
            type="text"
            required
            value={promoForm.name}
            onChange={(e) => setPromoForm({ ...promoForm, name: e.target.value })}
            placeholder="Tên chương trình"
            className="h-11 rounded-[10px] border border-hairline-strong bg-surface px-3 text-[14px] text-ink sm:col-span-4"
          />
          <select
            value={promoForm.discountType}
            onChange={(e) =>
              setPromoForm({
                ...promoForm,
                discountType: e.target.value as 'FIXED' | 'PERCENT',
              })
            }
            className="h-11 rounded-[10px] border border-hairline-strong bg-surface px-3 text-[14px] text-ink sm:col-span-2"
          >
            <option value="FIXED">VNĐ</option>
            <option value="PERCENT">%</option>
          </select>
          <input
            type="number"
            min={0}
            required
            value={promoForm.discountValue}
            onChange={(e) =>
              setPromoForm({ ...promoForm, discountValue: Number(e.target.value) })
            }
            className="h-11 rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[14px] tabular-nums text-ink sm:col-span-3"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-10 items-center rounded-[8px] border border-accent-border bg-accent-soft px-4 text-[14px] font-medium text-accent-ink hover:bg-surface-tint"
        >
          Tạo mã khuyến mãi
        </button>
      </form>
    </div>
  );
}
