import {
  ArrowLeft,
  ClipboardCheck,
  LogOut,
  Package,
  ShieldCheck,
  UserCircle2,
  Users,
  WalletCards,
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../contexts/AuthContext';

const ADMIN_LINKS = [
  { to: '/admin/caregivers', label: 'Duyệt nhân viên', icon: ClipboardCheck },
  { to: '/admin/ekyc', label: 'Duyệt eKYC', icon: ShieldCheck },
  { to: '/admin/services', label: 'Dịch vụ & ưu đãi', icon: Package },
  { to: '/admin/users', label: 'Tài khoản', icon: Users },
  { to: '/admin/wallet', label: 'Ví nền tảng', icon: WalletCards },
];

export function AdminShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col md:flex-row">
      <aside className="hidden md:flex md:w-[248px] md:shrink-0 md:flex-col border-r border-hairline bg-page">
        <div className="flex h-16 items-center px-5 border-b border-hairline">
          <Link to="/">
            <BrandMark />
          </Link>
        </div>

        <div className="flex flex-1 flex-col justify-between p-4">
          <div className="space-y-6">
            <div>
              <p className="mb-2 px-3 text-[12px] text-ink-muted">Quản trị hệ thống</p>
              <nav className="flex flex-col gap-1" aria-label="Điều hướng quản trị">
                {ADMIN_LINKS.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[14px] font-medium transition-colors duration-150 ease-standard ${
                        isActive
                          ? 'bg-accent-soft text-accent-ink'
                          : 'text-ink-secondary hover:bg-surface hover:text-ink'
                      }`
                    }
                  >
                    <item.icon size={16} strokeWidth={1.5} className="shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>

            <div>
              <p className="mb-2 px-3 text-[12px] text-ink-muted">Lối tắt</p>
              <div className="flex flex-col gap-1">
                <Link
                  to="/"
                  className="flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[14px] text-ink-secondary transition-colors duration-150 hover:bg-surface hover:text-ink"
                >
                  <ArrowLeft size={16} strokeWidth={1.5} className="shrink-0" />
                  <span>Trang dịch vụ</span>
                </Link>
                <Link
                  to="/account"
                  className="flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[14px] text-ink-secondary transition-colors duration-150 hover:bg-surface hover:text-ink"
                >
                  <UserCircle2 size={16} strokeWidth={1.5} className="shrink-0" />
                  <span>Tài khoản cá nhân</span>
                </Link>
              </div>
            </div>
          </div>

          <div className="border-t border-hairline pt-4">
            <div className="mb-3 px-3">
              <div className="truncate text-[13px] font-medium text-ink">
                {user?.fullName || 'Quản trị viên'}
              </div>
              <div className="truncate text-[12px] text-ink-muted">{user?.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex h-9 w-full items-center gap-2.5 rounded-[8px] px-3 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface hover:text-ink"
            >
              <LogOut size={16} strokeWidth={1.5} />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-hairline bg-page px-4 md:hidden">
        <Link to="/">
          <BrandMark />
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-hairline px-3 text-[13px] font-medium text-ink-secondary"
        >
          <LogOut size={15} strokeWidth={1.5} />
          <span>Đăng xuất</span>
        </button>
      </header>

      <main className="min-w-0 flex-1 px-4 pt-6 pb-24 sm:px-6 md:px-8 md:py-8">
        <div className="mx-auto max-w-[1200px]">
          <Outlet />
        </div>
      </main>

      <nav
        aria-label="Điều hướng quản trị di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-page/95 backdrop-blur-xs pb-safe md:hidden"
      >
        <div className="grid grid-cols-6 gap-1 px-2 pt-2">
          {ADMIN_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-[10px] px-1 py-1 text-[11px] font-medium ${
                  isActive ? 'bg-accent-soft text-accent-ink' : 'text-ink-muted'
                }`
              }
            >
              <item.icon size={17} strokeWidth={1.5} />
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
          <Link
            to="/"
            className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-[10px] px-1 py-1 text-[11px] font-medium text-ink-muted"
          >
            <ArrowLeft size={17} strokeWidth={1.5} />
            <span>Trang chủ</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}
