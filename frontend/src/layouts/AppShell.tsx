import {
  CalendarPlus,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCircle2,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { SiteFooter } from '../components/SiteFooter';
import { useAuth } from '../contexts/AuthContext';
import { getRoleHomePath } from '../types';

interface RoleNavItem {
  to: string;
  label: string;
  icon: typeof CalendarPlus;
  end?: boolean;
}

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const isFullBleedHome = location.pathname === '/';

  const roleNavItems: RoleNavItem[] = [];

  if (user?.role === 'CUSTOMER') {
    roleNavItems.push(
      { to: '/booking', label: 'Đặt lịch', icon: CalendarPlus },
      { to: '/bookings', label: 'Lịch đã đặt', icon: ClipboardList },
      { to: '/patients', label: 'Hồ sơ chăm sóc', icon: Users },
      { to: '/wallet', label: 'Ví tiền', icon: WalletCards },
    );
  }
  if (user?.role === 'ADMIN') {
    roleNavItems.push({ to: '/admin/caregivers', label: 'Quản trị', icon: LayoutDashboard });
  }

  const mobileNavItems: RoleNavItem[] = user
    ? [...roleNavItems, { to: '/account', label: 'Tài khoản', icon: UserCircle2 }]
    : roleNavItems;

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login');
  };

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col bg-page text-ink">
        <main className={isFullBleedHome ? 'w-full flex-1' : 'mx-auto w-full max-w-[1280px] flex-1 px-4 pt-6 pb-14 sm:px-6 md:pb-16 lg:px-8'}>
          <Outlet />
        </main>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface text-ink md:flex-row">
      <aside className="hidden border-r border-hairline bg-page md:sticky md:top-0 md:flex md:h-screen md:w-[248px] md:shrink-0 md:flex-col md:overflow-y-auto">
        <div className="flex h-16 shrink-0 items-center border-b border-hairline px-5">
          <Link to={getRoleHomePath(user.role)} className="inline-flex items-center">
            <BrandMark />
          </Link>
        </div>

        <div className="flex flex-1 flex-col justify-between p-4">
          <div className="space-y-6">
            <div>
              <p className="mb-2 px-3 text-[12px] text-ink-muted">Điều hướng</p>
              <nav className="flex flex-col gap-1" aria-label="Điều hướng chính">
                {roleNavItems.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[14px] font-medium transition-colors duration-150 ease-standard ${
                        isActive
                          ? 'bg-accent-soft text-accent-ink'
                          : 'text-ink-secondary hover:bg-surface hover:text-ink'
                      }`
                    }
                  >
                    <item.icon size={16} strokeWidth={1.5} className="shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>

            <div>
              <p className="mb-2 px-3 text-[12px] text-ink-muted">Cá nhân</p>
              <div className="flex flex-col gap-1">
                <NavLink
                  to="/account"
                  className={({ isActive }) =>
                    `flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[14px] transition-colors duration-150 ease-standard ${
                      isActive
                        ? 'bg-accent-soft font-medium text-accent-ink'
                        : 'text-ink-secondary hover:bg-surface hover:text-ink'
                    }`
                  }
                >
                  <UserCircle2 size={16} strokeWidth={1.5} className="shrink-0" />
                  <span>Tài khoản</span>
                </NavLink>
              </div>
            </div>
          </div>

          <div className="border-t border-hairline pt-4">
            <div className="mb-3 px-3">
              <div className="truncate text-[13px] font-medium text-ink">
                {user.fullName || 'Tài khoản'}
              </div>
              <div className="truncate text-[12px] text-ink-muted">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex h-9 w-full items-center gap-2.5 rounded-[8px] px-3 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface hover:text-ink active:scale-[0.98]"
            >
              <LogOut size={16} strokeWidth={1.5} className="shrink-0" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-hairline bg-page px-4 md:hidden">
        <Link to={getRoleHomePath(user.role)} className="inline-flex items-center">
          <BrandMark />
        </Link>
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
          className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] text-ink-secondary transition-colors duration-150 hover:bg-surface"
        >
          {menuOpen ? <X size={20} strokeWidth={1.5} /> : <Menu size={20} strokeWidth={1.5} />}
        </button>
      </header>

      {menuOpen && (
        <div className="sticky top-14 z-30 border-b border-hairline bg-page px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            <div className="rounded-[10px] bg-surface px-3 py-2.5 text-[13px] text-ink-secondary">
              <div className="font-medium text-ink">{user.fullName || 'Tài khoản'}</div>
              <div className="text-ink-muted">{user.email}</div>
            </div>
            <nav className="flex flex-col gap-1" aria-label="Điều hướng menu di động">
              {mobileNavItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex h-10 items-center gap-2.5 rounded-[8px] px-3 text-[14px] font-medium transition-colors duration-150 ${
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

      <div className="flex min-w-0 flex-1 flex-col">
        {isFullBleedHome ? (
          <main className="w-full flex-1 pb-20 md:pb-0">
            <Outlet />
          </main>
        ) : (
          <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-6 pb-24 sm:px-6 md:px-8 md:py-8">
            <Outlet />
          </main>
        )}
      </div>

      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-page/95 pb-safe backdrop-blur-xs md:hidden"
      >
        <div
          className="grid gap-1 px-2 pt-2"
          style={{
            gridTemplateColumns: `repeat(${Math.min(mobileNavItems.length, 4)}, minmax(0, 1fr))`,
          }}
        >
          {mobileNavItems.slice(0, 4).map((item) => (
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
    </div>
  );
}
