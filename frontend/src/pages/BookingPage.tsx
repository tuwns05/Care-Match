import {
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Search,
  ShieldAlert,
  Tag,
  UserCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { catalogApi } from '../api/catalog.api';
import { profileApi } from '../api/profile.api';
import { bookingsApi } from '../api/bookings.api';
import { useAuth } from '../contexts/AuthContext';
import {
  formatUserCertLabel,
  formatVnd,
  isGeneralCareService,
  UNIT_TYPE_LABELS,
  type CareService,
  type Patient,
  type Promotion,
} from '../types';

const CRITICAL_KEYWORDS = [
  'khó thở',
  'ngừng thở',
  'bất tỉnh',
  'hôn mê',
  'co giật',
  'đau ngực dữ dội',
  'chảy máu không cầm',
  'đột quỵ',
  'liệt nửa người',
  'tím tái',
];

const SERVICE_CATEGORIES: Array<{
  key: string;
  label: string;
  match: (s: CareService) => boolean;
}> = [
  { key: 'ALL', label: 'Tất cả', match: () => true },
  {
    key: 'GENERAL',
    label: 'Chăm sóc thông thường',
    match: (s) => isGeneralCareService(s.requiredCertCode),
  },
  {
    key: 'MEDICAL',
    label: 'Chăm sóc y tế chuyên môn',
    match: (s) => !isGeneralCareService(s.requiredCertCode),
  },
];

function getTomorrowDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function BookingPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const initialServiceId = searchParams.get('serviceId') || '';

  const [services, setServices] = useState<CareService[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedServiceId, setSelectedServiceId] = useState(initialServiceId);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [serviceSearch, setServiceSearch] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [symptomNote, setSymptomNote] = useState('');
  const [workDate, setWorkDate] = useState(getTomorrowDate);
  const [startHour, setStartHour] = useState('08:00');
  const [durationHours, setDurationHours] = useState(2);
  const [address, setAddress] = useState('');

  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<Promotion | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checkingPromo, setCheckingPromo] = useState(false);

  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingResult, setBookingResult] = useState<{
    message: string;
    noCaregiver: boolean;
    provider: 'WALLET' | 'CASH';
  } | null>(null);
  const [paymentProvider, setPaymentProvider] = useState<'WALLET' | 'CASH'>('WALLET');
  const [showPaymentConfirm, setShowPaymentConfirm] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  useEffect(() => {
    if (!showPaymentConfirm) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submittingBooking) {
        setShowPaymentConfirm(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showPaymentConfirm, submittingBooking]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const svcRes = await catalogApi.listServices(1, 30);
        if (!active) return;
        setServices(svcRes.items);

        const defaultSvc = svcRes.items.find((s) => s.id === initialServiceId) || svcRes.items[0];
        if (defaultSvc) {
          setSelectedServiceId(defaultSvc.id);
          setDurationHours(Math.max(defaultSvc.minDurationHours || 1, 2));
        }

        if (user?.role === 'CUSTOMER') {
          const patRes = await profileApi.listMyPatients();
          if (active) {
            setPatients(patRes.items);
            if (patRes.items[0]) {
              setSelectedPatientId(patRes.items[0].id);
            }
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Không thể tải danh mục dịch vụ');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialServiceId, user?.role]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) || null,
    [services, selectedServiceId],
  );

  const filteredServices = useMemo(() => {
    const activeCat =
      SERVICE_CATEGORIES.find((c) => c.key === categoryFilter) || SERVICE_CATEGORIES[0];
    const q = serviceSearch.trim().toLowerCase();
    return services.filter((svc) => {
      if (!activeCat.match(svc)) return false;
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        (svc.description || '').toLowerCase().includes(q) ||
        svc.requiredCertCode.toLowerCase().includes(q)
      );
    });
  }, [services, categoryFilter, serviceSearch]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId],
  );

  const matchedCriticalKeyword = useMemo(() => {
    const normalized = symptomNote.trim().toLowerCase();
    if (!normalized) return null;
    return CRITICAL_KEYWORDS.find((kw) => normalized.includes(kw)) || null;
  }, [symptomNote]);

  const handleSelectService = (svc: CareService) => {
    setSelectedServiceId(svc.id);
    setDurationHours((prev) => Math.max(prev, svc.minDurationHours || 1));
  };

  const subtotal = selectedService ? selectedService.unitPrice * durationHours : 0;
  const discount = useMemo(() => {
    if (!appliedPromo || subtotal <= 0) return 0;
    if (appliedPromo.discountType === 'PERCENT') {
      return Math.round((subtotal * appliedPromo.discountValue) / 100);
    }
    return Math.min(subtotal, appliedPromo.discountValue);
  }, [appliedPromo, subtotal]);
  const totalAmount = Math.max(0, subtotal - discount);

  const handleApplyPromo = async () => {
    if (!promoCode.trim()) return;
    if (user?.role !== 'CUSTOMER') {
      setPromoError('Đăng nhập tài khoản Khách hàng để áp dụng mã khuyến mãi');
      return;
    }
    setCheckingPromo(true);
    setPromoError(null);
    setAppliedPromo(null);
    try {
      const promo = await catalogApi.validatePromotion(promoCode);
      setAppliedPromo(promo);
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'Mã khuyến mãi không hợp lệ');
    } finally {
      setCheckingPromo(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (matchedCriticalKeyword || !selectedService || !selectedPatient) {
      setError('Vui lòng chọn hồ sơ người được chăm sóc');
      return;
    }
    if (!address.trim()) {
      setError('Vui lòng nhập địa chỉ chăm sóc');
      return;
    }
    setError(null);
    setPaymentError(null);
    setShowPaymentConfirm(true);
  };

  const confirmWalletPayment = async () => {
    if (!selectedService || !selectedPatient) return;
    setSubmittingBooking(true);
    setBookingResult(null);
    setError(null);
    setPaymentError(null);
    try {
      const start = new Date(`${workDate}T${startHour}:00`);
      const end = new Date(start);
      end.setHours(end.getHours() + durationHours);
      const booking = await bookingsApi.create({
        patientId: selectedPatient.id,
        serviceId: selectedService.id,
        symptomNote,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        serviceAddress: address.trim(),
        serviceLat: 13.983333,
        serviceLon: 108.0,
        promotionCode: appliedPromo?.code,
        totalAmount,
        paymentProvider,
      });
      const shortCode = booking.id.slice(0, 8).toUpperCase();
      const noCaregiver = booking.status === 'NO_CAREGIVER_AVAILABLE';
      setBookingResult({
        noCaregiver,
        provider: paymentProvider,
        message: noCaregiver
          ? paymentProvider === 'CASH'
            ? `Đã lưu đơn #${shortCode} nhưng hiện chưa có nhân viên khai ca rảnh phù hợp khung giờ này. Chưa phát sinh thu tiền`
            : `Đơn #${shortCode} chưa tìm được nhân viên phù hợp khung giờ này. Tiền thanh toán sẽ được hoàn về ví`
          : paymentProvider === 'CASH'
            ? `Đặt lịch thành công. Mã đơn #${shortCode} đang chờ nhân viên nhận lịch. Bạn sẽ thanh toán tiền mặt khi hoàn tất ca`
            : `Thanh toán ví thành công. Mã đơn #${shortCode} đang chờ nhân viên nhận lịch`,
      });
      setShowPaymentConfirm(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể thanh toán và tạo đơn';
      setPaymentError(message);
    } finally {
      setSubmittingBooking(false);
    }
  };

  return (
    <div className="animate-page-enter space-y-8">
      <div className="space-y-1.5">
        <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink md:text-[32px]">
          Đặt lịch chăm sóc tại nhà
        </h1>
        <p className="text-[14px] text-ink-secondary">
          Chọn gói dịch vụ, hồ sơ người được chăm sóc, mô tả nhu cầu và khung giờ mong muốn
        </p>
      </div>

      {error && (
        <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid items-start gap-8 lg:grid-cols-12">
        {/* Left main form (8 cols) */}
        <div className="space-y-8 lg:col-span-8">
          {/* Step 1: Service Category Selection (Unslopped: clear radio hierarchy, filter, aligned figures) */}
          <section className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-[17px] font-medium text-ink">1. Chọn danh mục chăm sóc</h2>
                <p className="mt-0.5 text-[13px] text-ink-muted">
                  Chọn 1 gói dịch vụ phù hợp với tình trạng hiện tại
                </p>
              </div>
              <div className="relative w-full sm:w-[220px]">
                <Search
                  size={15}
                  strokeWidth={1.5}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                />
                <input
                  type="text"
                  value={serviceSearch}
                  onChange={(e) => setServiceSearch(e.target.value)}
                  placeholder="Tìm dịch vụ"
                  aria-label="Tìm dịch vụ"
                  className="h-9 w-full rounded-[8px] border border-hairline-strong bg-surface pl-9 pr-3 text-[13px] text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-accent focus:bg-page"
                />
              </div>
            </div>

            {/* Category filter bar (horizontal scroll on mobile, wrap cleanly on desktop) */}
            <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1">
              {SERVICE_CATEGORIES.map((cat) => {
                const active = categoryFilter === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setCategoryFilter(cat.key)}
                    className={`h-8 shrink-0 rounded-[8px] border px-3 text-[13px] font-medium transition-colors duration-150 ease-standard ${
                      active
                        ? 'border-accent-border bg-accent-soft text-accent-ink'
                        : 'border-hairline bg-page text-ink-secondary hover:bg-surface hover:text-ink'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-[92px] rounded-[12px] border border-hairline bg-surface"
                  />
                ))}
              </div>
            ) : filteredServices.length === 0 ? (
              <div className="rounded-[12px] border border-hairline bg-surface p-6 text-center text-[14px] text-ink-secondary">
                Không tìm thấy dịch vụ phù hợp với bộ lọc hiện tại
              </div>
            ) : (
              <div
                role="radiogroup"
                aria-label="Danh mục dịch vụ chăm sóc"
                className="grid gap-2.5 sm:grid-cols-2"
              >
                {filteredServices.map((svc) => {
                  const active = svc.id === selectedServiceId;
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleSelectService(svc)}
                      className={`group flex items-start gap-3 rounded-[12px] border p-4 text-left transition-[border-color,background-color,box-shadow] duration-150 ease-standard ${
                        active
                          ? 'border-accent bg-surface ring-1 ring-accent/20'
                          : 'border-hairline bg-page hover:border-hairline-strong hover:bg-surface/60'
                      }`}
                    >
                      {/* Tactile radio check indicator */}
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
                          active
                            ? 'border-accent bg-accent text-white'
                            : 'border-hairline-strong bg-page group-hover:border-accent/60'
                        }`}
                      >
                        {active && <Check size={11} strokeWidth={2.5} />}
                      </span>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[15px] leading-[1.35] font-medium text-ink">
                            {svc.name}
                          </span>
                        </div>

                        {svc.description && (
                          <p className="line-clamp-2 text-[13px] leading-[1.5] text-ink-secondary">
                            {svc.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1.5">
                          <span className="font-mono text-[14px] font-medium tabular-nums text-accent-ink">
                            {formatVnd(svc.unitPrice)}
                            <span className="text-[12px] font-normal text-ink-muted">
                              /{UNIT_TYPE_LABELS[svc.unitType] || svc.unitType}
                            </span>
                          </span>

                          <span className="inline-flex items-center gap-1 font-mono text-[12px] tabular-nums text-ink-muted">
                            <Clock size={12} strokeWidth={1.5} />
                            Tối thiểu {svc.minDurationHours}h
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Step 2: Patient Profile & Symptom Note */}
          <section className="space-y-4 border-t border-hairline pt-6">
            <h2 className="text-[17px] font-medium text-ink">
              2. Hồ sơ người được chăm sóc và triệu chứng
            </h2>

            {user?.role === 'CUSTOMER' ? (
              patients.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {patients.map((p) => {
                    const active = p.id === selectedPatientId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedPatientId(p.id);
                        }}
                        className={`rounded-[12px] border p-3.5 text-left transition-colors duration-150 ${
                          active
                            ? 'border-accent bg-accent-soft/75'
                            : 'border-hairline bg-page hover:bg-surface'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[15px] font-medium text-ink">{p.fullName}</span>
                          <span className="text-[12px] text-ink-muted">
                            {p.relationship || 'Hồ sơ'}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-1 text-[13px] text-ink-secondary">
                          {p.underlyingConditions || 'Chưa ghi nhận bệnh nền'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-hairline bg-surface p-4 text-[14px]">
                  <span className="text-ink-secondary">
                    Bạn chưa có hồ sơ chăm sóc (bản thân hoặc người thân)
                  </span>
                  <Link to="/patients" className="font-medium text-accent-ink hover:underline">
                    Tạo hồ sơ ngay
                  </Link>
                </div>
              )
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-hairline bg-surface p-4 text-[14px]">
                <span className="flex items-center gap-2 text-ink-secondary">
                  <UserCheck size={16} strokeWidth={1.5} className="text-ink-muted" />
                  <span>Đăng nhập tài khoản Khách hàng để chọn hồ sơ chăm sóc đã lưu</span>
                </span>
                <Link to="/login" className="font-medium text-accent-ink hover:underline">
                  Đăng nhập
                </Link>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="symptomNote" className="block text-[13px] font-medium text-ink">
                Mô tả triệu chứng hoặc yêu cầu chăm sóc
              </label>
              <textarea
                id="symptomNote"
                rows={4}
                required
                value={symptomNote}
                onChange={(e) => {
                  setSymptomNote(e.target.value);
                }}
                placeholder="Ví dụ: Bệnh nhân sau tai biến cần hỗ trợ tập đi nhẹ, đo huyết áp và nhắc uống thuốc buổi sáng"
                className="w-full rounded-[10px] border border-hairline-strong bg-surface p-3.5 text-[14px] leading-[1.6] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-page"
              />
            </div>

            {matchedCriticalKeyword && (
              <div className="flex items-start gap-3 rounded-[12px] border border-status-err/30 bg-status-err/5 p-4 text-[14px] text-status-err">
                <ShieldAlert size={18} strokeWidth={1.5} className="mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-medium">
                    Phát hiện dấu hiệu nguy kịch (“{matchedCriticalKeyword}”)
                  </p>
                  <p className="text-[13px]">
                    Trường hợp cấp cứu khẩn cấp không phù hợp đặt lịch chăm sóc tại nhà. Vui lòng
                    gọi ngay cấp cứu <strong className="font-mono">115</strong> hoặc đưa đến cơ sở y
                    tế gần nhất.
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Step 3: Schedule, Address & Promotion */}
          <section className="space-y-4 border-t border-hairline pt-6">
            <h2 className="text-[17px] font-medium text-ink">3. Thời gian và địa điểm chăm sóc</h2>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="workDate" className="block text-[13px] font-medium text-ink">
                  Ngày chăm sóc
                </label>
                <input
                  id="workDate"
                  type="date"
                  required
                  value={workDate}
                  onChange={(e) => {
                    setWorkDate(e.target.value);
                  }}
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[14px] text-ink focus:border-accent focus:bg-page"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="startHour" className="block text-[13px] font-medium text-ink">
                  Giờ bắt đầu
                </label>
                <input
                  id="startHour"
                  type="time"
                  required
                  value={startHour}
                  onChange={(e) => {
                    setStartHour(e.target.value);
                  }}
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[14px] text-ink focus:border-accent focus:bg-page"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="durationHours" className="block text-[13px] font-medium text-ink">
                  Thời lượng (giờ)
                </label>
                <input
                  id="durationHours"
                  type="number"
                  min={selectedService?.minDurationHours || 1}
                  max={24}
                  required
                  value={durationHours}
                  onChange={(e) => {
                    setDurationHours(Number(e.target.value));
                  }}
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3 font-mono text-[15px] tabular-nums text-ink focus:border-accent focus:bg-page"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="address" className="block text-[13px] font-medium text-ink">
                Địa chỉ thực hiện chăm sóc
              </label>
              <div className="relative">
                <MapPin
                  size={16}
                  strokeWidth={1.5}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
                />
                <input
                  id="address"
                  type="text"
                  required
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                  }}
                  placeholder="Số nhà, đường, phường/xã, quận/huyện"
                  className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface pl-10 pr-3.5 text-[14px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-page"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="promo" className="block text-[13px] font-medium text-ink">
                Mã khuyến mãi (không bắt buộc)
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Tag
                    size={15}
                    strokeWidth={1.5}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
                  />
                  <input
                    id="promo"
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    placeholder="Ví dụ: WELCOME50K"
                    className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface pl-10 pr-3.5 font-mono text-[14px] text-ink placeholder:font-sans placeholder:text-ink-muted focus:border-accent focus:bg-page"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyPromo}
                  disabled={checkingPromo}
                  className="inline-flex h-11 items-center justify-center rounded-[10px] border border-accent-border bg-accent-soft px-4 text-[14px] font-medium text-accent-ink transition-colors duration-150 hover:bg-surface-tint"
                >
                  {checkingPromo ? 'Đang kiểm tra' : 'Áp dụng mã'}
                </button>
              </div>
              {promoError && <p className="text-[13px] text-status-err">{promoError}</p>}
              {appliedPromo && (
                <p className="text-[13px] text-accent-ink">
                  Đã áp dụng mã <span className="font-mono">{appliedPromo.code}</span> (
                  {appliedPromo.name})
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Right sticky summary card (4 cols) */}
        <aside className="lg:sticky lg:top-24 lg:col-span-4">
          <div className="rounded-[16px] border border-hairline bg-surface p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2 border-b border-hairline pb-4">
              <h2 className="text-[16px] font-medium text-ink">Tóm tắt yêu cầu</h2>
              <CalendarClock size={17} strokeWidth={1.5} className="text-ink-muted" />
            </div>

            <dl className="space-y-3 text-[14px]">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-ink-secondary">Dịch vụ</dt>
                <dd className="text-right font-medium text-ink">
                  {selectedService?.name || 'Chưa chọn'}
                </dd>
              </div>

              {selectedService && formatUserCertLabel(selectedService.requiredCertCode) && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-secondary">Chuyên môn</dt>
                  <dd className="text-right text-ink">
                    {formatUserCertLabel(selectedService.requiredCertCode)}
                  </dd>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-secondary">Người được chăm sóc</dt>
                <dd className="text-right text-ink">
                  {selectedPatient
                    ? `${selectedPatient.fullName} (${selectedPatient.relationship || 'Hồ sơ'})`
                    : 'Chưa chọn'}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-secondary">Thời gian</dt>
                <dd className="font-mono text-[13px] tabular-nums text-ink">
                  {workDate} · {startHour} ({durationHours}h)
                </dd>
              </div>

              <div className="border-t border-hairline pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <dt className="text-ink-secondary">Tạm tính</dt>
                  <dd className="font-mono tabular-nums text-ink">{formatVnd(subtotal)}</dd>
                </div>
                {discount > 0 && (
                  <div className="flex items-center justify-between text-accent-ink">
                    <dt>Giảm giá</dt>
                    <dd className="font-mono tabular-nums">-{formatVnd(discount)}</dd>
                  </div>
                )}
                <div className="flex items-baseline justify-between border-t border-hairline pt-3">
                  <dt className="font-medium text-ink">Tổng dự kiến</dt>
                  <dd className="font-mono text-[20px] font-medium tabular-nums text-accent-ink">
                    {formatVnd(totalAmount)}
                  </dd>
                </div>
              </div>
            </dl>

            <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-ink">Phương thức thanh toán</p>
              <div className="grid grid-cols-2 gap-2 rounded-[10px] border border-hairline bg-surface p-1">
                <button
                  type="button"
                  onClick={() => setPaymentProvider('WALLET')}
                  className={`h-9 rounded-[8px] px-2 text-[13px] font-medium transition-colors duration-150 ${
                    paymentProvider === 'WALLET'
                      ? 'border border-accent-border bg-accent-soft text-accent-ink'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Ví điện tử
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentProvider('CASH')}
                  className={`h-9 rounded-[8px] px-2 text-[13px] font-medium transition-colors duration-150 ${
                    paymentProvider === 'CASH'
                      ? 'border border-accent-border bg-accent-soft text-accent-ink'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Tiền mặt sau ca
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={Boolean(matchedCriticalKeyword) || !selectedService || submittingBooking}
              className="inline-flex h-12 w-full items-center justify-center rounded-[10px] bg-accent px-5 text-[15px] font-medium text-white transition-[background-color,transform] duration-150 ease-standard hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
            >
              {submittingBooking
                ? paymentProvider === 'CASH'
                  ? 'Đang đặt lịch'
                  : 'Đang thanh toán'
                : paymentProvider === 'CASH'
                  ? 'Đặt lịch · Trả tiền mặt'
                  : 'Thanh toán bằng ví'}
            </button>

            <div className="flex items-start gap-2 text-[12px] leading-[1.5] text-ink-muted">
              <Info size={14} strokeWidth={1.5} className="mt-0.5 shrink-0" />
              <span>
                {paymentProvider === 'CASH'
                  ? 'Hệ thống tự động gửi yêu cầu tới nhân viên phù hợp gần bạn nhất. Bạn thanh toán tiền mặt trực tiếp khi nhân viên hoàn tất ca'
                  : 'Hệ thống tự động gửi yêu cầu tới nhân viên phù hợp gần bạn nhất. Số tiền sẽ được hoàn về ví nếu chưa có người nhận ca'}
              </span>
            </div>

            {bookingResult && (
              <div
                className={`rounded-[12px] border p-4 space-y-2 text-[13px] ${
                  bookingResult.noCaregiver
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-accent-border bg-accent-soft text-accent-ink'
                }`}
              >
                <div className="flex items-center gap-2 font-medium">
                  {bookingResult.noCaregiver ? (
                    <Info size={16} strokeWidth={1.5} />
                  ) : (
                    <CheckCircle2 size={16} strokeWidth={1.5} />
                  )}
                  <span>
                    {bookingResult.noCaregiver
                      ? 'Chưa có nhân viên khả dụng'
                      : bookingResult.provider === 'CASH'
                        ? 'Đặt lịch thành công'
                        : 'Thanh toán và đặt lịch thành công'}
                  </span>
                </div>
                <p className="leading-[1.55] text-ink-secondary">{bookingResult.message}</p>
                <Link
                  to="/bookings"
                  className="inline-flex font-medium text-accent-ink hover:underline"
                >
                  Xem lịch đã đặt
                </Link>
              </div>
            )}
          </div>
        </aside>
      </form>

      {showPaymentConfirm &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-ink/50 px-4 backdrop-blur-[2px]"
            role="presentation"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <div
              className="flex w-full justify-center"
              role="dialog"
              aria-modal="true"
              aria-labelledby="wallet-payment-title"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="animate-page-enter w-full max-w-[420px] rounded-[16px] border border-hairline bg-page p-5 shadow-[0_24px_80px_rgba(15,23,42,0.28)] sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 id="wallet-payment-title" className="text-[18px] font-semibold text-ink">
                      {paymentProvider === 'CASH'
                        ? 'Xác nhận đặt lịch trả tiền mặt'
                        : 'Xác nhận thanh toán bằng ví'}
                    </h2>
                    <p className="mt-1 text-[13px] text-ink-muted">
                      {paymentProvider === 'CASH'
                        ? 'Không trừ ví lúc đặt — bạn thanh toán tiền mặt khi hoàn tất ca'
                        : 'Số tiền sẽ được trừ khỏi ví sau khi bạn xác nhận'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPaymentConfirm(false)}
                    disabled={submittingBooking}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface disabled:opacity-50"
                    aria-label="Đóng"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="mt-5 space-y-3 rounded-[12px] border border-hairline bg-surface p-4 text-[13px]">
                  <div className="flex justify-between gap-4">
                    <span className="text-ink-secondary">Dịch vụ</span>
                    <span className="text-right font-medium text-ink">{selectedService?.name}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-ink-secondary">Người được chăm sóc</span>
                    <span className="text-right text-ink">{selectedPatient?.fullName}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-ink-secondary">Thời gian</span>
                    <span className="text-right font-mono text-ink">
                      {workDate} · {startHour} ({durationHours}h)
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-hairline pt-3">
                    <span className="font-medium text-ink">
                      {paymentProvider === 'CASH' ? 'Thu khi xong ca' : 'Thanh toán'}
                    </span>
                    <span className="font-mono text-[18px] font-semibold text-accent-ink">
                      {formatVnd(totalAmount)}
                    </span>
                  </div>
                </div>

                {paymentError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] leading-[1.5] text-red-700"
                  >
                    {paymentError}
                  </div>
                )}

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setShowPaymentConfirm(false)}
                    disabled={submittingBooking}
                    className="h-11 rounded-[9px] border border-hairline text-[14px] font-medium text-ink hover:bg-surface disabled:opacity-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => void confirmWalletPayment()}
                    disabled={submittingBooking}
                    className="h-11 rounded-[9px] bg-accent text-[14px] font-semibold text-white disabled:opacity-60"
                  >
                    {submittingBooking
                      ? 'Đang xử lý...'
                      : paymentProvider === 'CASH'
                        ? 'Xác nhận đặt lịch'
                        : 'Xác nhận thanh toán'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
