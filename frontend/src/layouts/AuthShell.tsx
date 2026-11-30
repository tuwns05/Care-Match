import { ArrowLeft } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';

export function AuthShell() {
  const { pathname } = useLocation();
  const isRegister = pathname.startsWith('/register');

  return (
    <div className="grid min-h-[100svh] bg-page text-ink lg:grid-cols-12">
      {/* Left calm editorial brand panel (desktop only) */}
      <aside className="hidden lg:col-span-5 lg:flex lg:flex-col lg:justify-between border-r border-hairline bg-surface p-10 xl:p-12">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex">
            <BrandMark size="md" showSubtitle />
          </Link>
        </div>

        <div className="my-auto space-y-6 py-8">
          <div className="overflow-hidden rounded-[16px] border border-hairline bg-page">
            <img
              src={isRegister ? '/img/vital-signs-check.webp' : '/img/elderly-home-care.webp'}
              alt="Chăm sóc sức khỏe tại nhà cùng điều dưỡng Health-Care"
              className="aspect-[16/10] w-full object-cover"
            />
          </div>

          <div className="space-y-2">
            <h2 className="text-[22px] leading-[1.25] font-medium tracking-[-0.015em] text-ink">
              {isRegister
                ? 'Kết nối chăm sóc y tế đúng chuyên môn tại nhà'
                : 'Theo dõi hồ sơ chăm sóc gia đình ở một nơi duy nhất'}
            </h2>
            <p className="text-[14px] leading-[1.6] text-ink-secondary">
              {isRegister
                ? 'Tạo tài khoản gia đình để quản lý hồ sơ người thân, hoặc đăng ký điều dưỡng để nộp chứng chỉ hành nghề.'
                : 'Đăng nhập để quản lý hồ sơ người được chăm sóc, chứng chỉ hành nghề và các gói dịch vụ của bạn.'}
            </p>
          </div>
        </div>

        <p className="font-mono text-[12px] tabular-nums text-ink-muted">© 2026 Health-Care</p>
      </aside>

      {/* Right standalone auth column (desktop & mobile) */}
      <div className="flex min-h-[100svh] flex-col bg-page lg:col-span-7">
        <div className="flex items-center justify-between px-4 py-4 sm:px-6 lg:px-10 lg:pt-8">
          <Link
            to="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-[8px] px-2.5 text-[14px] text-ink-secondary transition-colors duration-150 hover:bg-surface hover:text-ink"
          >
            <ArrowLeft size={16} strokeWidth={1.5} />
            <span>Trang chủ</span>
          </Link>

          <Link to="/" className="inline-flex lg:hidden">
            <BrandMark size="sm" />
          </Link>
        </div>

        <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center px-4 pb-10 pt-2 sm:px-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
