import { Lock, Unlock } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { authApi } from '../../api/auth.api';
import { StatusDot } from '../../components/StatusDot';
import { ROLE_LABELS, type Role, type User } from '../../types';

export function AdminUsersPage() {
  const [role, setRole] = useState<'' | Role>('');
  const [status, setStatus] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authApi.listUsers({
        role: role || undefined,
        status: status || undefined,
        page: 1,
        limit: 50,
      });
      setUsers(res.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách tài khoản');
    } finally {
      setLoading(false);
    }
  }, [role, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleLock = async (user: User) => {
    const nextStatus = user.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
    try {
      const updated = await authApi.updateUserStatus(user.id, {
        status: nextStatus,
        reason: nextStatus === 'LOCKED' ? 'Quản trị viên tạm khóa' : undefined,
      });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái tài khoản');
    }
  };

  return (
    <div className="animate-page-enter space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.02em] text-ink">
            Quản lý tài khoản
          </h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Lọc người dùng theo vai trò và khóa hoặc mở khóa quyền truy cập
          </p>
        </div>
        <span className="font-mono text-[13px] tabular-nums text-ink-muted">
          {users.length} tài khoản
        </span>
      </div>

      <div className="flex flex-wrap gap-3">
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as '' | Role)}
          className="h-10 rounded-[8px] border border-hairline-strong bg-page px-3 text-[13px] text-ink"
        >
          <option value="">Tất cả vai trò</option>
          <option value="CUSTOMER">Khách hàng</option>
          <option value="CAREGIVER">Nhân viên chăm sóc</option>
          <option value="ADMIN">Quản trị viên</option>
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-10 rounded-[8px] border border-hairline-strong bg-page px-3 text-[13px] text-ink"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="LOCKED">Đã khóa</option>
          <option value="INACTIVE">Chưa kích hoạt</option>
        </select>
      </div>

      {error && (
        <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-[14px] text-ink-muted">Đang tải danh sách tài khoản</p>
      ) : (
        <div className="overflow-hidden rounded-[16px] border border-hairline bg-page">
          <div className="divide-y divide-hairline">
            {users.map((u) => (
              <div
                key={u.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-medium text-ink">
                      {u.fullName || 'Chưa đặt tên'}
                    </span>
                    <span className="text-[12px] text-ink-muted">· {ROLE_LABELS[u.role]}</span>
                  </div>
                  <p className="truncate text-[13px] text-ink-secondary">
                    {u.email} · <span className="font-mono tabular-nums">{u.phone}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <StatusDot status={u.status} />
                  {u.role !== 'ADMIN' && (
                    <button
                      type="button"
                      onClick={() => toggleLock(u)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-hairline-strong bg-surface px-3 text-[13px] font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink"
                    >
                      {u.status === 'LOCKED' ? (
                        <>
                          <Unlock size={14} strokeWidth={1.5} />
                          <span>Mở khóa</span>
                        </>
                      ) : (
                        <>
                          <Lock size={14} strokeWidth={1.5} />
                          <span>Khóa</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
