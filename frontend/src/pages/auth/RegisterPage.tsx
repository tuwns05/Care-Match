import { Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import { getRoleHomePath } from '../../types';

export function RegisterPage() {
  const { register, login } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState<'CUSTOMER' | 'CAREGIVER'>('CUSTOMER');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register({
        role,
        fullName: fullName.trim() || undefined,
        email: email.trim(),
        phone: phone.trim(),
        password,
      });
      await login({ emailOrPhone: email.trim(), password });
      navigate(role === 'CAREGIVER' ? '/caregiver/ekyc' : getRoleHomePath(role), { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.details.length > 0) {
        setError(err.details.map((d) => d.message).join('. '));
      } else {
        setError(err instanceof Error ? err.message : 'Đăng ký không thành công');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-page-enter w-full space-y-5">
      <div className="space-y-1.5">
        <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
          Đăng ký tài khoản
        </h1>
        <p className="text-[14px] text-ink-secondary">
          Chọn vai trò phù hợp để bắt đầu sử dụng Health-Care
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-[10px] border border-hairline bg-surface p-1">
        <button
          type="button"
          onClick={() => setRole('CUSTOMER')}
          className={`h-10 rounded-[8px] text-[14px] font-medium transition-colors duration-150 ${
            role === 'CUSTOMER'
              ? 'border border-accent-border bg-accent-soft text-accent-ink'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          Khách hàng
        </button>
        <button
          type="button"
          onClick={() => setRole('CAREGIVER')}
          className={`h-10 rounded-[8px] text-[14px] font-medium transition-colors duration-150 ${
            role === 'CAREGIVER'
              ? 'border border-accent-border bg-accent-soft text-accent-ink'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          Nhân viên chăm sóc
        </button>
      </div>

      {role === 'CAREGIVER' && (
        <p className="rounded-[10px] border border-hairline bg-surface px-3.5 py-2.5 text-[13px] leading-5 text-ink-secondary">
          Sau khi tạo tài khoản, bạn cần xác minh danh tính (eKYC). Riêng nhân viên y tế cần bổ
          sung chứng chỉ hành nghề để duyệt
        </p>
      )}

      {error && (
        <div className="rounded-[10px] border border-status-err/25 bg-status-err/5 px-3.5 py-2.5 text-[14px] text-status-err">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="fullName" className="block text-[13px] font-medium text-ink">
            Họ và tên
          </label>
          <input
            id="fullName"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nguyễn Văn An"
            className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[15px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-page"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-[13px] font-medium text-ink">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ten@example.com"
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[15px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-page"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="phone" className="block text-[13px] font-medium text-ink">
              Số điện thoại
            </label>
            <input
              id="phone"
              type="tel"
              required
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0901234567"
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 font-mono text-[15px] tabular-nums text-ink placeholder:font-sans placeholder:text-ink-muted focus:border-accent focus:bg-page"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="password" className="block text-[13px] font-medium text-ink">
            Mật khẩu (tối thiểu 8 ký tự)
          </label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu"
              className="h-11 w-full rounded-[10px] border border-hairline-strong bg-surface pl-3.5 pr-11 text-[15px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-page"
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
          {submitting
            ? 'Đang tạo tài khoản'
            : role === 'CAREGIVER'
              ? 'Đăng ký nhân viên chăm sóc'
              : 'Đăng ký khách hàng'}
        </button>
      </form>

      <div className="border-t border-hairline pt-5 text-[14px] text-ink-secondary">
        Đã có tài khoản?{' '}
        <Link to="/login" className="font-medium text-accent-ink hover:underline">
          Đăng nhập
        </Link>
      </div>
    </div>
  );
}
