import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { bookingsApi, type ScheduledOffer } from '../../api/bookings.api';
import { formatVnd, formatUserCertLabel } from '../../types';

const limit = 20;
const field = 'mt-1 block h-10 w-full rounded-lg border border-hairline bg-page px-2';
const button = 'rounded-lg border border-hairline bg-page px-3 py-2 text-sm disabled:opacity-50';
const dateTime = (time: string | number) =>
  new Date(time).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export function ScheduledOffersPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [result, setResult] = useState<{
    key: string;
    data?: { items: ScheduledOffer[]; total: number };
    error?: string;
  }>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const key = params.toString() + ':' + refresh;
  const { data, error } = result?.key === key ? result : {};
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams(params);
    query.set('limit', String(limit));
    query.set('page', String(page));
    bookingsApi
      .scheduledOffers(query)
      .then((result) => {
        if (active) setResult({ key, data: result });
      })
      .catch((e) => {
        if (active) setResult({ key, error: e.message });
      });
    return () => {
      active = false;
    };
  }, [params, page, key]);

  async function respond(offer: ScheduledOffer, accept: boolean) {
    const n = offer.starts?.length ?? 1;
    if (accept && n > 1 && !window.confirm('Nhận trọn lịch gồm ' + n + ' ca?')) return;
    setBusy(true);
    setNotice('');
    try {
      await bookingsApi.respondToInvitation(offer.id, accept, undefined, true, offer.offerVersion);
      setNotice(
        accept ? 'Đã nhận ' + n + ' ca. Xem lịch trong Ca của tôi.' : 'Đã từ chối lời mời riêng.',
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Không thể cập nhật ca');
    } finally {
      setBusy(false);
      setRefresh((v) => v + 1);
    }
  }
  const changePage = (value: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(value));
    setParams(next);
  };
  return (
    <div className="animate-page-enter space-y-5 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-medium tracking-tight">Đơn đặt trước</h1>
          <p className="mt-1 text-ink-secondary">
            Bạn có thể nhận ca khi Offline mà không cần khai lịch rảnh. Khoảng cách tính từ địa chỉ
            hồ sơ.
          </p>
        </div>
        <button type="button" className={button} onClick={() => setRefresh((v) => v + 1)}>
          Làm mới
        </button>
      </header>
      <form
        key={params.toString()}
        className="grid grid-cols-2 items-end gap-3 rounded-2xl border border-hairline bg-surface p-4 lg:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          const next = new URLSearchParams();
          for (const [k, value] of new FormData(e.currentTarget))
            if (value) next.set(k, String(value));
          setParams(next);
        }}
      >
        <label>
          Ngày bắt đầu
          <input
            className={field}
            type="date"
            name="date"
            defaultValue={params.get('date') ?? ''}
          />
        </label>
        <label>
          Tối đa (km)
          <input
            className={field}
            type="number"
            name="maxDistance"
            min={1}
            max={100}
            defaultValue={params.get('maxDistance') ?? ''}
          />
        </label>
        <label>
          Tối thiểu (₫/ca)
          <input
            className={field}
            type="number"
            name="minIncome"
            min={0}
            defaultValue={params.get('minIncome') ?? ''}
          />
        </label>
        <label>
          Lịch làm việc
          <select className={field} name="recurring" defaultValue={params.get('recurring') ?? ''}>
            <option value="">Tất cả</option>
            <option value="true">Định kỳ</option>
            <option value="false">Ca đơn</option>
          </select>
        </label>
        <label>
          Sắp xếp
          <select className={field} name="sort" defaultValue={params.get('sort') ?? 'score'}>
            <option value="score">Phù hợp nhất</option>
            <option value="distance">Gần nhất</option>
            <option value="start">Sớm nhất</option>
            <option value="income">Thu nhập cao nhất</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="rounded-lg bg-accent px-4 py-2 text-white">Lọc</button>
          <button type="reset" className={button} onClick={() => setParams({})}>
            Xóa lọc
          </button>
        </div>
      </form>
      {notice && (
        <p role="status">
          {notice}{' '}
          <Link className="text-accent-ink underline" to="/caregiver/bookings?tab=active">
            Ca của tôi
          </Link>
        </p>
      )}
      {error ? (
        <p role="alert" className="text-status-err">
          {error}
        </p>
      ) : !data ? (
        <p role="status">Đang tải đơn…</p>
      ) : (
        <>
          <p className="text-ink-secondary">
            {data.items.length
              ? data.total + ' đơn phù hợp'
              : 'Chưa có đơn phù hợp. Hãy kiểm tra bộ lọc hoặc quay lại sau.'}
          </p>
          <div className="grid items-start gap-4 xl:grid-cols-2">
            {data.items.map((o) => (
              <article
                key={o.id}
                className="space-y-3 rounded-2xl border border-hairline bg-page p-5"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <h2 className="text-base font-medium">{o.serviceName}</h2>
                  <span className="font-medium text-accent-ink">
                    {formatVnd(Number(o.income))}/ca sau phí
                  </span>
                </div>
                {o.direct && (
                  <p className="text-accent-ink">
                    Lời mời riêng {o.expiresAt ? '· Phản hồi trước ' + dateTime(o.expiresAt) : ''}
                  </p>
                )}
                <p>
                  {dateTime(o.startTime)} ·{' '}
                  {(Date.parse(o.endTime) - Date.parse(o.startTime)) / 60000} phút{' '}
                  {o.paymentProvider === 'CASH' ? '· Thu tiền mặt' : ''}
                </p>
                <p>
                  {o.area} · khoảng{' '}
                  {Number(o.distanceKm).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km
                </p>
                <p className="text-ink-secondary">
                  {[
                    o.age != null ? o.age + ' tuổi' : '',
                    o.gender
                      ? (({ MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' } as Record<string, string>)[
                          o.gender.toUpperCase()
                        ] ?? o.gender)
                      : '',
                    o.care,
                    formatUserCertLabel(o.requirement),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {o.starts && o.starts.length > 1 && (
                  <details>
                    <summary className="cursor-pointer">Xem trọn lịch {o.starts.length} ca</summary>
                    {o.starts.map((s) => (
                      <p key={s}>{dateTime(s)}</p>
                    ))}
                  </details>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void respond(o, true)}
                    className="rounded-lg bg-accent px-4 py-2 font-medium text-white disabled:opacity-50"
                  >
                    {o.starts && o.starts.length > 1
                      ? 'Nhận cả ' + o.starts.length + ' ca'
                      : 'Nhận ca'}
                  </button>
                  {o.direct && (
                    <button
                      type="button"
                      className={button}
                      disabled={busy}
                      onClick={() => void respond(o, false)}
                    >
                      Từ chối
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
          {(page > 1 || data.total > limit) && (
            <nav className="flex items-center justify-center gap-3">
              <button className={button} disabled={page <= 1} onClick={() => changePage(page - 1)}>
                Trang trước
              </button>
              Trang {page}
              <button
                className={button}
                disabled={page * limit >= data.total}
                onClick={() => changePage(page + 1)}
              >
                Trang sau
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
