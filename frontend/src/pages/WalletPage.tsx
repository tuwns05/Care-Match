import { BookingFunds } from './BookingFunds';
import { useEffect, useState } from 'react';
import { ExternalLink, Landmark, Plus, RefreshCcw, Wallet, X } from 'lucide-react';
import { ApiError } from '../api/client';
import { walletApi, type WalletTransaction } from '../api/wallet.api';
import { useAuth } from '../contexts/AuthContext';
import { formatVnd } from '../types';

export function WalletPage() {
  const { user } = useAuth();
  const [heldBalance, setHeldBalance] = useState(0);
  const [liability, show] = useState({
    waitingIncome: 0,
    disputedIncome: 0,
    debt: 0,
    customerDue: 0,
    pendingFees: 0,
    committedFees: 0,
  });
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [amount, setAmount] = useState(100000);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState(50000);
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [depositModal, setDepositModal] = useState<{
    orderCode: number;
    amount: number;
    qrCodeDataUrl: string;
    checkoutUrl: string;
  } | null>(null);
  const [depositSuccess, setDepositSuccess] = useState('');

  const loadWallet = async () => {
    try {
      setError('');
      const data = await walletApi.getMe({ page: 1, limit: 50 });
      setBalance(data.wallet.balance);
      setHeldBalance(data.wallet.heldBalance ?? 0);
      const { debt = 0, customerDue = 0, pendingFees = 0, committedFees = 0 } = data.wallet;
      show({
        waitingIncome: data.wallet.waitingIncome ?? 0,
        disputedIncome: data.wallet.disputedIncome ?? 0,
        debt,
        customerDue,
        pendingFees,
        committedFees,
      });
      setTransactions(data.transactions.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải ví tiền');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWallet();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orderCode = params.get('orderCode');
    if (!orderCode) return;
    let attempts = 0;
    const timer = window.setInterval(async () => {
      attempts += 1;
      try {
        await walletApi.getDepositStatus(Number(orderCode));
        await loadWallet();
        if (attempts >= 12) window.clearInterval(timer);
      } catch {
        if (attempts >= 12) window.clearInterval(timer);
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, []);

  const createDeposit = async () => {
    setSubmitting(true);
    setError('');
    try {
      const result = await walletApi.createDeposit(amount);
      setDepositModal({
        orderCode: result.orderCode,
        amount: result.amount,
        qrCodeDataUrl: result.qrCodeDataUrl,
        checkoutUrl: result.checkoutUrl,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tạo yêu cầu nạp tiền');
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!depositModal) return;
    let attempts = 0;
    const timer = window.setInterval(async () => {
      attempts += 1;
      try {
        const transaction = await walletApi.getDepositStatus(depositModal.orderCode);
        if (transaction.status === 'COMPLETED') {
          window.clearInterval(timer);
          setDepositModal(null);
          await loadWallet();
          setDepositSuccess(`Nạp tiền thành công: ${formatVnd(transaction.amount)}`);
          window.setTimeout(() => setDepositSuccess(''), 5000);
        } else if (transaction.status === 'FAILED' || transaction.status === 'CANCELLED') {
          window.clearInterval(timer);
          setError('Giao dịch nạp tiền không thành công');
          setDepositModal(null);
        }
      } catch {
        // Keep polling while the gateway is temporarily unavailable.
      }
      if (attempts >= 300) window.clearInterval(timer);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [depositModal]);

  const requestWithdrawal = async () => {
    setSubmitting(true);
    setError('');
    try {
      await walletApi.requestWithdrawal(withdrawAmount, {
        bankName,
        accountNumber,
        accountHolder,
      });
      await loadWallet();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể gửi yêu cầu rút tiền');
    } finally {
      setSubmitting(false);
    }
  };

  const statusLabel: Record<WalletTransaction['status'], string> = {
    PENDING: 'Đang xử lý',
    COMPLETED: 'Hoàn tất',
    FAILED: 'Thất bại',
    REJECTED: 'Đã từ chối',
    CANCELLED: 'Đã hủy',
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[13px] font-medium text-accent-ink">Thanh toán & ví</p>
        <h1 className="mt-1 text-[26px] font-semibold tracking-[-0.02em] text-ink">Ví tiền</h1>
      </div>

      {user?.role === 'CUSTOMER' && <BookingFunds reload={loadWallet} />}
      {error && (
        <div className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-[14px] text-red-700">
          {error}
        </div>
      )}
      {depositSuccess && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-[60] w-[calc(100%-2rem)] max-w-[420px] -translate-x-1/2 rounded-[12px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-center text-[14px] font-medium text-emerald-700 shadow-lg md:bottom-6"
        >
          {depositSuccess}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <section className="rounded-[14px] border border-hairline bg-page p-5 sm:p-6">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 text-[13px] font-medium text-ink-secondary">
                <Wallet size={16} strokeWidth={1.5} />
                Số dư khả dụng
              </div>
              <div className="mt-3 text-[34px] font-semibold tracking-[-0.04em] text-ink">
                {loading ? '...' : formatVnd(balance)}
              </div>
              {user?.role === 'CAREGIVER' && (
                <div className="mt-3 space-y-1 text-sm text-ink-secondary">
                  <p>Thu nhập chờ đủ 48 giờ · {formatVnd(liability.waitingIncome)}</p>
                  <p>Đang khiếu nại · {formatVnd(liability.disputedIncome)}</p>
                </div>
              )}{' '}
              {liability.debt > 0 && (
                <p className="text-sm text-status-err">
                  Công nợ nền tảng · {formatVnd(liability.debt)} / 200.000đ
                </p>
              )}
              {liability.customerDue > 0 && (
                <p className="text-sm text-status-err">
                  Cần nạp {formatVnd(liability.customerDue)} để trả phí hủy trước khi đặt tiếp
                </p>
              )}
              {liability.pendingFees > 0 && (
                <p className="text-sm text-ink-secondary">
                  Phí hủy chờ thu · {formatVnd(liability.pendingFees)}
                </p>
              )}
              {liability.committedFees > 0 && (
                <p className="text-sm text-ink-secondary">
                  Phí dự kiến các ca tiền mặt · {formatVnd(liability.committedFees)}
                </p>
              )}
              {heldBalance > 0 && (
                <p className="mt-1 text-[13px] text-ink-secondary">
                  Đang tạm giữ cho lịch chăm sóc · {formatVnd(heldBalance)}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadWallet()}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-hairline text-ink-secondary hover:bg-surface"
            >
              <RefreshCcw size={15} strokeWidth={1.5} />
            </button>
          </div>

          <div className="mt-6 border-t border-hairline pt-5">
            <h2 className="text-[16px] font-semibold text-ink">Lịch sử giao dịch</h2>
            <div className="mt-3 divide-y divide-hairline">
              {transactions.length === 0 && !loading && (
                <div className="py-10 text-center text-[14px] text-ink-muted">
                  Chưa có giao dịch nào
                </div>
              )}
              {transactions.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-ink">
                      {tx.description || tx.type}
                    </p>
                    <p className="mt-1 text-[12px] text-ink-muted">
                      {new Date(tx.createdAt).toLocaleString('vi-VN')} · {statusLabel[tx.status]}
                    </p>
                  </div>
                  <p
                    className={`shrink-0 text-[14px] font-semibold ${['TOP_UP', 'REFUND', 'BOOKING_PAYOUT'].includes(tx.type) ? 'text-emerald-700' : 'text-ink'}`}
                  >
                    {tx.status === 'COMPLETED'
                      ? ['TOP_UP', 'REFUND', 'BOOKING_PAYOUT'].includes(tx.type)
                        ? '+'
                        : '−'
                      : ''}
                    {formatVnd(tx.amount)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-[14px] border border-hairline bg-page p-5">
            <div className="flex items-center gap-2">
              <Plus size={17} strokeWidth={1.5} className="text-accent-ink" />
              <h2 className="text-[16px] font-semibold text-ink">Nạp tiền vào ví</h2>
            </div>
            <label className="mt-4 block text-[13px] font-medium text-ink-secondary">
              Số tiền nạp
            </label>
            <input
              type="number"
              min={10000}
              max={100000000}
              step={10000}
              value={amount}
              onChange={(event) => setAmount(Number(event.target.value))}
              className="mt-2 h-11 w-full rounded-[8px] border border-hairline bg-page px-3 text-[14px] outline-none focus:border-accent"
            />
            <button
              type="button"
              disabled={submitting}
              onClick={() => void createDeposit()}
              className="mt-3 h-11 w-full rounded-[8px] bg-accent text-[14px] font-semibold text-white disabled:opacity-60"
            >
              Tạo mã thanh toán
            </button>
          </section>

          {user?.role === 'CAREGIVER' && (
            <section className="rounded-[14px] border border-hairline bg-page p-5">
              <div className="flex items-center gap-2">
                <Landmark size={17} strokeWidth={1.5} className="text-accent-ink" />
                <h2 className="text-[16px] font-semibold text-ink">Yêu cầu rút tiền</h2>
              </div>
              <div className="mt-4 space-y-3">
                <input
                  aria-label="Số tiền rút"
                  type="number"
                  min={50000}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(Number(e.target.value))}
                  placeholder="Số tiền rút"
                  className="h-11 w-full rounded-[8px] border border-hairline px-3 text-[14px] outline-none focus:border-accent"
                />
                <input
                  aria-label="Ngân hàng"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="Ngân hàng"
                  className="h-11 w-full rounded-[8px] border border-hairline px-3 text-[14px] outline-none focus:border-accent"
                />
                <input
                  aria-label="Số tài khoản"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Số tài khoản"
                  className="h-11 w-full rounded-[8px] border border-hairline px-3 text-[14px] outline-none focus:border-accent"
                />
                <input
                  aria-label="Chủ tài khoản"
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  placeholder="Tên chủ tài khoản"
                  className="h-11 w-full rounded-[8px] border border-hairline px-3 text-[14px] outline-none focus:border-accent"
                />
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void requestWithdrawal()}
                  className="h-11 w-full rounded-[8px] border border-hairline text-[14px] font-semibold text-ink hover:bg-surface disabled:opacity-60"
                >
                  Gửi yêu cầu
                </button>
              </div>
            </section>
          )}
        </div>
      </div>

      {depositModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Thanh toán nạp tiền"
          onClick={() => setDepositModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[420px] rounded-[16px] border border-hairline bg-page p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[12px] font-medium text-accent-ink">Thanh toán nạp tiền</p>
                <h2 className="mt-1 text-[20px] font-semibold text-ink">Quét mã để nạp tiền</h2>
              </div>
              <button
                type="button"
                onClick={() => setDepositModal(null)}
                aria-label="Đóng"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface hover:text-ink"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center">
              <div className="flex aspect-square w-[280px] max-w-full items-center justify-center rounded-[12px] border border-hairline bg-white p-3">
                <img
                  src={depositModal.qrCodeDataUrl}
                  alt="Mã QR thanh toán"
                  className="h-full w-full object-contain"
                />
              </div>
              <p className="mt-4 text-[13px] text-ink-secondary">Số tiền nạp</p>
              <p className="mt-1 text-[24px] font-semibold tracking-[-0.03em] text-ink">
                {formatVnd(depositModal.amount)}
              </p>
              <p className="mt-2 rounded-[8px] bg-surface px-3 py-1.5 font-mono text-[12px] text-ink-secondary">
                Mã giao dịch: {depositModal.orderCode}
              </p>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setDepositModal(null)}
                className="h-11 rounded-[8px] border border-hairline text-[14px] font-medium text-ink-secondary hover:bg-surface"
              >
                Đóng
              </button>
              <a
                href={depositModal.checkoutUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-[8px] bg-accent text-[14px] font-semibold text-white"
              >
                Mở cổng thanh toán
                <ExternalLink size={15} />
              </a>
            </div>
            <p className="mt-3 text-center text-[12px] text-ink-muted">
              Trang sẽ tự cập nhật sau khi thanh toán thành công
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
