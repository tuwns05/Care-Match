import {
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Info,
  Search,
  ShieldAlert,
  Tag,
  UserCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LocationFields } from '../components/LocationFields';
import { catalogApi } from '../api/catalog.api';
import { profileApi } from '../api/profile.api';
import {
  bookingsApi,
  type BookingRules,
  type Quote,
  type Provider,
  type CreateBookingInput,
} from '../api/bookings.api';
import { bookingWindow } from './booking-window';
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
  return d.toLocaleDateString('sv-SE');
}

export function BookingPage() {
  const navigate = useNavigate();
  const [quote, setQuote] = useState<Quote>();
  const [draft, setDraft] = useState<CreateBookingInput>();
  const [depositProvider, setDepositProvider] = useState<'WALLET' | 'PAYOS'>('WALLET');
  const [debtConsent, setDebtConsent] = useState(false);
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
  const [preferredId, prefer] = useState(searchParams.get('preferredId') ?? '');
  const [fallback, allowFallback] = useState(false);
  const [favorites, setFavorites] = useState<{ id: string; name: string }[]>([]);
  const [slots, setSlots] = useState<{ startTime: string; endTime: string }[]>([]);
  const [weeks, repeat] = useState(1);
  const [offsets, days] = useState<number[]>([]);
  const [asap, setAsap] = useState(false);
  const [rules, setRules] = useState<BookingRules>();
  const [rulesFailed, setRulesFailed] = useState(false);
  useEffect(() => {
    bookingsApi
      .rules()
      .then((r) => setRules(r.enabled ? r : { ...r, weeks: 8, slots: 56, days: 60 }))
      .catch(() => setRulesFailed(true));
  }, []);
  const [showPaymentConfirm, setShowPaymentConfirm] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (showPaymentConfirm) return;
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, [showPaymentConfirm]);
  const startAt = asap ? now + 60_000 : Date.parse(workDate + 'T' + startHour);
  const {
    instant,
    count,
    last,
    limit,
    error: scheduleError,
  } = bookingWindow(now, startAt, weeks, offsets, rules ?? { weeks: 1, days: 1, slots: 1 });
  const needsInstantConsent = instant && (!!preferredId || weeks > 1);
  useEffect(() => {
    bookingsApi
      .favorites()
      .then(setFavorites)
      .catch(() => setError('Không tải được mục yêu thích'));
  }, []);
  useEffect(() => {
    let alive = true;
    if (preferredId && rules?.enabled === false)
      bookingsApi
        .free(preferredId)
        .then((v) => {
          if (alive) setSlots(v);
        })
        .catch(() => setError('Không tải được lịch rảnh'));
    return () => {
      alive = false;
    };
  }, [preferredId, rules]);
  const [durationHours, setDurationHours] = useState(2);
  const [point, setPoint] = useState({ lat: '', lon: '' });
  const [address, setAddress] = useState('');

  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<Promotion | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checkingPromo, setCheckingPromo] = useState(false);

  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingResult, setBookingResult] = useState<{
    message: string;
    noCaregiver: boolean;
    provider: Provider;
  } | null>(null);
  const [paymentProvider, setPaymentProvider] = useState<Provider>('WALLET');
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

  const subtotal = selectedService
    ? selectedService.unitPrice * (selectedService.unitType === 'HOUR' ? durationHours : 1)
    : 0;
  const discount = useMemo(() => {
    if (!appliedPromo || subtotal <= 0) return 0;
    if (appliedPromo.discountType === 'PERCENT') {
      return Math.round((subtotal * appliedPromo.discountValue) / 100);
    }
    return Math.min(subtotal, appliedPromo.discountValue);
  }, [appliedPromo, subtotal]);
  const totalAmount = subtotal * (count - 1) + Math.max(0, subtotal - discount);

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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (matchedCriticalKeyword || !selectedService || !selectedPatient) {
      setError('Vui lòng chọn hồ sơ người được chăm sóc');
      return;
    }
    if (needsInstantConsent || scheduleError || !rules) return;
    if (!point.lat || !point.lon) {
      setError('Chọn vị trí chăm sóc trước khi đặt lịch');
      return;
    }
    if (!address.trim()) {
      setError('Vui lòng nhập địa chỉ chăm sóc');
      return;
    }
    setError(null);
    setPaymentError(null);
    setDebtConsent(false);
    const start = asap ? new Date(Date.now() + 60000) : new Date(startAt);
    const end = new Date(start);
    end.setHours(end.getHours() + durationHours);
    const body: CreateBookingInput = {
      patientId: selectedPatient.id,
      asap,
      preferredId: instant ? undefined : preferredId || undefined,
      fallback,
      weeks: instant ? 1 : weeks,
      offsets: instant ? [] : offsets,
      serviceId: selectedService.id,
      symptomNote,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      serviceAddress: address.trim(),
      serviceLat: Number(point.lat),
      serviceLon: Number(point.lon),
      promotionCode: appliedPromo?.code,
      totalAmount,
      paymentProvider,

      ...(rules?.enabled
        ? {
            depositProvider: instant ? undefined : depositProvider,
            debtConsent: instant && paymentProvider === 'CASH' && debtConsent,
          }
        : {}),
    };
    setDraft(body);
    setQuote(undefined);
    setShowPaymentConfirm(true);
    if (rules?.enabled) {
      setSubmittingBooking(true);
      try {
        const price = await bookingsApi.quote(body);
        if (price.scheduled === instant) {
          setShowPaymentConfirm(false);
          setNow(Date.now());
          setError(
            'Lịch đã chuyển sang đặt ngay. Vui lòng kiểm tra lại thời gian và phương thức thanh toán.',
          );
          return;
        }
        setQuote(price);
      } catch (e) {
        setPaymentError(e instanceof Error ? e.message : 'Không tải được báo giá');
      } finally {
        setSubmittingBooking(false);
      }
    }
  };

  const confirmBooking = async () => {
    if (!selectedService || !selectedPatient) return;
    setSubmittingBooking(true);
    setBookingResult(null);
    setError(null);
    setPaymentError(null);
    try {
      const start = asap ? new Date(Date.now() + 60000) : new Date(`${workDate}T${startHour}:00`);
      if (
        !asap &&
        (start.getTime() <= Date.now() || instant !== start.getTime() <= Date.now() + 3600000)
      ) {
        setShowPaymentConfirm(false);
        setError('Giờ hẹn đã qua hoặc chuyển sang đặt ngay. Vui lòng kiểm tra lại lịch.');
        return;
      }
      if (!draft || (rules?.enabled && !quote)) return;
      const booking = await bookingsApi.create({
        ...draft,
        ...(asap
          ? {
              startTime: start.toISOString(),
              endTime: new Date(start.getTime() + durationHours * 3600000).toISOString(),
            }
          : {}),
        quoteTotal: quote?.total,
        quoteInitial: quote?.initial,
        quoteScheduled: quote?.scheduled,
        debtConsent:
          draft.debtConsent === undefined
            ? undefined
            : instant && paymentProvider === 'CASH' && debtConsent,
      });
      if (rules?.enabled) {
        navigate('/bookings#booking-' + booking.id);
        return;
      }
      const shortCode = booking.id.slice(0, 8).toUpperCase();
      const noCaregiver = booking.status === 'NO_CAREGIVER_AVAILABLE';
      setBookingResult({
        noCaregiver,
        provider: paymentProvider,
        message:
          booking.status === 'CONFIRMED'
            ? 'Đã xác nhận lịch chăm sóc với nhân viên.'
            : noCaregiver
              ? paymentProvider === 'CASH'
                ? `Đã lưu đơn #${shortCode} nhưng hiện chưa có nhân viên phù hợp khung giờ này. Chưa phát sinh thu tiền`
                : `Đơn #${shortCode} chưa tìm được nhân viên phù hợp khung giờ này. Khoản tạm giữ sẽ được giải phóng`
              : paymentProvider === 'CASH'
                ? `Đặt lịch thành công. Mã đơn #${shortCode} đang chờ nhân viên nhận lịch. Bạn sẽ thanh toán tiền mặt khi hoàn tất ca`
                : `Đã tạm giữ tiền trong ví. Mã đơn #${shortCode} đang chờ nhân viên nhận lịch`,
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
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={asap} onChange={(e) => setAsap(e.target.checked)} />
              Càng sớm càng tốt trong 60 phút tới
            </label>
            {needsInstantConsent && (
              <div className="space-y-2 rounded-xl bg-accent-soft p-3 text-sm">
                <p>
                  Giờ hẹn nằm trong 60 phút tới. Chọn giờ muộn hơn để giữ lựa chọn nhân viên hoặc
                  lịch tuần.
                </p>
                <button
                  type="button"
                  className="font-medium text-accent-ink underline"
                  onClick={() => {
                    prefer('');
                    allowFallback(false);
                    repeat(1);
                    days([]);
                  }}
                >
                  Chuyển sang một ca và tìm nhân viên Online
                </button>
              </div>
            )}
            {instant && (
              <p className="text-sm text-ink-secondary">
                Đặt ngay · Hệ thống tìm nhân viên Online cho một ca. Theo dõi trong Lịch đã đặt để
                chọn cách tiếp tục sau 90 giây.
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="workDate" className="block text-[13px] font-medium text-ink">
                  Ngày chăm sóc
                </label>
                <input
                  id="workDate"
                  disabled={asap}
                  type="date"
                  min={new Date(now).toLocaleDateString('sv-SE')}
                  max={rules ? new Date(limit).toLocaleDateString('sv-SE') : undefined}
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
                  disabled={asap}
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
              <LocationFields
                customer
                value={point}
                onChange={setPoint}
                address={address}
                setAddress={setAddress}
              />
            </div>

            <div className="space-y-1.5">
              {rules && !instant && (
                <p className="text-sm text-ink-secondary">
                  Đặt trước tối đa {rules.days} ngày, tính đến ca cuối. Mỗi chuỗi tối đa{' '}
                  {rules.weeks} tuần và {rules.slots} ca.
                </p>
              )}
              {!rules && (
                <p role="status">
                  {rulesFailed
                    ? 'Không tải được cấu hình đặt lịch. Hãy tải lại trang.'
                    : 'Đang tải cấu hình đặt lịch…'}
                </p>
              )}
              {(instant || rules) && scheduleError && (
                <p role="alert" className="text-sm text-status-err">
                  {scheduleError}
                </p>
              )}
              {!instant && rules && (
                <>
                  <label className="block text-sm font-medium">
                    Người chăm sóc
                    <select
                      className="mt-1 block h-10 w-full rounded-lg border border-hairline bg-page px-3"
                      value={preferredId}
                      onChange={(e) => {
                        prefer(e.target.value);
                        setSlots([]);
                      }}
                    >
                      <option value="">Tự động tìm nhân viên</option>
                      {favorites.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {preferredId && (
                    <div className="space-y-2 py-2 text-sm">
                      <label className="flex gap-2">
                        <input
                          type="checkbox"
                          checked={fallback}
                          onChange={(e) => allowFallback(e.target.checked)}
                        />
                        Tự tìm người khác nếu nhân viên này không nhận
                      </label>
                      {rules.enabled ? (
                        <p>Lời mời được gửi riêng, kể cả khi nhân viên chưa khai lịch rảnh.</p>
                      ) : (
                        <>
                          <p>Lịch rảnh gần giờ đã chọn</p>
                          <div className="flex flex-wrap gap-2">
                            {slots.length === 0 && 'Chưa có khung giờ trống'}
                            {[...slots]
                              .sort(
                                (a, b) =>
                                  Math.abs(
                                    Date.parse(a.startTime) -
                                      Date.parse(workDate + 'T' + startHour),
                                  ) -
                                  Math.abs(
                                    Date.parse(b.startTime) -
                                      Date.parse(workDate + 'T' + startHour),
                                  ),
                              )
                              .slice(0, 5)
                              .map((v) => {
                                const t = new Date(v.startTime);
                                return (
                                  <button
                                    type="button"
                                    className="rounded-lg border border-hairline px-3 py-2"
                                    key={v.startTime}
                                    onClick={() => {
                                      setWorkDate(t.toLocaleDateString('sv-SE'));
                                      setStartHour(t.toTimeString().slice(0, 5));
                                    }}
                                  >
                                    {t.toLocaleDateString('vi-VN')} · {t.toTimeString().slice(0, 5)}
                                    –{new Date(v.endTime).toTimeString().slice(0, 5)}
                                  </button>
                                );
                              })}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                  <fieldset className="space-y-2 py-3 text-sm">
                    <legend className="font-medium">Lặp theo tuần</legend>
                    <select
                      value={weeks}
                      onChange={(e) => {
                        repeat(Number(e.target.value));
                        days([]);
                      }}
                      className="rounded-lg border border-hairline bg-page px-3 py-2"
                    >
                      {Array.from({ length: rules.weeks }, (_, i) => (
                        <option key={i} value={i + 1}>
                          {i === 0 ? 'Một lần' : i + 1 + ' tuần'}
                        </option>
                      ))}
                    </select>
                    {weeks > 1 && (
                      <>
                        <div className="flex flex-wrap gap-3">
                          {Array.from({ length: 7 }, (_, i) => (
                            <label key={i} className="flex gap-1">
                              <input
                                type="checkbox"
                                disabled={i === 0}
                                checked={i === 0 || offsets.includes(i)}
                                onChange={(e) =>
                                  days(
                                    e.target.checked
                                      ? [...offsets, i]
                                      : offsets.filter((v) => v !== i),
                                  )
                                }
                              />
                              {
                                ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][
                                  (new Date(workDate + 'T12:00').getDay() + i) % 7
                                ]
                              }
                            </label>
                          ))}
                        </div>
                        <p>
                          {count} ca đến {new Date(last).toLocaleDateString('vi-VN')} · Một nhân
                          viên nhận trọn lịch. Mã giảm giá áp dụng cho ca đầu.
                        </p>
                      </>
                    )}
                  </fieldset>
                </>
              )}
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
                  {asap ? 'Sớm nhất trong 60 phút' : workDate + ' · ' + startHour} ({durationHours}
                  h)
                </dd>
              </div>

              <div className="border-t border-hairline pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <dt className="text-ink-secondary">Tạm tính</dt>
                  <dd className="font-mono tabular-nums text-ink">{formatVnd(subtotal * count)}</dd>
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
              {rules?.enabled && !instant && (
                <label className="block pb-2 text-[13px]">
                  Đặt cọc 10% giá gốc cho {count} ca
                  <select
                    className="mt-1 block w-full rounded-lg border border-hairline p-2"
                    value={depositProvider}
                    onChange={(e) =>
                      setDepositProvider(e.target.value === 'PAYOS' ? 'PAYOS' : 'WALLET')
                    }
                  >
                    <option value="WALLET">Ví điện tử</option>
                    <option value="PAYOS">Chuyển khoản QR payOS</option>
                  </select>
                </label>
              )}
              <p className="text-[13px] font-medium text-ink">
                {rules?.enabled && !instant ? 'Thanh toán phần còn lại' : 'Phương thức thanh toán'}
              </p>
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
                {rules?.enabled && (
                  <button
                    type="button"
                    className={
                      'col-span-2 rounded-lg p-2 text-[13px] ' +
                      (paymentProvider === 'PAYOS'
                        ? 'border border-accent-border bg-accent-soft text-accent-ink'
                        : 'text-ink-secondary')
                    }
                    onClick={() => setPaymentProvider('PAYOS')}
                  >
                    Chuyển khoản QR payOS
                  </button>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={
                needsInstantConsent ||
                Boolean(scheduleError) ||
                !rules ||
                Boolean(matchedCriticalKeyword) ||
                !selectedService ||
                submittingBooking
              }
              className="inline-flex h-12 w-full items-center justify-center rounded-[10px] bg-accent px-5 text-[15px] font-medium text-white transition-[background-color,transform] duration-150 ease-standard hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
            >
              {rules?.enabled
                ? submittingBooking
                  ? 'Đang xử lý…'
                  : 'Xem báo giá và xác nhận'
                : submittingBooking
                  ? paymentProvider === 'CASH'
                    ? 'Đang đặt lịch'
                    : 'Đang tạm giữ tiền'
                  : paymentProvider === 'CASH'
                    ? 'Đặt lịch · Trả tiền mặt'
                    : 'Đặt lịch · Tạm giữ tiền trong ví'}
            </button>

            <div className="flex items-start gap-2 text-[12px] leading-[1.5] text-ink-muted">
              <Info size={14} strokeWidth={1.5} className="mt-0.5 shrink-0" />
              <span>
                {rules?.enabled
                  ? instant
                    ? 'Kiểm tra phụ phí trước khi xác nhận. Chuyển khoản cần thanh toán đủ trước khi tìm nhân viên.'
                    : 'Chỉ tìm nhân viên khi đã nhận cọc. Phần còn lại thanh toán trước khi bắt đầu ca hoặc bằng tiền mặt sau ca.'
                  : paymentProvider === 'CASH'
                    ? 'Hệ thống tự động gửi yêu cầu tới nhân viên phù hợp gần bạn nhất. Bạn thanh toán tiền mặt trực tiếp khi nhân viên hoàn tất ca'
                    : 'Tiền được tạm giữ khi đặt lịch và chỉ thu khi hoàn tất ca. Nếu không tìm được nhân viên, khoản giữ sẽ được giải phóng.'}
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
                        : 'Đã tạo yêu cầu và tạm giữ tiền'}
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
              <div className="animate-page-enter max-h-[90vh] overflow-y-auto w-full max-w-[420px] rounded-[16px] border border-hairline bg-page p-5 shadow-[0_24px_80px_rgba(15,23,42,0.28)] sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 id="wallet-payment-title" className="text-[18px] font-semibold text-ink">
                      {rules?.enabled
                        ? 'Xác nhận đặt lịch'
                        : paymentProvider === 'CASH'
                          ? 'Xác nhận đặt lịch trả tiền mặt'
                          : 'Xác nhận tạm giữ tiền'}
                    </h2>
                    <p className="mt-1 text-[13px] text-ink-muted">
                      {rules?.enabled
                        ? (instant ? 'Thanh toán' : 'Sau khi cọc') +
                          ' · ' +
                          { CASH: 'Tiền mặt sau ca', PAYOS: 'QR payOS', WALLET: 'Tạm giữ qua ví' }[
                            paymentProvider
                          ]
                        : paymentProvider === 'CASH'
                          ? 'Không trừ ví lúc đặt — bạn thanh toán tiền mặt khi hoàn tất ca'
                          : 'Số dư khả dụng sẽ giảm tương ứng. Tiền chỉ được thu khi hoàn tất ca.'}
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
                      {asap ? 'Sớm nhất trong 60 phút' : workDate + ' · ' + startHour} (
                      {durationHours}h)
                    </span>
                  </div>
                  {count > 1 && (
                    <p>
                      {count} ca trong {weeks} tuần · Ca cuối ngày{' '}
                      {new Date(last).toLocaleDateString('vi-VN')}
                    </p>
                  )}
                  {rules?.enabled ? (
                    quote ? (
                      <>
                        {quote.items.map((item, i) => {
                          const discount =
                            item.base +
                            item.fees.reduce((sum, f) => sum + f.amount, 0) -
                            item.total;
                          return (
                            <div key={i} className="border-t border-hairline pt-2 tabular-nums">
                              <div className="flex justify-between">
                                <strong>Ca {i + 1} · Giá gốc</strong>
                                <span>{formatVnd(item.base)}</span>
                              </div>
                              {item.fees.map((f) => (
                                <div className="flex justify-between" key={f.label}>
                                  {f.label}
                                  <span>+{formatVnd(f.amount)}</span>
                                </div>
                              ))}
                              {discount > 0 && (
                                <div className="flex justify-between">
                                  Ưu đãi<span>−{formatVnd(discount)}</span>
                                </div>
                              )}
                              {quote.scheduled && (
                                <p>
                                  Cọc {formatVnd(item.deposit)} · Còn lại{' '}
                                  {formatVnd(item.total - item.deposit)}
                                </p>
                              )}
                            </div>
                          );
                        })}
                        <div className="flex justify-between border-t border-hairline pt-3 text-base font-semibold">
                          Tổng cộng<span>{formatVnd(quote.total)}</span>
                        </div>
                        {quote.scheduled ? (
                          <>
                            <p>
                              Cọc qua {depositProvider === 'PAYOS' ? 'QR payOS' : 'ví'} trong{' '}
                              {rules.depositMinutes} phút ·{' '}
                              <strong>{formatVnd(quote.deposit)}</strong>
                            </p>
                            <p>Còn lại {formatVnd(quote.remaining)}</p>
                            <p>
                              Đã có người nhận và hủy trước giờ hẹn dưới 5 giờ có thể mất 50–100%
                              cọc.
                            </p>
                          </>
                        ) : paymentProvider === 'CASH' ? (
                          <label className="block">
                            <input
                              type="checkbox"
                              checked={debtConsent}
                              onChange={(e) => setDebtConsent(e.target.checked)}
                            />{' '}
                            Tôi đồng ý để hệ thống trừ phí vắng mặt từ ví khi quản trị viên duyệt
                            (10% giá gốc theo hạn mức). Nếu chưa trả đủ phí, tôi cần thanh toán
                            trước khi đặt đơn mới.
                          </label>
                        ) : (
                          <p>Thanh toán ngay {formatVnd(quote.initial)}</p>
                        )}
                      </>
                    ) : submittingBooking ? (
                      'Đang tải báo giá…'
                    ) : null
                  ) : (
                    <div className="flex justify-between border-t border-hairline pt-3">
                      <span className="font-medium text-ink">
                        {paymentProvider === 'CASH' ? 'Thu khi xong ca' : 'Tạm giữ'}
                      </span>
                      <span className="font-mono text-[18px] font-semibold text-accent-ink">
                        {formatVnd(totalAmount)}
                      </span>
                    </div>
                  )}
                </div>

                {paymentError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] leading-[1.5] text-red-700"
                  >
                    {paymentError}
                    {rules?.enabled && (
                      <p>
                        <Link className="underline" to="/bookings">
                          Kiểm tra đơn đang chờ
                        </Link>{' '}
                        ·{' '}
                        <Link className="underline" to="/wallet">
                          Nạp ví hoặc trả nợ
                        </Link>
                      </p>
                    )}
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
                    onClick={() => void confirmBooking()}
                    disabled={submittingBooking || (rules?.enabled && !quote)}
                    className="h-11 rounded-[9px] bg-accent text-[14px] font-semibold text-white disabled:opacity-60"
                  >
                    {submittingBooking ? 'Đang xử lý...' : 'Xác nhận đặt lịch'}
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
