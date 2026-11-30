import { Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login({ emailOrPhone, password });
      if (from) {
        navigate(from, { replace: true });
      } else if (user.role === 'ADMIN') {
        navigate('/admin/caregivers', { replace: true });
      } else if (user.role === 'CAREGIVER') {
        navigate('/caregiver/profile', { replace: true });
      } else {
        navigate('/patients', { replace: true });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Đăng nhập không thành công');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-page-enter w-full space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
          Đăng nhập
        </h1>
        <p className="text-[14px] text-ink-secondary">
          Truy cập hồ sơ chăm sóc hoặc quản lý lịch làm việc
        </p>
      </div>

      {error && (
        <div className="rounded-[10px] border border-status-err/25 bg-status-err/5 px-3.5 py-2.5 text-[14px] text-status-err">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="emailOrPhone" className="block text-[13px] font-medium text-ink">
            Email hoặc số điện thoại
          </label>
          <input
            id="emailOrPhone"
            type="text"
            required
            autoComplete="username"
            value={emailOrPhone}
            onChange={(e) => setEmailOrPhone(e.target.value)}
            placeholder="ten@example.com hoặc 0901234567"
            className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[15px] text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-accent focus:bg-page"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="password" className="block text-[13px] font-medium text-ink">
            Mật khẩu
          </label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu"
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface pl-3.5 pr-11 text-[15px] text-ink placeholder:text-ink-muted transition-colors duration-150 focus:border-accent focus:bg-page"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-ink-muted transition-colors duration-150 hover:text-ink"
            >
              {showPassword ? (
                <EyeOff size={16} strokeWidth={1.5} />
              ) : (
                <Eye size={16} strokeWidth={1.5} />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 inline-flex h-11 w-full items-center justify-center rounded-[10px] bg-accent px-4 text-[15px] font-medium text-white transition-[background-color,transform] duration-150 ease-standard hover:bg-accent-hover active:scale-[0.98] disabled:opacity-60"
        >
          {submitting ? 'Đang xác thực' : 'Đăng nhập'}
        </button>
      </form>

      <div className="border-t border-hairline pt-5 text-[14px] text-ink-secondary">
        Chưa có tài khoản?{' '}
        <Link to="/register" className="font-medium text-accent-ink hover:underline">
          Đăng ký mới
        </Link>
      </div>
    </div>
  );
}
