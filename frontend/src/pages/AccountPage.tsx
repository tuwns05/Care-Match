import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../api/auth.api';
import { ekycApi } from '../api/ekyc.api';
import { StatusDot } from '../components/StatusDot';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_LABELS, type EkycVerification } from '../types';

export function AccountPage() {
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const [ekyc, setEkyc] = useState<EkycVerification | null>(null);

  useEffect(() => {
    if (user?.role !== 'CAREGIVER') return;
    let active = true;
    ekycApi
      .getMe()
      .then((res) => {
        if (active) setEkyc(res);
      })
      .catch(() => {
        // Ignore transient fetch errors so account form remains usable
      });
    return () => {
      active = false;
    };
  }, [user?.role]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    setSavingProfile(true);
    try {
      await authApi.updateMe({
        fullName: fullName.trim() || undefined,
        phone: phone.trim() || undefined,
        avatarUrl: avatarUrl.trim() || undefined,
      });
      await refreshUser();
      setProfileMsg('Đã lưu thông tin cá nhân');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Không thể cập nhật thông tin');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdErr(null);
    setSavingPwd(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwdMsg('Đã cập nhật mật khẩu mới');
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : 'Không thể đổi mật khẩu');
    } finally {
      setSavingPwd(false);
    }
  };

  if (!user) return null;

  return (
    <div className="animate-page-enter mx-auto max-w-[820px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Tài khoản cá nhân
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            {ROLE_LABELS[user.role]} · {user.email}
          </p>
        </div>
        <StatusDot status={user.status} />
      </div>

      {user.role === 'CAREGIVER' && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-hairline bg-page p-5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-[16px] font-medium text-ink">Xác minh danh tính (eKYC)</h2>
              {ekyc?.status === 'VERIFIED' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[13px] font-medium text-emerald-700">
                  <CheckCircle2 size={15} strokeWidth={2} />
                  <span>Đã eKYC</span>
                </span>
              ) : (
                <StatusDot status={ekyc?.status ?? 'UNVERIFIED'} />
              )}
            </div>
            <p className="text-[13px] text-ink-secondary">
              {ekyc?.status === 'VERIFIED'
                ? 'Đã hoàn tất xác minh danh tính.'
                : ekyc?.status === 'PENDING'
                  ? 'Đang chờ quản trị viên duyệt.'
                  : ekyc?.status === 'REJECTED'
                    ? ekyc.failureReason || 'Hồ sơ chưa đạt, vui lòng thực hiện lại'
                    : 'Xác minh CCCD và khuôn mặt'}
            </p>
          </div>
          <Link
            to="/ekyc"
            className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-accent px-4 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover"
          >
            <ShieldCheck size={16} strokeWidth={1.5} />
            <span>Xác minh danh tính / eKYC</span>
          </Link>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-12">
        <form
          onSubmit={handleSaveProfile}
          className="rounded-[16px] border border-hairline bg-page p-6 space-y-4 md:col-span-7"
        >
          <h2 className="text-[17px] font-medium text-ink">Thông tin chung</h2>

          {profileMsg && (
            <div className="rounded-[10px] border border-accent-border bg-accent-soft px-3.5 py-2 text-[13px] text-accent-ink">
              {profileMsg}
            </div>
          )}
          {profileErr && (
            <div className="rounded-[10px] border border-status-err/25 bg-status-err/5 px-3.5 py-2 text-[13px] text-status-err">
              {profileErr}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="acc-name" className="block text-[13px] font-medium text-ink">
              Họ và tên
            </label>
            <input
              id="acc-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[15px] text-ink focus:border-accent focus:bg-page"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="acc-phone" className="block text-[13px] font-medium text-ink">
              Số điện thoại
            </label>
            <input
              id="acc-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 font-mono text-[15px] tabular-nums text-ink focus:border-accent focus:bg-page"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="acc-avatar" className="block text-[13px] font-medium text-ink">
              Đường dẫn ảnh đại diện
            </label>
            <input
              id="acc-avatar"
              type="url"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://..."
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[14px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-page"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex h-11 items-center rounded-[10px] bg-accent px-5 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
          >
            {savingProfile ? 'Đang lưu' : 'Lưu thay đổi'}
          </button>
        </form>

        <form
          onSubmit={handleChangePassword}
          className="rounded-[16px] border border-hairline bg-surface p-6 space-y-4 md:col-span-5"
        >
          <h2 className="text-[17px] font-medium text-ink">Đổi mật khẩu</h2>

          {pwdMsg && (
            <div className="rounded-[10px] border border-accent-border bg-accent-soft px-3.5 py-2 text-[13px] text-accent-ink">
              {pwdMsg}
            </div>
          )}
          {pwdErr && (
            <div className="rounded-[10px] border border-status-err/25 bg-status-err/5 px-3.5 py-2 text-[13px] text-status-err">
              {pwdErr}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="cur-pwd" className="block text-[13px] font-medium text-ink">
              Mật khẩu hiện tại
            </label>
            <input
              id="cur-pwd"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-page px-3.5 text-[15px] text-ink focus:border-accent"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-pwd" className="block text-[13px] font-medium text-ink">
              Mật khẩu mới (tối thiểu 8 ký tự)
            </label>
            <input
              id="new-pwd"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-page px-3.5 text-[15px] text-ink focus:border-accent"
            />
          </div>

          <button
            type="submit"
            disabled={savingPwd}
            className="inline-flex h-11 w-full items-center justify-center rounded-[10px] border border-hairline-strong bg-page px-4 text-[14px] font-medium text-ink transition-colors duration-150 hover:bg-surface-raised disabled:opacity-60"
          >
            {savingPwd ? 'Đang cập nhật' : 'Đổi mật khẩu'}
          </button>
        </form>
      </div>
    </div>
  );
}
