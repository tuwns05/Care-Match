import { ArrowUp, ArrowUpRight, Mail, MapPin, Phone, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { BrandMark } from './BrandMark';

const WATERMARK_LETTERS = 'Health Care'.split('');

const EXPLORE_LINKS = [
  { href: '/#quy-trinh', label: 'Quy trình chăm sóc' },
  { href: '/#dich-vu', label: 'Dịch vụ tiêu biểu' },
  { href: '/#an-toan', label: 'Tiêu chuẩn an toàn' },
  { href: '/#doi-ngu', label: 'Đội ngũ điều dưỡng' },
];

const GUEST_ACCOUNT_LINKS = [
  { to: '/login', label: 'Đăng nhập' },
  { to: '/register', label: 'Đăng ký tài khoản' },
];

const USER_ACCOUNT_LINKS = [
  { to: '/booking', label: 'Đặt lịch chăm sóc' },
  { to: '/account', label: 'Tài khoản cá nhân' },
];

export function SiteFooter() {
  const { user } = useAuth();
  const footerRef = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = footerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer
      ref={footerRef}
      className={`relative overflow-hidden border-t border-hairline bg-surface md:pb-0 ${
        user ? 'pb-16' : 'pb-0'
      }`}
    >
      <div className="relative z-10 mx-auto max-w-[1280px] px-4 pt-12 pb-6 sm:px-6 md:pt-16 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
          {/* Col 1: Brand & Emergency notice */}
          <div
            data-visible={visible}
            style={{ '--reveal-delay': '0ms' } as React.CSSProperties}
            className="footer-reveal space-y-4 lg:col-span-5"
          >
            <Link to="/" className="inline-flex">
              <BrandMark size="lg" showSubtitle />
            </Link>
            <p className="max-w-[340px] text-[14px] leading-[1.6] text-ink-secondary">
              Nền tảng đặt lịch và điều phối điều dưỡng, kỹ thuật viên chăm sóc y tế tại nhà có thẩm
              định chứng chỉ hành nghề.
            </p>
            <div className="inline-flex items-start gap-2.5 rounded-[10px] border border-hairline bg-page px-3.5 py-2.5 text-[13px] text-ink-secondary">
              <ShieldAlert
                size={16}
                strokeWidth={1.5}
                className="mt-0.5 shrink-0 text-status-err"
              />
              <span>
                Trường hợp có dấu hiệu cấp cứu nguy kịch, vui lòng gọi ngay{' '}
                <strong className="font-mono font-medium tabular-nums text-ink">115</strong>
              </span>
            </div>
          </div>

          {/* Col 2: Explore */}
          <div
            data-visible={visible}
            style={{ '--reveal-delay': '70ms' } as React.CSSProperties}
            className="footer-reveal space-y-3.5 lg:col-span-2"
          >
            <h3 className="text-[13px] font-medium text-ink">Khám phá</h3>
            <ul className="space-y-2.5 text-[14px] text-ink-secondary">
              {EXPLORE_LINKS.map((item) => (
                <li key={item.label}>
                  <a
                    href={item.href}
                    className="footer-link group transition-colors duration-150 hover:text-accent-ink"
                  >
                    <span>{item.label}</span>
                    <ArrowUpRight
                      size={13}
                      strokeWidth={1.5}
                      className="opacity-0 -translate-x-1 transition-[opacity,transform] duration-150 ease-standard group-hover:opacity-100 group-hover:translate-x-0"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3: Account */}
          <div
            data-visible={visible}
            style={{ '--reveal-delay': '130ms' } as React.CSSProperties}
            className="footer-reveal space-y-3.5 lg:col-span-2"
          >
            <h3 className="text-[13px] font-medium text-ink">Tài khoản</h3>
            <ul className="space-y-2.5 text-[14px] text-ink-secondary">
              {(user ? USER_ACCOUNT_LINKS : GUEST_ACCOUNT_LINKS).map((item) => (
                <li key={item.label}>
                  <Link
                    to={item.to}
                    className="footer-link group transition-colors duration-150 hover:text-accent-ink"
                  >
                    <span>{item.label}</span>
                    <ArrowUpRight
                      size={13}
                      strokeWidth={1.5}
                      className="opacity-0 -translate-x-1 transition-[opacity,transform] duration-150 ease-standard group-hover:opacity-100 group-hover:translate-x-0"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 4: Contact & Back to top */}
          <div
            data-visible={visible}
            style={{ '--reveal-delay': '190ms' } as React.CSSProperties}
            className="footer-reveal space-y-3.5 lg:col-span-3"
          >
            <h3 className="text-[13px] font-medium text-ink">Liên hệ hỗ trợ</h3>
            <ul className="space-y-2.5 text-[14px] text-ink-secondary">
              <li className="flex items-center gap-2.5">
                <Phone size={15} strokeWidth={1.5} className="shrink-0 text-ink-muted" />
                <span className="font-mono text-[13px] tabular-nums">1900 636 815</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail size={15} strokeWidth={1.5} className="shrink-0 text-ink-muted" />
                <span>hotro@healthcare.vn</span>
              </li>
              <li className="flex items-start gap-2.5">
                <MapPin size={15} strokeWidth={1.5} className="mt-0.5 shrink-0 text-ink-muted" />
                <span>TP. Hồ Chí Minh · Hỗ trợ 07:00 – 21:00 hằng ngày</span>
              </li>
            </ul>

            <button
              type="button"
              onClick={scrollToTop}
              className="group mt-2 inline-flex h-9 items-center gap-2 rounded-[8px] border border-hairline bg-page px-3 text-[13px] font-medium text-ink-secondary transition-colors duration-150 ease-standard hover:border-accent-border hover:text-accent-ink active:scale-[0.98]"
            >
              <ArrowUp
                size={14}
                strokeWidth={1.5}
                className="transition-transform duration-150 ease-standard group-hover:-translate-y-0.5"
              />
              <span>Lên đầu trang</span>
            </button>
          </div>
        </div>

        {/* Legal & status row */}
        <div
          data-visible={visible}
          style={{ '--reveal-delay': '220ms' } as React.CSSProperties}
          className="footer-reveal mt-10 flex flex-col gap-3 border-t border-hairline pt-6 text-[13px] text-ink-muted sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="font-mono text-[12px] tabular-nums">© 2026 Health-Care</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-status-ok" />
              <span>Bảo mật thông tin y tế</span>
            </span>
            <span>Điều khoản sử dụng</span>
            <span>Chính sách bảo mật</span>
          </div>
        </div>
      </div>

      {/* Giant architectural faded "Health Care" wordmark at the very bottom */}
      <div
        aria-hidden="true"
        data-visible={visible}
        className="footer-wordmark relative mx-auto w-full max-w-[1440px] overflow-hidden px-2 pt-2 select-none"
      >
        <div className="flex items-end justify-center whitespace-nowrap text-center text-[15.5vw] leading-[0.84] font-semibold tracking-[-0.04em] text-accent/[0.11] sm:text-[14vw] lg:text-[176px]">
          {WATERMARK_LETTERS.map((char, idx) =>
            char === ' ' ? (
              <span key={idx} className="w-[0.26em]" />
            ) : (
              <span
                key={idx}
                className="inline-block transition-[transform,color] duration-250 ease-standard hover:-translate-y-1.5 hover:text-accent/[0.22]"
              >
                {char}
              </span>
            ),
          )}
        </div>
      </div>
    </footer>
  );
}
