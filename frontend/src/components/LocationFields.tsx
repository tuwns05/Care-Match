import { useState } from 'react';

export interface Coordinates {
  lat: string;
  lon: string;
}

export function readPosition(): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Trình duyệt không hỗ trợ định vị.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
      () => reject(new Error('Không thể lấy vị trí. Hãy bật quyền định vị và thử lại.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

export function LocationFields({
  value,
  onChange,
}: {
  value: Coordinates;
  onChange: (point: Coordinates) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function locate() {
    setLoading(true);
    setError('');
    try {
      const { lat, lon } = await readPosition();
      onChange({ lat: lat.toFixed(6), lon: lon.toFixed(6) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Hãy nhập tọa độ thủ công.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-[13px] font-medium text-ink">Vị trí trên bản đồ</legend>
      <p className="text-[13px] text-ink-secondary">
        Nhập tọa độ từ bản đồ. Chỉ dùng GPS nếu bạn đang ở đúng địa chỉ trên.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        {(['lat', 'lon'] as const).map((axis) => {
          const limit = axis === 'lat' ? 90 : 180;
          return (
            <label key={axis} className="min-w-28 flex-1 text-[13px] text-ink-secondary">
              {axis === 'lat' ? 'Vĩ độ' : 'Kinh độ'}
              <input
                type="number"
                step="any"
                min={-limit}
                max={limit}
                required
                value={value[axis]}
                onChange={(e) => onChange({ ...value, [axis]: e.target.value })}
                className="mt-1 h-10 w-full rounded-[9px] border border-hairline-strong bg-surface px-3 text-ink"
              />
            </label>
          );
        })}
        <button
          type="button"
          disabled={loading}
          onClick={locate}
          className="h-10 rounded-[9px] border border-hairline-strong px-3 text-[13px] text-accent-ink"
        >
          {loading ? 'Đang định vị…' : 'Lấy vị trí hiện tại'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-status-err">
          {error}
        </p>
      )}
    </fieldset>
  );
}
