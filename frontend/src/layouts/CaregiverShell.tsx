import {
  BriefcaseMedical,
  CalendarClock,
  Lock,
  LogOut,
  UserCircle2,
  WalletCards,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ekycApi } from '../api/ekyc.api';
import { profileApi } from '../api/profile.api';
import { schedulesApi } from '../api/schedules.api';
import { BrandMark } from '../components/BrandMark';
import { StatusDot } from '../components/StatusDot';
import { useAuth } from '../contexts/AuthContext';
import { isMedicalSpecialty, type CaregiverProfile, type EkycStatus } from '../types';

const CAREGIVER_LINKS = [
  { to: '/caregiver/bookings', label: 'Ca rảnh & Nhận ca', icon: CalendarClock, gated: true },
  { to: '/caregiver/profile', label: 'Hồ sơ nghề', icon: BriefcaseMedical, gated: false },
  { to: '/caregiver/wallet', label: 'Thu nhập & Ví', icon: WalletCards, gated: true },
];

const GATED_PATHS = new Set(['/caregiver/bookings', '/caregiver/wallet']);

export interface CaregiverShellContext {
  refreshReadiness: () => void;
  ekycStatus: EkycStatus;
  profile: CaregiverProfile | null;
  canAccessWork: boolean;
}

interface OnboardingState {
  loading: boolean;
  ekycStatus: EkycStatus;
  profile: CaregiverProfile | null;
  canAccessWork: boolean;
  nextRequiredRoute: '/caregiver/profile' | null;
  badgeStatus: string;
  badgeLabel: string;
  badgeMeta: string;
}

function deriveOnboardingState(
  ekycStatus: EkycStatus,
  profile: CaregiverProfile | null,
  availableCount: number,
): OnboardingState {
  if (ekycStatus !== 'VERIFIED') {
    return {
      loading: false,
      ekycStatus,
      profile,
      canAccessWork: false,
      nextRequiredRoute: null,
      badgeStatus: ekycStatus === 'REJECTED' ? 'REJECTED' : 'PENDING',
      badgeLabel: ekycStatus === 'REJECTED' ? 'eKYC chưa đạt' : 'Cần xác minh eKYC',
      badgeMeta: '',
    };
  }

  if (!profile) {
    return {
      loading: false,
      ekycStatus,
      profile: null,
      canAccessWork: false,
      nextRequiredRoute: '/caregiver/profile',
      badgeStatus: 'PENDING',
      badgeLabel: 'Chọn danh mục chăm sóc',
      badgeMeta: 'Đã xong eKYC',
    };
  }

  const isMedical = isMedicalSpecialty(profile.major);

  // Regular caregivers only require verified eKYC + selected categories; medical staff also require CCHN approval.
  if (isMedical && profile.status !== 'APPROVED') {
    return {
      loading: false,
      ekycStatus,
      profile,
      canAccessWork: false,
      nextRequiredRoute: '/caregiver/profile',
      badgeStatus: profile.status === 'PENDING' ? 'PENDING' : 'SUSPENDED',
      badgeLabel: profile.status === 'PENDING' ? 'Chờ duyệt CCHN' : 'Hồ sơ tạm dừng',
      badgeMeta: 'Nhân viên y tế',
    };
  }

  if (availableCount > 0) {
    return {
      loading: false,
      ekycStatus,
      profile,
      canAccessWork: true,
      nextRequiredRoute: null,
      badgeStatus: 'AVAILABLE',
      badgeLabel: 'Sẵn sàng nhận ca',
      badgeMeta: `${availableCount} ca trống`,
    };
  }

  return {
    loading: false,
    ekycStatus,
    profile,
    canAccessWork: true,
    nextRequiredRoute: null,
    badgeStatus: 'PENDING',
    badgeLabel: 'Chưa khai ca rảnh',
    badgeMeta: '0 ca trống',
  };
}

export function CaregiverShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [state, setState] = useState<OnboardingState>({
    loading: true,
    ekycStatus: 'UNVERIFIED',
    profile: null,
    canAccessWork: false,
    nextRequiredRoute: null,
    badgeStatus: 'INACTIVE',
    badgeLabel: 'Đang kiểm tra trạng thái',
    badgeMeta: '',
  });

  const refreshReadiness = useCallback(() => {
    let active = true;
    const nowIso = new Date().toISOString();

    Promise.allSettled([
      ekycApi.getMe(),
      profileApi.getMyCaregiverProfile(),
      schedulesApi.listMine({ from: nowIso }),
    ]).then(([ekycRes, profileRes, schedulesRes]) => {
      if (!active) return;

      const ekycStatus: EkycStatus =
        ekycRes.status === 'fulfilled' ? ekycRes.value.status : 'UNVERIFIED';
      const profile: CaregiverProfile | null =
        profileRes.status === 'fulfilled' ? profileRes.value : null;
      const availableCount =
        schedulesRes.status === 'fulfilled'
          ? schedulesRes.value.items.filter((slot) => slot.status === 'AVAILABLE').length
          : 0;

      setState(deriveOnboardingState(ekycStatus, profile, availableCount));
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

  if (state.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface px-4">
        <p className="text-[14px] text-ink-muted">Đang kiểm tra trạng thái xác minh</p>
      </div>
    );
  }

  if (state.ekycStatus !== 'VERIFIED') {
    return <Navigate to="/ekyc" replace />;
  }

  if (
    !state.canAccessWork &&
    GATED_PATHS.has(location.pathname) &&
    state.nextRequiredRoute
  ) {
    return <Navigate to={state.nextRequiredRoute} replace />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface md:flex-row">
      <aside className="hidden border-r border-hairline bg-page md:sticky md:top-0 md:flex md:h-screen md:w-[248px] md:shrink-0 md:flex-col md:overflow-y-auto">
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-hairline px-5">
          <Link
            to={state.canAccessWork ? '/caregiver/bookings' : state.nextRequiredRoute || '/caregiver/profile'}
            className="inline-flex items-center"
          >
            <BrandMark />
          </Link>
        </div>

        <div className="flex flex-1 flex-col justify-between p-4">
          <div className="space-y-6">
            <div className="rounded-[12px] border border-hairline bg-surface px-3 py-2.5">
              <StatusDot status={state.badgeStatus} label={state.badgeLabel} />
              {state.badgeMeta && (
                <p className="mt-1 pl-4 font-mono text-[11px] tabular-nums text-ink-muted">
                  {state.badgeMeta}
                </p>
              )}
            </div>

            <div>
              <p className="mb-2 px-3 text-[12px] text-ink-muted">Điều phối ca trực</p>
              <nav className="flex flex-col gap-1" aria-label="Điều hướng nhân viên">
                {CAREGIVER_LINKS.map((item) => {
                  const locked = item.gated && !state.canAccessWork;
                  if (locked) {
                    return (
                      <span
                        key={item.to}
                        title="Hoàn tất xác minh để mở tính năng này"
                        className="flex h-9 cursor-not-allowed items-center justify-between gap-2 rounded-[8px] px-3 text-[14px] text-ink-muted opacity-70"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <item.icon size={16} strokeWidth={1.5} className="shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <Lock size={14} strokeWidth={1.5} className="shrink-0" />
                      </span>
                    );
                  }
                  return (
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
                  );
                })}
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
        <Link
          to={state.canAccessWork ? '/caregiver/bookings' : state.nextRequiredRoute || '/caregiver/profile'}
          className="inline-flex items-center gap-2.5"
        >
          <BrandMark />
        </Link>
        <div className="flex items-center gap-2">
          <StatusDot status={state.badgeStatus} label={state.badgeLabel} />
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
          {state.loading && GATED_PATHS.has(location.pathname) ? (
            <p className="py-12 text-[14px] text-ink-muted">Đang kiểm tra trạng thái xác minh</p>
          ) : (
            <Outlet
              context={
                {
                  refreshReadiness,
                  ekycStatus: state.ekycStatus,
                  profile: state.profile,
                  canAccessWork: state.canAccessWork,
                } satisfies CaregiverShellContext
              }
            />
          )}
        </div>
      </main>

      <nav
        aria-label="Điều hướng nhân viên di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-page/95 pb-safe backdrop-blur-xs md:hidden"
      >
        <div className="grid grid-cols-3 gap-1 px-2 pt-2">
          {CAREGIVER_LINKS.map((item) => {
            const locked = item.gated && !state.canAccessWork;
            if (locked) {
              return (
                <span
                  key={item.to}
                  className="flex min-h-[44px] cursor-not-allowed flex-col items-center justify-center gap-1 rounded-[10px] px-1 py-1 text-[11px] font-medium text-ink-muted opacity-50"
                >
                  <item.icon size={17} strokeWidth={1.5} />
                  <span className="truncate">{item.label}</span>
                </span>
              );
            }
            return (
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
            );
          })}
        </div>
      </nav>
    </div>
  );
}
