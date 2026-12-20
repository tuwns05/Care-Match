import {
  ArrowRight,
  CalendarCheck2,
  ChevronDown,
  ClipboardList,
  Clock,
  HeartPulse,
  Lock,
  ShieldCheck,
  Star,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { catalogApi } from '../api/catalog.api';
import { profileApi } from '../api/profile.api';
import { CodeTag } from '../components/CodeTag';
import { BrandMark } from '../components/BrandMark';
import { LazyVideo } from '../components/LazyVideo';
import { StatusDot } from '../components/StatusDot';
import { useAuth } from '../contexts/AuthContext';
import {
  formatVnd,
  SPECIALTY_LABELS,
  UNIT_TYPE_LABELS,
  type CaregiverProfile,
  type CareService,
} from '../types';

const SERVICE_PHOTOS = [
  '/img/elderly-home-care.webp',
  '/img/rehab-home-care.webp',
  '/img/home-nursing-care.webp',
  '/img/home-doctor-checkup.webp',
  '/img/bedside-daily-care.webp',
  '/img/palliative-hand-care.webp',
];

function pickServicePhoto(code: string, index: number): string {
  const upper = code.toUpperCase();
  if (upper.includes('ELDERLY')) return '/img/elderly-home-care.webp';
  if (upper.includes('REHAB') || upper.includes('STROKE')) return '/img/rehab-home-care.webp';
  if (upper.includes('SURGERY')) return '/img/home-nursing-care.webp';
  if (upper.includes('NURSING')) return '/img/home-doctor-checkup.webp';
  if (upper.includes('PALLIATIVE')) return '/img/palliative-hand-care.webp';
  if (upper.includes('MATERNAL') || upper.includes('BABY')) return '/img/bedside-daily-care.webp';
  return SERVICE_PHOTOS[index % SERVICE_PHOTOS.length];
}

const WORKFLOW_STEPS = [
  {
    step: '01',
    icon: ClipboardList,
    title: 'Lưu hồ sơ bệnh nền và nhu cầu chăm sóc',
    description:
      'Ghi nhận bệnh nền, dị ứng thuốc và chọn gói dịch vụ phù hợp tình trạng thực tế tại nhà.',
  },
  {
    step: '02',
    icon: UserCheck,
    title: 'Điều phối điều dưỡng đúng chứng chỉ',
    description:
      'Chỉ nhân viên đã thẩm định chứng chỉ còn hiệu lực và đúng chuyên môn mới được gửi lời mời.',
  },
  {
    step: '03',
    icon: CalendarCheck2,
    title: 'Theo dõi sinh hiệu và nhật ký từng ca',
    description:
      'Đơn giá niêm yết rõ theo giờ, cập nhật chỉ số sinh tồn và tiến trình chăm sóc minh bạch.',
  },
];

const SAFETY_PILLARS = [
  {
    icon: ShieldCheck,
    title: 'Thẩm định chứng chỉ trước khi nhận ca',
    description:
      'Mọi hồ sơ điều dưỡng, kỹ thuật viên đều qua duyệt chứng chỉ hành nghề và thời hạn hiệu lực.',
  },
  {
    icon: HeartPulse,
    title: 'Phân loại dấu hiệu cấp cứu 115',
    description:
      'Nhận diện sớm mô tả nguy kịch để cảnh báo gọi 115 thay vì xử lý như ca chăm sóc thông thường.',
  },
  {
    icon: Lock,
    title: 'Cách ly dữ liệu hồ sơ y tế',
    description:
      'Hồ sơ bệnh nền và triệu chứng được phân quyền truy cập chặt chẽ theo từng tài khoản và đơn chăm sóc.',
  },
];

export function HomePage() {
  const { user } = useAuth();
  const [services, setServices] = useState<CareService[]>([]);
  const [caregivers, setCaregivers] = useState<CaregiverProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [svcRes, cgRes] = await Promise.all([
          catalogApi.listServices(1, 12),
          profileApi.listCaregivers({ page: 1, limit: 4 }),
        ]);
        if (!active) return;
        setServices(svcRes.items);
        setCaregivers(cgRes.items);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Không thể tải danh mục dịch vụ');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="w-full">
      {/* FULL-VIEWPORT HERO: occupies 100% initial screen */}
      <section
        className={`relative flex min-h-[100svh] w-full flex-col justify-between overflow-hidden bg-page ${
          user ? 'pt-16' : 'pt-6 lg:pt-0'
        }`}
      >
        {/* Desktop full-bleed pure-white doctor video positioned left-center so doctor gestures toward slogan on right */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden lg:flex lg:items-center lg:justify-center overflow-hidden bg-page"
        >
          <video
            src="/img/doctor.mp4"
            poster="/img/doctor-poster.webp"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            className="h-full w-full object-contain -translate-x-[20%] xl:-translate-x-[18%]"
          />
        </div>

        {/* Hero foreground content */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1280px] flex-1 flex-col justify-center px-4 sm:px-6 lg:px-8">
          {/* Mobile & Tablet doctor video stage (above slogan, never cropped or overlapping text) */}
          <div className="mx-auto flex h-[38svh] min-h-[220px] max-h-[360px] w-full items-center justify-center lg:hidden">
            <video
              src="/img/doctor.mp4"
              poster="/img/doctor-poster.webp"
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              aria-label="Bác sĩ Health-Care chào đón người dùng"
              className="h-full w-full object-contain"
            />
          </div>

          <div className="grid items-center lg:grid-cols-12">
            <div className="space-y-5 pb-4 text-center lg:col-span-6 lg:col-start-7 lg:pb-0 lg:text-left">
              {!user && (
                <div
                  className="animate-stagger flex justify-center lg:justify-start"
                  style={{ '--stagger-delay': '0ms' } as React.CSSProperties}
                >
                  <BrandMark size="lg" />
                </div>
              )}

              <div
                className="animate-stagger inline-flex items-center gap-2 rounded-[6px] border border-accent-border bg-accent-soft px-3 py-1 text-[13px] text-accent-ink"
                style={{ '--stagger-delay': '40ms' } as React.CSSProperties}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                <span>Điều phối &amp; chăm sóc y tế tại nhà</span>
              </div>

              <h1
                className="animate-stagger text-[32px] leading-[1.08] font-medium tracking-[-0.025em] text-ink sm:text-[42px] lg:text-[54px]"
                style={{ '--stagger-delay': '100ms' } as React.CSSProperties}
              >
                Chăm sóc y tế chuẩn chuyên môn, ngay tại mái ấm gia đình
              </h1>

              <p
                className="animate-stagger mx-auto max-w-[34rem] text-[15px] leading-[1.6] text-ink-secondary sm:text-[17px] lg:mx-0"
                style={{ '--stagger-delay': '160ms' } as React.CSSProperties}
              >
                Kết nối gia đình với điều dưỡng, bác sĩ và kỹ thuật viên đã thẩm định chứng chỉ hành
                nghề — minh bạch đơn giá theo giờ và theo dõi sinh hiệu từng ca.
              </p>

              <div
                className="animate-stagger flex flex-wrap items-center justify-center gap-3 pt-2 lg:justify-start"
                style={{ '--stagger-delay': '220ms' } as React.CSSProperties}
              >
                {user ? (
                  <>
                    <a
                      href="#dich-vu"
                      className="group inline-flex h-12 items-center gap-2 rounded-[10px] bg-accent px-5 text-[15px] font-medium text-white transition-[background-color,transform] duration-150 ease-standard hover:bg-accent-hover active:scale-[0.98]"
                    >
                      <span>Khám phá dịch vụ</span>
                      <ArrowRight
                        size={16}
                        strokeWidth={1.5}
                        className="transition-transform duration-150 ease-standard group-hover:translate-x-0.5"
                      />
                    </a>
                    <a
                      href="#quy-trinh"
                      className="inline-flex h-12 items-center rounded-[10px] border border-hairline-strong bg-surface px-5 text-[15px] font-medium text-ink transition-colors duration-150 ease-standard hover:bg-surface-raised"
                    >
                      Quy trình chăm sóc
                    </a>
                  </>
                ) : (
                  <>
                    <Link
                      to="/login"
                      className="group inline-flex h-12 items-center gap-2 rounded-[10px] bg-accent px-6 text-[15px] font-medium text-white transition-[background-color,transform] duration-150 ease-standard hover:bg-accent-hover active:scale-[0.98]"
                    >
                      <span>Đăng nhập</span>
                      <ArrowRight
                        size={16}
                        strokeWidth={1.5}
                        className="transition-transform duration-150 ease-standard group-hover:translate-x-0.5"
                      />
                    </Link>
                    <Link
                      to="/register"
                      className="inline-flex h-12 items-center rounded-[10px] border border-hairline-strong bg-surface px-6 text-[15px] font-medium text-ink transition-colors duration-150 ease-standard hover:bg-surface-raised"
                    >
                      Đăng ký
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Quiet scroll cue at bottom of full-screen hero */}
        <div className={`relative z-10 flex justify-center pt-2 ${user ? 'pb-20 md:pb-6' : 'pb-6'}`}>
          <a
            href="#noi-dung"
            className="inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[13px] text-ink-muted transition-colors duration-150 hover:text-ink"
          >
            <span>Cuộn xuống để khám phá</span>
            <ChevronDown size={16} strokeWidth={1.5} />
          </a>
        </div>
      </section>

      {/* BELOW-THE-FOLD CONTENT */}
      <div
        id="noi-dung"
        className="mx-auto max-w-[1280px] space-y-16 px-4 py-14 sm:px-6 md:space-y-24 md:py-20 lg:px-8"
      >
        {/* Section 1: Real clinical video (health-care.mp4) + 3-step transparent workflow */}
        <section id="quy-trinh" className="scroll-mt-20 grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <LazyVideo
              src="/img/health-care.mp4"
              poster="/img/health-care-poster.webp"
              label="Điều dưỡng đo huyết áp và theo dõi sinh hiệu cho bệnh nhân tại nhà"
              className="aspect-[16/10] w-full rounded-[16px] border border-hairline bg-surface shadow-[0_8px_24px_rgba(11,45,66,0.06)]"
            />
            <p className="mt-3 text-[13px] text-ink-muted">
              Theo dõi sinh hiệu định kỳ và cập nhật hồ sơ chăm sóc trực tiếp trong từng ca
            </p>
          </div>

          <div className="space-y-6 lg:col-span-6">
            <div className="space-y-2">
              <h2 className="text-[26px] leading-[1.18] font-medium tracking-[-0.02em] text-ink md:text-[32px]">
                Quy trình điều phối minh bạch trong 3 bước
              </h2>
              <p className="text-[15px] leading-[1.6] text-ink-secondary">
                Mọi yêu cầu chăm sóc đi qua bước đối chiếu chứng chỉ hành nghề và tình trạng bệnh
                nền trước khi xác nhận ca.
              </p>
            </div>

            <div className="divide-y divide-hairline border-y border-hairline">
              {WORKFLOW_STEPS.map((item) => (
                <div key={item.step} className="flex items-start gap-4 py-4">
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-accent-border bg-accent-soft text-accent-ink">
                    <item.icon size={17} strokeWidth={1.5} />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[15px] font-medium text-ink">{item.title}</h3>
                      <span className="font-mono text-[12px] tabular-nums text-ink-muted">
                        {item.step}
                      </span>
                    </div>
                    <p className="text-[14px] leading-[1.55] text-ink-secondary">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 2: Sample Services Showcase on HomePage (informational only) */}
        <section id="dich-vu" className="scroll-mt-20 space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-[26px] leading-[1.18] font-medium tracking-[-0.02em] text-ink md:text-[32px]">
                Một số dịch vụ chăm sóc tiêu biểu
              </h2>
              <p className="mt-1 text-[14px] text-ink-secondary">
                Đơn giá niêm yết theo giờ, mỗi gói gắn mã chứng chỉ chuyên môn bắt buộc
              </p>
            </div>
            <span className="font-mono text-[13px] tabular-nums text-ink-muted">
              {services.length} dịch vụ hiện có
            </span>
          </div>

          {error && (
            <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-[320px] rounded-[16px] border border-hairline bg-surface"
                />
              ))}
            </div>
          ) : services.length === 0 ? (
            <div className="rounded-[16px] border border-hairline bg-surface p-8 text-center text-[14px] text-ink-secondary">
              Chưa có gói dịch vụ nào trong hệ thống. Chạy seed cho catalog-service hoặc thêm từ
              trang quản trị
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {services.slice(0, 3).map((svc, idx) => (
                <article
                  key={svc.id}
                  className="flex flex-col overflow-hidden rounded-[16px] border border-hairline bg-page"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden bg-surface">
                    <img
                      src={pickServicePhoto(svc.code, idx)}
                      alt={svc.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <CodeTag>{svc.requiredCertCode}</CodeTag>
                        <span className="inline-flex items-center gap-1 font-mono text-[12px] tabular-nums text-ink-muted">
                          <Clock size={12} strokeWidth={1.5} />
                          Tối thiểu {svc.minDurationHours}h
                        </span>
                      </div>

                      <h3 className="text-[17px] leading-[1.35] font-medium text-ink">
                        {svc.name}
                      </h3>

                      {svc.description && (
                        <p className="line-clamp-2 text-[14px] leading-[1.55] text-ink-secondary">
                          {svc.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-hairline pt-4">
                      <span className="font-mono text-[16px] font-medium tabular-nums text-accent-ink">
                        {formatVnd(svc.unitPrice)}
                        <span className="text-[12px] font-normal text-ink-muted">
                          /{UNIT_TYPE_LABELS[svc.unitType] || svc.unitType}
                        </span>
                      </span>
                      <StatusDot status="APPROVED" label="Đang cung cấp" />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Section 3: Varied editorial photo gallery + Clinical Safety Standards */}
        <section id="an-toan" className="scroll-mt-20 space-y-8">
          <div className="max-w-[38rem] space-y-2">
            <h2 className="text-[26px] leading-[1.18] font-medium tracking-[-0.02em] text-ink md:text-[32px]">
              An tâm từ kiểm duyệt chứng chỉ đến từng lần đo sinh hiệu
            </h2>
            <p className="text-[15px] leading-[1.6] text-ink-secondary">
              Mọi thành viên từ người cao tuổi, bệnh nhân hậu phẫu đến trẻ nhỏ đều được theo dõi
              trong không gian quen thuộc của gia đình.
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <figure className="overflow-hidden rounded-[16px] border border-hairline bg-surface lg:col-span-7 flex flex-col">
              <div className="aspect-[16/10] w-full overflow-hidden lg:flex-1">
                <img
                  src="/img/home-doctor-checkup.webp"
                  alt="Bác sĩ và điều dưỡng thăm khám sức khỏe tại nhà cùng người thân gia đình"
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </div>
              <figcaption className="border-t border-hairline px-5 py-3.5 text-[13px] text-ink-secondary">
                Thăm khám và theo dõi sức khỏe tại nhà — phối hợp chặt chẽ cùng gia đình
              </figcaption>
            </figure>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
              <figure className="overflow-hidden rounded-[16px] border border-hairline bg-surface">
                <div className="aspect-[16/9] w-full overflow-hidden">
                  <img
                    src="/img/bedside-daily-care.webp"
                    alt="Điều dưỡng hỗ trợ dinh dưỡng và chăm sóc sinh hoạt tại giường cho người cao tuổi"
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
                <figcaption className="border-t border-hairline px-4 py-3 text-[13px] text-ink-secondary">
                  Chăm sóc dinh dưỡng và hỗ trợ sinh hoạt tận tâm tại nhà
                </figcaption>
              </figure>

              <figure className="overflow-hidden rounded-[16px] border border-hairline bg-surface">
                <div className="aspect-[16/9] w-full overflow-hidden">
                  <img
                    src="/img/palliative-hand-care.webp"
                    alt="Điều dưỡng nắm tay động viên và chăm sóc giảm nhẹ cho bệnh nhân tại nhà"
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
                <figcaption className="border-t border-hairline px-4 py-3 text-[13px] text-ink-secondary">
                  Đồng hành nhẹ nhàng, chăm sóc tinh thần cho bệnh nhân và gia đình
                </figcaption>
              </figure>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {SAFETY_PILLARS.map((pillar) => (
              <div
                key={pillar.title}
                className="rounded-[16px] border border-hairline bg-surface p-5 space-y-2.5"
              >
                <pillar.icon size={18} strokeWidth={1.5} className="text-accent" />
                <h3 className="text-[15px] font-medium text-ink">{pillar.title}</h3>
                <p className="text-[14px] leading-[1.55] text-ink-secondary">
                  {pillar.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 4: Approved Caregivers Preview (informational only) */}
        {caregivers.length > 0 && (
          <section id="doi-ngu" className="scroll-mt-20 space-y-6">
            <div>
              <h2 className="text-[24px] leading-[1.2] font-medium tracking-[-0.015em] text-ink md:text-[28px]">
                Nhân viên đã được duyệt hồ sơ
              </h2>
              <p className="mt-1 text-[14px] text-ink-secondary">
                Hồ sơ chuyên môn công khai sau khi quản trị viên xác minh chứng chỉ
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {caregivers.map((cg) => (
                <div
                  key={cg.id}
                  className="rounded-[16px] border border-hairline bg-surface p-5 space-y-3 transition-[border-color,background-color] duration-150 ease-standard hover:border-accent-border hover:bg-page"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[16px] font-medium text-ink">
                        {SPECIALTY_LABELS[cg.major]} · {cg.department}
                      </p>
                      <p className="mt-0.5 text-[13px] text-ink-muted">{cg.baseAddress}</p>
                    </div>
                    <StatusDot status={cg.status} />
                  </div>

                  <p className="line-clamp-2 text-[14px] text-ink-secondary">
                    {cg.skillsDescription}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 text-[13px] text-ink-secondary">
                    <span className="font-mono tabular-nums">
                      {cg.experienceYears} năm kinh nghiệm
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Star size={14} strokeWidth={1.5} className="text-accent" />
                      {cg.ratingCount > 0 ? `${cg.ratingAvg.toFixed(1)} (${cg.ratingCount})` : 'Mới'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Section 5: Guest CTA with home-nursing-care.webp accent photo */}
        {!user && (
          <section className="grid overflow-hidden rounded-[16px] border border-accent-border bg-accent-soft/75 lg:grid-cols-12">
            <div className="flex flex-col justify-center space-y-4 p-6 sm:p-8 lg:col-span-7">
              <h2 className="text-[22px] leading-[1.2] font-medium tracking-[-0.015em] text-ink sm:text-[26px]">
                Tạo hồ sơ chăm sóc gia đình hoặc tham gia đội ngũ điều dưỡng
              </h2>
              <p className="max-w-[32rem] text-[14px] leading-[1.6] text-ink-secondary">
                Lưu sẵn thông tin bệnh nền của người thân để đặt lịch nhanh chóng, hoặc nộp chứng
                chỉ hành nghề để bắt đầu nhận ca chăm sóc.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/register"
                  className="group inline-flex h-11 items-center gap-2 rounded-[10px] bg-accent px-5 text-[14px] font-medium text-white transition-[background-color,transform] duration-150 ease-standard hover:bg-accent-hover active:scale-[0.98]"
                >
                  <span>Đăng ký tài khoản</span>
                  <ArrowRight
                    size={15}
                    strokeWidth={1.5}
                    className="transition-transform duration-150 ease-standard group-hover:translate-x-0.5"
                  />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex h-11 items-center rounded-[10px] border border-accent-border bg-page px-4 text-[14px] font-medium text-accent-ink transition-colors duration-150 hover:bg-surface"
                >
                  Đăng nhập
                </Link>
              </div>
            </div>

            <div className="aspect-[16/10] w-full overflow-hidden lg:col-span-5 lg:aspect-auto">
              <img
                src="/img/home-nursing-care.webp"
                alt="Nhân viên y tế chăm sóc và kiểm tra sức khỏe trực tiếp tại nhà cho bệnh nhân"
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
