import {
  BriefcaseMedical,
  CalendarClock,
  LogOut,
  ShieldCheck,
  UserCircle2,
  WalletCards,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { profileApi } from '../api/profile.api';
import { schedulesApi } from '../api/schedules.api';
import { BrandMark } from '../components/BrandMark';
import { StatusDot } from '../components/StatusDot';
import { useAuth } from '../contexts/AuthContext';

const CAREGIVER_LINKS = [
  { to: '/caregiver/bookings', label: 'Ca rảnh & Nhận ca', icon: CalendarClock },
  { to: '/caregiver/profile', label: 'Hồ sơ nghề', icon: BriefcaseMedical },
  { to: '/caregiver/ekyc', label: 'Xác minh eKYC', icon: ShieldCheck },
  { to: '/caregiver/wallet', label: 'Thu nhập & Ví', icon: WalletCards },
];

interface ShiftReadiness {
  status: string;
  label: string;
  meta: string;
}

export interface CaregiverShellContext {
  refreshReadiness: () => void;
}

export function CaregiverShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [readiness, setReadiness] = useState<ShiftReadiness>({
    status: 'INACTIVE',
    label: 'Đang kiểm tra trạng thái',
    meta: '',
  });

  const refreshReadiness = useCallback(() => {
    let active = true;
    const nowIso = new Date().toISOString();

    Promise.allSettled([
      profileApi.getMyCaregiverProfile(),
      schedulesApi.listMine({ from: nowIso }),
    ]).then(([profileRes, schedulesRes]) => {
      if (!active) return;

      if (profileRes.status === 'rejected') {
        setReadiness({
          status: 'PENDING',
          label: 'Chưa tạo hồ sơ nghề',
          meta: 'Hoàn tất hồ sơ để nhận ca',
        });
        return;
      }

      const profile = profileRes.value;
      const availableCount =
        schedulesRes.status === 'fulfilled'
          ? schedulesRes.value.items.filter((slot) => slot.status === 'AVAILABLE').length
          : 0;

      if (profile.status === 'APPROVED') {
        if (availableCount > 0) {
          setReadiness({
            status: 'AVAILABLE',
            label: 'Sẵn sàng nhận ca',
            meta: `${availableCount} ca trống`,
          });
        } else {
          setReadiness({
            status: 'PENDING',
            label: 'Chưa khai ca rảnh',
            meta: '0 ca trống',
          });
        }
        return;
      }

      if (profile.status === 'PENDING') {
        setReadiness({
          status: 'PENDING',
          label: 'Hồ sơ chờ duyệt',
          meta: `${availableCount} ca trống`,
        });
        return;
      }

      setReadiness({
        status: 'SUSPENDED',
        label: 'Hồ sơ tạm dừng',
        meta: profile.status,
      });
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return refreshReadiness();
  }, [refreshReadiness]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface md:flex-row">
      <aside className="hidden border-r border-hairline bg-page md:flex md:w-[248px] md:shrink-0 md:flex-col">
        <div className="flex h-16 items-center justify-between border-b border-hairline px-5">
          <Link to="/caregiver/bookings" className="inline-flex items-center">
            <BrandMark />
          </Link>
        </div>

        <div className="flex flex-1 flex-col justify-between p-4">
          <div className="space-y-6">
            <div className="rounded-[12px] border border-hairline bg-surface px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <StatusDot status={readiness.status} label={readiness.label} />
              </div>
              {readiness.meta && (
                <p className="mt-1 pl-4 font-mono text-[11px] tabular-nums text-ink-muted">
                  {readiness.meta}
                </p>
              )}
            </div>

            <div>
              <p className="mb-2 px-3 text-[12px] text-ink-muted">Điều phối ca trực</p>
              <nav className="flex flex-col gap-1" aria-label="Điều hướng nhân viên">
                {CAREGIVER_LINKS.map((item) => (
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
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>

            <div>
              <p className="mb-2 px-3 text-[12px] text-ink-muted">Cá nhân</p>
              <div className="flex flex-col gap-1">
                <NavLink
                  to="/caregiver/account"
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
                {user?.fullName || 'Nhân viên chăm sóc'}
              </div>
              <div className="truncate text-[12px] text-ink-muted">{user?.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex h-9 w-full items-center gap-2.5 rounded-[8px] px-3 text-[13px] font-medium text-ink-secondary transition-colors duration-150 hover:bg-surface hover:text-ink"
            >
              <LogOut size={16} strokeWidth={1.5} className="shrink-0" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-hairline bg-page px-4 md:hidden">
        <Link to="/caregiver/bookings" className="inline-flex items-center gap-2.5">
          <BrandMark />
        </Link>
        <div className="flex items-center gap-2">
          <StatusDot status={readiness.status} label={readiness.label} />
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Đăng xuất"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-hairline text-ink-secondary"
          >
            <LogOut size={15} strokeWidth={1.5} />
          </button>
        </div>
      </header>

      <main className="min-w-0 flex-1 px-4 pt-6 pb-24 sm:px-6 md:px-8 md:py-8">
        <div className="mx-auto max-w-[1320px]">
          <Outlet context={{ refreshReadiness } satisfies CaregiverShellContext} />
        </div>
      </main>

      <nav
        aria-label="Điều hướng nhân viên di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-page/95 pb-safe backdrop-blur-xs md:hidden"
      >
        <div className="grid grid-cols-4 gap-1 px-2 pt-2">
          {CAREGIVER_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-[10px] px-1 py-1 text-[11px] font-medium transition-colors duration-150 ${
                  isActive ? 'bg-accent-soft text-accent-ink' : 'text-ink-muted'
                }`
              }
            >
              <item.icon size={17} strokeWidth={1.5} />
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
