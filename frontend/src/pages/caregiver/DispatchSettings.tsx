import { useEffect, useState } from 'react';
import { bookingsApi, type Preferences } from '../../api/bookings.api';
import { catalogApi } from '../../api/catalog.api';

export function DispatchSettings() {
  const [radiusCap, setRadiusCap] = useState<number>();
  const [prefs, set] = useState<Preferences>();
  const [score, showScore] = useState('');
  const [services, list] = useState<{ id: string; name: string }[]>([]);
  const [message, notify] = useState('');
  useEffect(() => {
    bookingsApi
      .rules()
      .then((r) => setRadiusCap(r.radius))
      .catch(() => notify('Không tải được giới hạn bán kính'));
    bookingsApi
      .preferences()
      .then((r) => {
        set(r.settings);
        showScore(
          'Uy tín ' +
            r.reputation +
            '/100' +
            (r.lockedUntil && Date.parse(r.lockedUntil) > Date.now()
              ? ' · Tạm khóa tự động đến ' + new Date(r.lockedUntil).toLocaleString('vi-VN')
              : ''),
        );
      })
      .catch(() => notify('Không tải được cấu hình nhận ca'));
    catalogApi
      .listServices(1, 100)
      .then((r) => list(r.items))
      .catch(() => notify('Không tải được dịch vụ'));
  }, []);
  return (
    <details className="rounded-xl border border-hairline bg-page p-4">
      <summary className="cursor-pointer text-sm font-medium">
        Tùy chọn nhận ca · {prefs?.auto ? 'Tự động' : 'Thủ công'}{' '}
        <span className="text-ink-secondary">{score}</span>
      </summary>
      {prefs && (
        <form
          className="mt-4 space-y-4 text-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            notify('Đang lưu…');
            try {
              const saved = await bookingsApi.savePreferences({
                ...prefs,
                radius: Math.min(prefs.radius, radiusCap ?? 100),
              });
              set(saved.settings);
              notify('Đã lưu. Các ca đã xác nhận vẫn giữ nguyên');
            } catch (e) {
              notify(e instanceof Error ? e.message : 'Không lưu được');
            }
          }}
        >
          {(
            [
              ['auto', 'Tự động nhận ca đủ điều kiện'],
              ['manualFallback', 'Nhận lời mời thủ công ngoài điều kiện tự động'],
              ['recurring', 'Nhận lịch lặp theo tuần'],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={prefs[k]}
                onChange={(e) => set({ ...prefs, [k]: e.target.checked })}
              />
              {label}
            </label>
          ))}
          <label className="block">
            Bán kính nhận ca (km) {radiusCap && '· Tối đa ' + radiusCap + ' km'}
            <input
              className="ml-2 w-24 rounded-lg border border-hairline px-3 py-2"
              type="number"
              required
              min={1}
              max={radiusCap ?? 100}
              value={Math.min(prefs.radius, radiusCap ?? 100)}
              onChange={(e) => set({ ...prefs, radius: Number(e.target.value) })}
            />
          </label>
          {prefs.auto && (
            <>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {(
                  [
                    ['notice', 'Báo trước (phút)', 0, 86400],
                    ['from', 'Từ giờ (0–23)', 0, 23],
                    ['until', 'Đến giờ (1–24)', 1, 24],
                  ] as const
                ).map(([k, label, min, max]) => {
                  const factor = k === 'from' || k === 'until' ? 60 : 1;
                  return (
                    <label key={k}>
                      {label}
                      <input
                        className="mt-1 block h-10 w-full rounded-lg border border-hairline px-3"
                        type="number"
                        required
                        min={min}
                        max={max}
                        value={prefs[k] / factor}
                        onChange={(e) => set({ ...prefs, [k]: Number(e.target.value) * factor })}
                      />
                    </label>
                  );
                })}
              </div>
              <fieldset className="flex flex-wrap gap-4">
                <legend className="mb-2">
                  Dịch vụ tự động nhận · Để trống để chọn tất cả dịch vụ đủ chuyên môn
                </legend>
                {services.map((s) => (
                  <label key={s.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={prefs.services.includes(s.id)}
                      onChange={(e) =>
                        set({
                          ...prefs,
                          services: e.target.checked
                            ? [...prefs.services, s.id]
                            : prefs.services.filter((id) => id !== s.id),
                        })
                      }
                    />
                    {s.name}
                  </label>
                ))}
              </fieldset>
            </>
          )}
          <button className="rounded-lg bg-accent px-4 py-2 text-white">Lưu cách nhận ca</button>
        </form>
      )}
      {message && (
        <p role="status" className="mt-2 text-sm">
          {message}
        </p>
      )}
    </details>
  );
}
