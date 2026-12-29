import { useState, useEffect } from 'react';
import { apiRequest } from '../api/client';
import type { Booking, ReportField } from '../api/bookings.api';
const box = 'mt-3 space-y-3 rounded-xl border border-hairline bg-surface p-4 text-sm';
const input = 'rounded-lg border border-hairline bg-page px-3 py-2 min-w-0';
const btn = 'rounded-lg bg-accent px-3 py-2 text-white disabled:opacity-50';
const link = 'px-2 py-1 text-accent-ink font-medium';
function useAction() {
  const [error, set] = useState(''),
    [busy, working] = useState(false);
  async function run(task: () => Promise<unknown>) {
    working(true);
    set('');
    try {
      await task();
    } catch (e) {
      set(e instanceof Error ? e.message : 'Không thể cập nhật');
    } finally {
      working(false);
    }
  }
  return {
    busy,
    run,
    message: error && (
      <p role="alert" className="text-status-err">
        {error}
      </p>
    ),
  };
}
export function TemplateEditor({ id }: { id: string }) {
  const [fields, set] = useState<ReportField[] | null>(null);
  const { busy, run, message } = useAction();
  const url = '/bookings/template/' + id;
  function patch(i: number, values: Partial<ReportField>) {
    set(fields!.map((v, j) => (i === j ? { ...v, ...values } : v)));
  }
  return (
    <div className="text-sm">
      <button
        type="button"
        className={link}
        disabled={busy}
        onClick={() =>
          fields
            ? set(null)
            : run(async () => set((await apiRequest<{ fields: ReportField[] }>(url)).fields))
        }
      >
        {fields ? 'Đóng mẫu' : 'Mẫu báo cáo'}
      </button>
      {fields && (
        <section className={box}>
          <p>Tóm tắt chăm sóc luôn bắt buộc. Thay đổi áp dụng cho ca bắt đầu sau khi lưu.</p>
          {fields.map((field, i) => (
            <div key={i} className="flex flex-wrap gap-2 items-center">
              <input
                className={input}
                placeholder="Tên trường"
                value={field.label}
                onChange={(e) => patch(i, { label: e.target.value })}
              />
              <select
                className={input}
                value={field.type}
                onChange={(e) => patch(i, { type: e.target.value === 'text' ? 'text' : 'number' })}
              >
                <option value="text">Văn bản</option>
                <option value="number">Số</option>
              </select>
              <input
                className={input + ' w-28'}
                placeholder="Đơn vị"
                value={field.unit}
                onChange={(e) => patch(i, { unit: e.target.value })}
              />
              <label>
                <input
                  type="checkbox"
                  checked={field.required}
                  onChange={(e) => patch(i, { required: e.target.checked })}
                />{' '}
                Bắt buộc
              </label>
              <button type="button" onClick={() => set(fields.filter((_, j) => j !== i))}>
                Bỏ trường
              </button>
            </div>
          ))}
          <button
            type="button"
            className={link}
            disabled={fields.length >= 20}
            onClick={() => set([...fields, { label: '', unit: '', type: 'text', required: true }])}
          >
            + Thêm trường
          </button>
          <button
            type="button"
            className={btn}
            disabled={busy}
            onClick={() =>
              run(async () => {
                await apiRequest(url, { method: 'POST', body: { fields } });
                set(null);
              })
            }
          >
            Lưu mẫu
          </button>
        </section>
      )}
      {message}
    </div>
  );
}
export function ShiftPanel({
  booking: b,
  reload,
  customer = false,
}: {
  booking: Booking;
  reload: () => Promise<unknown>;
  customer?: boolean;
}) {
  const [summary, write] = useState(''),
    [reason, explain] = useState('');
  const [answers, set] = useState<Record<number, { value: string; reason: string }>>({});
  const { busy, run, message } = useAction();
  const s = b.shift;
  const send = (path: string, body: unknown) =>
    run(async () => {
      await apiRequest('/bookings/' + b.id + '/' + path, { method: 'POST', body });
      await reload();
    });
  const decision = (action: string, label: string) => (
    <button
      type="button"
      className={link}
      disabled={busy}
      onClick={() => send('decision', { action, reason })}
    >
      {label}
    </button>
  );
  if (!b.grossAmount || (!b.billing && !['CASH', 'WALLET'].includes(b.paymentProvider ?? '')))
    return null;
  if (!customer && b.status === 'CONFIRMED' && Date.now() >= Date.parse(b.startTime) - 1800000)
    return (
      <details className={box}>
        <summary>Không xác minh được GPS?</summary>
        {s?.gps ? (
          <p>
            {s.gps === 'pending' ? 'Đã gửi Admin kiểm tra' : 'Yêu cầu bị từ chối. Hãy thử lại GPS.'}
          </p>
        ) : (
          <>
            <input
              className={input}
              placeholder="Mô tả lỗi định vị"
              value={reason}
              onChange={(e) => explain(e.target.value)}
            />
            {decision('gps', 'Gửi Admin kiểm tra')}
          </>
        )}
        {message}
      </details>
    );
  if (b.status !== 'IN_PROGRESS' || !s?.fields) return null;
  const early = Date.now() < Date.parse(b.endTime);
  if (customer && (!early || s.early !== 'pending')) return null;
  const rows = s.fields.map((_, i) => answers[i] ?? { value: '', reason: '' });
  return (
    <section className={box}>
      {early &&
        (customer ? (
          <>
            <p>
              Nhân viên đề nghị kết thúc sớm. Nếu đồng ý, giờ tính tiền kết thúc khi bạn xác nhận.
            </p>
            {decision('approve', 'Đồng ý kết thúc')}
            {decision('reject', 'Tiếp tục ca')}
          </>
        ) : s.early === 'pending' ? (
          'Chờ khách xác nhận. Nếu chưa được duyệt, tiếp tục đến hết ca.'
        ) : s.early === 'approved' ? (
          'Khách đã đồng ý kết thúc sớm.'
        ) : (
          <>
            {s.early === 'rejected' && 'Khách muốn tiếp tục ca.'}
            {decision('request', 'Đề nghị kết thúc sớm')}
          </>
        ))}
      {!customer &&
        (s.report ? (
          <p>Đã lưu báo cáo cuối ca</p>
        ) : (
          <>
            <h3 className="font-medium">Báo cáo cuối ca</h3>
            <textarea
              className={input + ' w-full'}
              placeholder="Tóm tắt chăm sóc (bắt buộc)"
              value={summary}
              onChange={(e) => write(e.target.value)}
            />
            {s.fields.map((field, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-2">
                <label className="sm:col-span-2">
                  {field.label} {field.unit} {field.required ? '*' : ''}
                </label>
                <input
                  className={input}
                  type={field.type}
                  step="any"
                  placeholder="Kết quả"
                  value={rows[i].value}
                  onChange={(e) => set({ ...answers, [i]: { value: e.target.value, reason: '' } })}
                />
                <input
                  className={input}
                  placeholder="Hoặc lý do không thực hiện"
                  value={rows[i].reason}
                  onChange={(e) => set({ ...answers, [i]: { value: '', reason: e.target.value } })}
                />
              </div>
            ))}
            <button
              disabled={busy || !summary.trim()}
              className={btn}
              onClick={() => send('report', { summary, answers: rows })}
            >
              Lưu báo cáo cuối ca
            </button>
            <p>Báo cáo đã lưu không thể sửa. Hãy kiểm tra trước khi lưu.</p>
          </>
        ))}
      {message}
    </section>
  );
}
export function GPSReviews() {
  const [list, set] = useState<{ id: string; reason: string; start_time: string }[]>([]);
  const { busy, run, message } = useAction();
  const load = async () => set(await apiRequest('/bookings/shift/reviews'));
  useEffect(() => {
    void run(load);
  }, []);
  return (
    <section className="text-sm">
      <button className={link} onClick={() => run(load)}>
        Kiểm tra yêu cầu GPS ({list.length})
      </button>
      {list.map((r) => (
        <div key={r.id} className={box}>
          <p>
            Ca {r.id} · {new Date(r.start_time).toLocaleString('vi-VN')}
          </p>
          <p>{r.reason}</p>
          {['verify', 'deny'].map((action) => (
            <button
              key={action}
              className={link}
              disabled={busy}
              onClick={() => {
                const reason = window.prompt('Ghi căn cứ xác minh sau khi liên hệ hai bên');
                if (reason)
                  void run(async () => {
                    await apiRequest('/bookings/' + r.id + '/decision', {
                      method: 'POST',
                      body: { action, reason },
                    });
                    await load();
                  });
              }}
            >
              {action === 'verify' ? 'Xác nhận đã đến' : 'Từ chối'}
            </button>
          ))}
        </div>
      ))}
      {message}
    </section>
  );
}
