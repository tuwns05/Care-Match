import { useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../api/client';
import { careRecordsApi } from '../api/care-records.api';
import { bookingsApi } from '../api/bookings.api';
import { formatVnd } from '../types';

async function compress(file: File) {
  if (file.size > 8000000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new Error('Chọn ảnh JPEG, PNG hoặc WebP tối đa 8 MB');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    for (const limit of [1200, 900, 650, 480, 320]) {
      const ratio = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.76);
      if (data.length <= 60000) return data;
    }
    throw new Error('Ảnh quá lớn. Hãy cắt phần liên quan.');
  } finally {
    bitmap.close();
  }
}
interface Claim {
  has_photo?: boolean;
  booking_id: string;
  release_at: string;
  status: string;
  decision: string | null;
  refund: string;
  charge: string;
  provider: string;
  reason: string;
  evidence: string;
  held: string;
}
const btn = 'rounded-lg bg-accent px-3 py-2 text-sm text-white disabled:opacity-50';
const input = 'w-full rounded-lg border border-hairline bg-page px-3 py-2';
export function useClaims(admin = false) {
  const [rows, set] = useState<Claim[]>([]);
  const [error, warn] = useState('');
  const refresh = useCallback(async () => {
    try {
      set(await apiRequest<Claim[]>('/wallet/claims' + (admin ? '/review' : '')));
      warn('');
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Không tải được khiếu nại');
    }
  }, [admin]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { rows, refresh, error };
}
export function ClaimPanel({
  row,
  reload,
  admin = false,
}: {
  row?: Claim;
  reload: () => Promise<unknown>;
  admin?: boolean;
}) {
  const [photo, setPhoto] = useState('');
  const [reason, write] = useState(''),
    [evidence, attach] = useState(''),
    [refund, amount] = useState('0');
  const [error, warn] = useState(''),
    [busy, working] = useState(false),
    [details, show] = useState('');
  if (!row) return null;
  const id = row.booking_id;
  if (row.decision)
    return (
      <p className="text-sm">
        Đã xử lý khiếu nại · {row.decision} · Hoàn vào ví {formatVnd(Number(row.refund))}
      </p>
    );
  if (!admin && row.status === 'disputed')
    return <p className="text-sm">Admin đang xem xét khiếu nại của bạn.</p>;
  if (!admin && (row.status !== 'waiting' || Date.parse(row.release_at) <= Date.now())) return null;
  async function run(task: () => Promise<unknown>) {
    warn('');
    working(true);
    try {
      await task();
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Không thể xử lý yêu cầu');
    } finally {
      working(false);
    }
  }
  return (
    <details className="space-y-3 rounded-xl border border-hairline bg-surface p-4 text-sm">
      <summary className="cursor-pointer font-medium">
        {admin
          ? 'Ca ' + id + ' · ' + formatVnd(Number(row.charge))
          : 'Gửi khiếu nại trước ' + new Date(row.release_at).toLocaleString('vi-VN')}
      </summary>
      {admin && (
        <>
          <p>
            {row.provider === 'CASH' ? 'Tiền mặt' : 'Ví'} · Thu nhập đang giữ{' '}
            {formatVnd(Number(row.held))}
          </p>
          <p className="whitespace-pre-wrap break-words">Lý do · {row.reason}</p>
          <p className="whitespace-pre-wrap break-words">Bằng chứng · {row.evidence}</p>
          <button
            className="text-accent-ink"
            onClick={() =>
              run(async () => {
                const [booking, records] = await Promise.all([
                  bookingsApi.getById(id),
                  careRecordsApi.listByBooking(id),
                ]);
                show(
                  [
                    ...booking.history.map(
                      (h) => new Date(h.createdAt).toLocaleString('vi-VN') + ' · ' + h.toStatus,
                    ),
                    ...records.items.map((r) => r.content),
                  ].join('\n'),
                );
              })
            }
          >
            Đối chiếu lịch sử và hồ sơ
          </button>
          {details && <p className="whitespace-pre-wrap break-words">{details}</p>}
          <label className="block">
            Hoàn vào ví khách (đồng) · Nhập 0 nếu từ chối
            <input
              className={input}
              type="number"
              min={0}
              max={Number(row.charge)}
              value={refund}
              onChange={(e) => amount(e.target.value)}
            />
          </label>
        </>
      )}
      {admin && row.has_photo && !photo && (
        <button
          type="button"
          className="text-accent-ink"
          onClick={() =>
            run(async () =>
              setPhoto(
                (await apiRequest<{ photo: string }>('/wallet/claims/review/' + id + '/photo'))
                  .photo,
              ),
            )
          }
        >
          Xem ảnh bằng chứng
        </button>
      )}
      {!admin && (
        <label className="block">
          Ảnh bằng chứng (tùy chọn, tối đa 8 MB). Kiểm tra độ rõ sau khi nén.
          <input
            className="block"
            type="file"
            disabled={busy}
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              setPhoto('');
              if (file) void run(async () => setPhoto(await compress(file)));
            }}
          />
        </label>
      )}
      {photo && (
        <>
          <img
            src={photo}
            className="max-h-96 max-w-full object-contain"
            alt="Bằng chứng khiếu nại"
          />
          {!admin && (
            <button type="button" onClick={() => setPhoto('')}>
              Bỏ ảnh
            </button>
          )}
        </>
      )}
      <textarea
        className={input}
        maxLength={1200}
        placeholder={admin ? 'Căn cứ quyết định' : 'Lý do khiếu nại'}
        value={reason}
        onChange={(e) => write(e.target.value)}
      />
      {!admin && (
        <textarea
          className={input}
          maxLength={4000}
          value={evidence}
          onChange={(e) => attach(e.target.value)}
          placeholder="Bằng chứng bằng văn bản, mốc thời gian hoặc mã tài liệu liên quan"
        />
      )}
      {error && (
        <p role="alert" className="text-status-err">
          {error}
        </p>
      )}
      <button
        className={btn}
        disabled={
          busy ||
          !reason.trim() ||
          (admin
            ? !refund || Number(refund) < 0 || Number(refund) > Number(row.charge)
            : !evidence.trim())
        }
        onClick={() => {
          if (
            admin &&
            !window.confirm(
              'Chốt quyết định và hoàn ' + formatVnd(Number(refund)) + ' vào ví khách?',
            )
          )
            return;
          void run(async () => {
            await apiRequest('/wallet/claims/' + id + (admin ? '/resolve' : ''), {
              method: 'POST',
              body: admin
                ? { decision: reason, refund: Number(refund) }
                : { reason, evidence, photo: photo || undefined },
            });
            await reload();
          });
        }}
      >
        {admin ? 'Chốt quyết định' : 'Gửi khiếu nại'}
      </button>
    </details>
  );
}
export function ClaimReview({ reload }: { reload: () => Promise<unknown> }) {
  const { rows, refresh, error } = useClaims(true);
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Khiếu nại chờ xử lý ({rows.length})</h2>
        <button className="text-sm text-accent-ink" onClick={() => void refresh()}>
          Tải lại
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {rows.map((row) => (
        <ClaimPanel
          key={row.booking_id}
          row={row}
          admin
          reload={() => Promise.all([refresh(), reload()])}
        />
      ))}
    </section>
  );
}
