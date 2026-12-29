import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { formatVnd } from '../types';
import { Countdown } from './BookingBilling';

interface Debt {
  bookingId: string;
  amount: number;
}
interface Refund extends Debt {
  id: string;
  customerId: string;
  status: 'PENDING' | 'COMPLETED';
  reason: string;
  reference?: string;
  destination: 'WALLET' | 'BANK' | null;
  bankInfo?: string;
}
interface Payment {
  status: 'PAID' | 'PENDING' | 'EXPIRED';
  checkoutUrl?: string;
  qrCodeDataUrl?: string;
  expiresAt: string;
}
const button =
  'rounded-lg border border-hairline bg-page px-3 py-2 text-accent-ink disabled:opacity-50';
type Reload = () => Promise<void>;

function DebtItem({ debt, reload }: { debt: Debt; reload: Reload }) {
  const [qr, setQR] = useState<Payment>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function pay(provider: 'PAYOS' | 'WALLET') {
    setBusy(true);
    setError('');
    try {
      const next = await apiRequest<Payment>('/wallet/debts/' + debt.bookingId, {
        method: 'POST',
        body: { provider },
      });
      if (next.status === 'PAID') await reload();
      else if (next.status === 'EXPIRED') {
        setQR(undefined);
        setError('QR hết hạn. Vui lòng tạo lại.');
      } else setQR(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thanh toán được');
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy} className="space-y-2 rounded-xl border border-hairline p-4">
      <p>
        Phí vắng mặt #{debt.bookingId.slice(0, 8)} · <strong>{formatVnd(debt.amount)}</strong>. Cần
        thanh toán để đặt lịch mới.
      </p>
      {qr && (
        <>
          {qr.qrCodeDataUrl && (
            <img width={200} src={qr.qrCodeDataUrl} alt="QR thanh toán phí vắng mặt" />
          )}
          {qr.checkoutUrl?.startsWith('https://') && (
            <a
              className="text-accent-ink underline"
              href={qr.checkoutUrl}
              target="_blank"
              rel="noreferrer"
            >
              Mở payOS{' '}
            </a>
          )}
          <Countdown until={Date.parse(qr.expiresAt)} />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {!qr && (
          <button className={button} onClick={() => pay('WALLET')}>
            Trả bằng ví
          </button>
        )}
        <button className={button} onClick={() => pay('PAYOS')}>
          {qr ? 'Kiểm tra thanh toán' : 'Trả qua QR payOS'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
function RefundItem({ item, admin, reload }: { item: Refund; admin: boolean; reload: Reload }) {
  const [bank, setBank] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [destination, select] = useState('WALLET');
  const done = item.status === 'COMPLETED';
  return (
    <div className="space-y-2 border-t border-hairline py-3">
      <p>
        #{item.bookingId.slice(0, 8)} · {formatVnd(item.amount)} · {item.reason} ·{' '}
        {done ? 'Đã hoàn' : 'Đang xử lý'}{' '}
        {item.destination === 'BANK'
          ? 'qua ngân hàng'
          : item.destination === 'WALLET'
            ? 'qua ví'
            : ''}
      </p>
      {item.reference && <p>Mã đối soát {item.reference}</p>}
      {admin && item.bankInfo && <p className="break-words">Tài khoản nhận · {item.bankInfo}</p>}
      {!done && (admin ? item.destination === 'BANK' : !item.destination) && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              await apiRequest('/wallet/refunds/' + item.id + (admin ? '' : '/choose'), {
                method: 'POST',
                body: admin
                  ? { reference: bank.trim() }
                  : { destination, bankInfo: destination === 'BANK' ? bank.trim() : undefined },
              });
              await reload();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Không cập nhật được khoản hoàn');
            } finally {
              setBusy(false);
            }
          }}
        >
          {!admin && (
            <select
              aria-label="Nơi nhận hoàn tiền"
              className={button}
              value={destination}
              onChange={(e) => select(e.target.value)}
            >
              <option value="WALLET">Ví</option>
              <option value="BANK">Ngân hàng</option>
            </select>
          )}
          {(admin || destination === 'BANK') && (
            <input
              className="min-w-0 flex-auto rounded-lg border border-hairline p-2"
              required
              pattern=".*\S.*"
              placeholder={
                admin ? 'Mã đối soát chuyển khoản' : 'Ngân hàng, số tài khoản, chủ tài khoản'
              }
              value={bank}
              onChange={(e) => setBank(e.target.value)}
            />
          )}
          <button className={button} disabled={busy}>
            {admin ? 'Xác nhận đã chuyển khoản' : 'Xác nhận nơi nhận tiền'}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function BookingFunds({ admin = false, reload }: { admin?: boolean; reload: Reload }) {
  const [debts, setDebts] = useState<Debt[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      Promise.all([
        !admin && apiRequest<Debt[]>('/wallet/debts').then(setDebts),
        apiRequest<Refund[]>('/wallet/refunds').then(setRefunds),
      ])
        .then(() => setError(''))
        .catch((e) =>
          setError(e instanceof Error ? e.message : 'Không tải được giao dịch đặt lịch'),
        ),
    [admin],
  );
  useEffect(() => {
    void load();
  }, [load]);
  async function refresh() {
    await Promise.all([load(), reload()]);
  }
  return (
    <section className="space-y-2 text-sm">
      {error && <p role="alert">{error}</p>}
      {debts.map((debt) => (
        <DebtItem key={debt.bookingId} debt={debt} reload={refresh} />
      ))}
      <details
        open={refunds.some(
          (r) => r.status === 'PENDING' && (admin ? r.destination === 'BANK' : !r.destination),
        )}
        className="rounded-xl border border-hairline p-4"
      >
        <summary className="cursor-pointer font-medium">
          Hoàn tiền đặt lịch ({refunds.length})
        </summary>
        <button className="my-2 text-accent-ink" onClick={load}>
          Cập nhật giao dịch
        </button>
        {refunds.map((item) => (
          <RefundItem key={item.id} item={item} admin={admin} reload={refresh} />
        ))}
      </details>
    </section>
  );
}
