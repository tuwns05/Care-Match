import { AdminAttendance } from '../AttendanceEvidence';
import { useEffect, useState } from 'react';
import { bookingsApi, type BookingRules } from '../../api/bookings.api';
import { catalogApi } from '../../api/catalog.api';

const fields = [
  ['depositMinutes', 'Hạn đặt cọc (phút)', 1, 60],
  ['days', 'Đặt trước tối đa (ngày)', 1, 366],
  ['weeks', 'Số tuần tối đa mỗi chuỗi', 1, 53],
  ['slots', 'Số ca tối đa mỗi chuỗi', 1, 366],
  ['radius', 'Bán kính tối đa (km)', 1, 100],
  ['hours', 'Giờ làm tối đa mỗi ngày', 1, 24],
  ['moveMinutes', 'Hạn trả lời đổi lịch (phút)', 1, 1440],
  ['penaltyPoints', 'Điểm trừ khi tái phạm', 0, 100],
] as const;
const input = 'block mt-1 h-10 w-full rounded-lg border border-hairline bg-page px-3';
export function AdminBookingRulesPage() {
  const [rules, setRules] = useState<BookingRules>();
  const [services, setServices] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    bookingsApi
      .rules()
      .then(setRules)
      .catch((e) => setNotice(e.message));
    catalogApi
      .listServices(1, 100)
      .then((r) => setServices(r.items))
      .catch((e) => setNotice(e.message));
  }, []);
  if (!rules) return <p role="status">{notice || 'Đang tải cấu hình…'}</p>;
  const limits = rules.hourLimits;
  function edit(index: number, patch: Partial<BookingRules['hourLimits'][number]>) {
    setRules(
      (prev) =>
        prev && {
          ...prev,
          hourLimits: prev.hourLimits.map((v, i) => (i === index ? { ...v, ...patch } : v)),
        },
    );
  }
  return (
    <>
      {' '}
      <form
        className="max-w-4xl space-y-5 text-sm"
        onChange={() => setNotice('')}
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            limits.some((v, i) =>
              limits.some(
                (w, j) => j < i && v.serviceId === w.serviceId && v.minDuration === w.minDuration,
              ),
            )
          ) {
            setNotice('Mỗi dịch vụ chỉ được có một giới hạn cho cùng ngưỡng thời lượng.');
            return;
          }
          setBusy(true);
          try {
            await bookingsApi.saveRules(rules);
            setNotice('Đã lưu cấu hình đặt lịch.');
          } catch (e) {
            setNotice(e instanceof Error ? e.message : 'Không lưu được cấu hình.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1 className="text-[28px] font-medium tracking-tight">Cấu hình đặt lịch</h1>
        <fieldset
          disabled={busy}
          className="space-y-5 rounded-2xl border border-hairline bg-page p-5"
        >
          <label className="flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={rules.enabled}
              onChange={(e) => setRules({ ...rules, enabled: e.target.checked })}
            />
            Áp dụng Booking V2 cho đơn mới
          </label>
          <p className="text-ink-secondary">Đơn đã tạo tiếp tục theo quy trình ban đầu.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fields.map(([key, label, min, max]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  required
                  className={input}
                  min={min}
                  max={max}
                  value={rules[key]}
                  onChange={(e) => setRules({ ...rules, [key]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <h2 className="border-t border-hairline pt-4 text-base font-medium">Phụ phí</h2>
          <p className="text-ink-secondary">
            Chỉ áp dụng phụ phí cao nhất. Tiền cọc tính theo giá gốc.
          </p>
          {rules.surcharges.map((fee, i) => {
            function change(patch: Partial<typeof fee>) {
              setRules(
                (prev) =>
                  prev && {
                    ...prev,
                    surcharges: prev.surcharges.map((f, j) => (i === j ? { ...f, ...patch } : f)),
                  },
              );
            }
            return (
              <div key={fee.kind} className="grid items-end gap-3 sm:grid-cols-3">
                <label className="flex items-center gap-2 h-10">
                  <input
                    type="checkbox"
                    checked={fee.enabled}
                    onChange={(e) => change({ enabled: e.target.checked })}
                  />
                  {
                    {
                      INSTANT: 'Đặt ngay',
                      NIGHT: 'Ban đêm',
                      WEEKEND: 'Cuối tuần',
                      HOLIDAY: 'Ngày lễ',
                    }[fee.kind]
                  }
                </label>
                <label>
                  Đơn vị
                  <select
                    className={input}
                    value={fee.percent ? 'percent' : 'fixed'}
                    onChange={(e) => change({ percent: e.target.value === 'percent' })}
                  >
                    <option value="percent">% giá gốc</option>
                    <option value="fixed">Đồng</option>
                  </select>
                </label>
                <label>
                  Mức phụ phí
                  <input
                    required
                    className={input}
                    type="number"
                    min="0"
                    max={fee.percent ? 100 : 10000000}
                    value={fee.value}
                    onChange={(e) => change({ value: Number(e.target.value) })}
                  />
                </label>
                {fee.kind === 'NIGHT' &&
                  (['from', 'until'] as const).map((key) => (
                    <label key={key}>
                      {key === 'from' ? 'Từ giờ' : 'Đến giờ'}
                      <input
                        className={input}
                        type="time"
                        required
                        value={new Date(fee[key] * 60000).toISOString().slice(11, 16)}
                        onChange={(e) => {
                          if (e.target.value) change({ [key]: e.target.valueAsNumber / 60000 });
                        }}
                      />
                    </label>
                  ))}
                {fee.kind === 'HOLIDAY' && (
                  <label className="sm:col-span-3">
                    Ngày lễ (YYYY-MM-DD, cách nhau bằng dấu phẩy)
                    <input
                      className={input}
                      value={fee.dates.join(',')}
                      onChange={(e) =>
                        change({
                          dates: e.target.value
                            ? e.target.value.split(',').map((d) => d.trim())
                            : [],
                        })
                      }
                    />
                  </label>
                )}
              </div>
            );
          })}
          <h2 className="border-t border-hairline pt-4 text-base font-medium">
            Giới hạn giờ làm theo dịch vụ
          </h2>
          <p className="text-ink-secondary">
            Nếu nhiều ngưỡng phù hợp với thời lượng ca, hệ thống dùng ngưỡng cao nhất. Tổng giờ làm
            gồm cả ca đặt ngay và đặt trước.
          </p>
          {limits.map((v, i) => (
            <div key={i} className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
              <label>
                Dịch vụ
                <select
                  className={input}
                  required
                  value={v.serviceId}
                  onChange={(e) => edit(i, { serviceId: e.target.value })}
                >
                  <option value="">Chọn dịch vụ</option>
                  {v.serviceId && !services.some((s) => s.id === v.serviceId) && (
                    <option value={v.serviceId}>{v.serviceId}</option>
                  )}
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ca từ (giờ)
                <input
                  className={input}
                  type="number"
                  min={0}
                  max={24}
                  required
                  value={v.minDuration}
                  onChange={(e) => edit(i, { minDuration: Number(e.target.value) })}
                />
              </label>
              <label>
                Tối đa (giờ/ngày)
                <input
                  className={input}
                  type="number"
                  min={1}
                  max={24}
                  required
                  value={v.hours}
                  onChange={(e) => edit(i, { hours: Number(e.target.value) })}
                />
              </label>
              <button
                type="button"
                className="h-10 text-status-err"
                onClick={() => {
                  setNotice('');
                  setRules({ ...rules, hourLimits: limits.filter((_, j) => j !== i) });
                }}
              >
                Xóa
              </button>
            </div>
          ))}
          <button
            type="button"
            className="rounded-lg border border-hairline px-3 py-2"
            disabled={limits.length >= 200}
            onClick={() => {
              setNotice('');
              setRules({
                ...rules,
                hourLimits: [...limits, { serviceId: '', hours: rules.hours, minDuration: 0 }],
              });
            }}
          >
            Thêm giới hạn
          </button>
        </fieldset>
        <button
          className="rounded-lg bg-accent px-4 py-2 text-white disabled:opacity-50"
          disabled={busy}
        >
          {busy ? 'Đang lưu…' : 'Lưu cấu hình'}
        </button>
        {notice && <p role="status">{notice}</p>}
      </form>
      <AdminAttendance />
    </>
  );
}
