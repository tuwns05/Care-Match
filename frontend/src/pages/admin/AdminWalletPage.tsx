import { BookingFunds } from '../BookingFunds';
import { ClaimReview } from '../Claims';
import { RefreshCcw, WalletCards } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { walletApi, type WalletTransaction } from '../../api/wallet.api';
import { formatVnd } from '../../types';

const STATUS_LABELS: Record<WalletTransaction['status'], string> = {
  PENDING: 'Đang xử lý',
  COMPLETED: 'Hoàn tất',
  FAILED: 'Thất bại',
  REJECTED: 'Đã từ chối',
  CANCELLED: 'Đã hủy',
};

export function AdminWalletPage() {
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchWallet = useCallback(() => walletApi.getAdmin({ page: 1, limit: 50 }), []);

  const loadWallet = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchWallet();
      setBalance(result.wallet.balance - (result.wallet.debt ?? 0));
      setTransactions(result.transactions.items);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải ví nền tảng');
    } finally {
      setLoading(false);
    }
  }, [fetchWallet]);

  useEffect(() => {
    let active = true;
    void fetchWallet()
      .then((result) => {
        if (!active) return;
        setBalance(result.wallet.balance - (result.wallet.debt ?? 0));
        setTransactions(result.transactions.items);
        setError('');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Không thể tải ví nền tảng');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchWallet]);

  return (
    <div className="animate-page-enter space-y-6">
      <div>
        <p className="text-[13px] font-medium text-accent-ink">Quản trị hệ thống</p>
        <h1 className="mt-1 text-[28px] font-medium tracking-[-0.02em] text-ink">Ví nền tảng</h1>
        <p className="mt-1 text-[14px] text-ink-secondary">
          Theo dõi phần doanh thu 15% được giữ lại từ các lịch khám hoàn tất
        </p>
      </div>

      <BookingFunds admin reload={loadWallet} />
      <ClaimReview reload={loadWallet} />
      {error && (
        <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
          {error}
        </div>
      )}

      <section className="rounded-[16px] border border-hairline bg-page p-5 sm:p-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 text-[13px] font-medium text-ink-secondary">
              <WalletCards size={17} strokeWidth={1.5} />
              Số dư ví nền tảng
            </div>
            <div className="mt-3 text-[34px] font-semibold tracking-[-0.04em] text-ink">
              {loading ? '...' : formatVnd(balance)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadWallet()}
            aria-label="Làm mới số dư"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-hairline text-ink-secondary hover:bg-surface"
          >
            <RefreshCcw size={15} strokeWidth={1.5} />
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-[16px] border border-hairline bg-page">
        <div className="border-b border-hairline px-5 py-4">
          <h2 className="text-[16px] font-semibold text-ink">Lịch sử phí nền tảng</h2>
        </div>
        {loading ? (
          <p className="px-5 py-8 text-[14px] text-ink-muted">Đang tải giao dịch</p>
        ) : transactions.length === 0 ? (
          <p className="px-5 py-10 text-center text-[14px] text-ink-muted">
            Chưa có doanh thu được ghi nhận
          </p>
        ) : (
          <div className="divide-y divide-hairline px-5">
            {transactions.map((transaction) => (
              <div
                key={transaction.id}
                className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-medium text-ink">
                    {transaction.description || 'Phí nền tảng'}
                  </p>
                  <p className="mt-1 text-[12px] text-ink-muted">
                    {new Date(transaction.createdAt).toLocaleString('vi-VN')} ·{' '}
                    {STATUS_LABELS[transaction.status]}
                  </p>
                </div>
                <p
                  className={
                    Number(transaction.metadata?.delta) < 0
                      ? 'shrink-0 font-semibold text-red-700'
                      : 'shrink-0 font-semibold text-emerald-700'
                  }
                >
                  {Number(transaction.metadata?.delta) < 0 ? '−' : '+'}
                  {formatVnd(transaction.amount)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
