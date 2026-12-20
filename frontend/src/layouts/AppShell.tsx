import {
  BriefcaseMedical,
  CalendarCheck,
  CalendarPlus,
  HeartHandshake,
  Home,
  LayoutDashboard,
  LogOut,
  WalletCards,
  Menu,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { SiteFooter } from '../components/SiteFooter';
import { useAuth } from '../contexts/AuthContext';

interface RoleNavItem {
  to: string;
  label: string;
  icon: typeof Home;
  end?: boolean;
}

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const isFullBleedHome = location.pathname === '/';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const roleNavItems: RoleNavItem[] = [{ to: '/', label: 'Trang chủ', icon: Home, end: true }];

  if (user?.role === 'CUSTOMER') {
    roleNavItems.push(
      { to: '/booking', label: 'Đặt lịch', icon: CalendarPlus },
      { to: '/patients', label: 'Hồ sơ chăm sóc', icon: Users },
      { to: '/caregivers', label: 'Điều dưỡng', icon: HeartHandshake },
      { to: '/wallet', label: 'Ví tiền', icon: WalletCards },
    );
  }
  if (user?.role === 'CAREGIVER') {
    roleNavItems.push(
      { to: '/caregiver/bookings', label: 'Lịch khám', icon: CalendarCheck },
      { to: '/caregiver/profile', label: 'Hồ sơ nghề', icon: BriefcaseMedical },
      { to: '/wallet', label: 'Ví tiền', icon: WalletCards },
    );
  }
  if (user?.role === 'ADMIN') {
    roleNavItems.push({ to: '/admin/caregivers', label: 'Quản trị', icon: LayoutDashboard });
  }
  if (user) {
    roleNavItems.push({ to: '/account', label: 'Tài khoản', icon: UserCircle2 });
  }

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-page text-ink flex flex-col">
      {user && (
        <header
          className={`z-40 h-16 transition-[background-color,border-color] duration-200 ease-standard ${
            isFullBleedHome ? 'fixed inset-x-0 top-0' : 'sticky top-0'
          } ${
            isFullBleedHome && !scrolled && !menuOpen
              ? 'border-b border-transparent bg-page/75 backdrop-blur-xs'
              : 'border-b border-hairline bg-page/95 backdrop-blur-sm'
          }`}
        >
          <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-8">
              <Link to="/" className="inline-flex items-center">
                <BrandMark />
              </Link>

              <nav className="hidden md:flex items-center gap-1" aria-label="Điều hướng chính">
                {roleNavItems.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `inline-flex h-9 items-center gap-2 rounded-[8px] px-3 text-[14px] font-medium transition-colors duration-150 ease-standard ${
                        isActive
                          ? 'bg-accent-soft text-accent-ink'
                          : 'text-ink-secondary hover:bg-surface hover:text-ink'
                      }`
                    }
                  >
                    <item.icon size={16} strokeWidth={1.5} className="shrink-0 opacity-80" />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>

            <div className="hidden md:flex items-center gap-4">
              <span className="text-[13px] text-ink-secondary">
                {user.fullName || user.email}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-hairline bg-page px-3 text-[13px] font-medium text-ink-secondary transition-colors duration-150 ease-standard hover:bg-surface hover:text-ink active:scale-[0.98]"
              >
                <LogOut size={15} strokeWidth={1.5} />
                <span>Đăng xuất</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] text-ink-secondary transition-colors duration-150 hover:bg-surface md:hidden"
            >
              {menuOpen ? <X size={20} strokeWidth={1.5} /> : <Menu size={20} strokeWidth={1.5} />}
            </button>
          </div>

          {menuOpen && (
            <div className="border-b border-hairline bg-page px-4 py-4 md:hidden">
              <div className="flex flex-col gap-2">
                <div className="rounded-[10px] bg-surface px-3 py-2.5 text-[13px] text-ink-secondary">
                  <div className="font-medium text-ink">{user.fullName || 'Tài khoản'}</div>
                  <div className="text-ink-muted">{user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] border border-hairline bg-page px-4 text-[14px] font-medium text-ink-secondary"
                >
                  <LogOut size={16} strokeWidth={1.5} />
                  <span>Đăng xuất</span>
                </button>
              </div>
            </div>
          )}
        </header>
      )}

      {isFullBleedHome ? (
        <main className="w-full flex-1">
          <Outlet />
        </main>
      ) : (
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-6 pb-14 sm:px-6 md:pb-16 lg:px-8">
          <Outlet />
        </main>
      )}

      <SiteFooter />

      {user && (
        <nav
          aria-label="Điều hướng di động"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-page/95 backdrop-blur-xs pb-safe md:hidden"
        >
          <div
            className="grid gap-1 px-2 pt-2"
            style={{
              gridTemplateColumns: `repeat(${Math.min(roleNavItems.length, 4)}, minmax(0, 1fr))`,
            }}
          >
            {roleNavItems.slice(0, 4).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-[10px] px-2 py-1 text-[12px] font-medium transition-colors duration-150 ${
                    isActive ? 'bg-accent-soft text-accent-ink' : 'text-ink-muted'
                  }`
                }
              >
                <item.icon size={18} strokeWidth={1.5} />
                <span className="truncate">{item.label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
