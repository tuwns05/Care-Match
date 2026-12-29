import { readPosition } from './position';
import { useEffect, useState, lazy, Suspense } from 'react';
import { apiRequest } from '../api/client';
import { configured, locationUrl, provider } from './mapConfig';
const PinPicker =
  provider === 'geoapify'
    ? lazy(() => import('./GeoPinPicker'))
    : lazy(() => import('./PinPicker'));

export interface Coordinates {
  lat: string;
  lon: string;
}

type Place = { address: string; lat: number; lon: number };
type Saved = Place & { id: string; label: string; isDefault: boolean };
type Book = { saved: Saved[]; recent: Place[] };
const path = '/bookings/addresses';
const field = 'h-11 w-full rounded-lg border border-hairline-strong bg-page px-3 text-sm';
const btn =
  'rounded-lg border border-hairline-strong px-3 py-2 text-sm font-medium disabled:opacity-50';
export function LocationFields({
  value,
  onChange,
  address,
  setAddress,
  customer = false,
}: {
  value: Coordinates;
  onChange: (p: Coordinates) => void;
  address: string;
  setAddress: (s: string) => void;
  customer?: boolean;
}) {
  const [book, setBook] = useState<Book>({ saved: [], recent: [] });
  const [open, toggle] = useState(false),
    [manual, edit] = useState(!configured);
  const [busy, setBusy] = useState(false),
    [notice, notify] = useState('');
  const [label, name] = useState(''),
    [preferred, prefer] = useState(false);
  const [confirm, requireConfirm] = useState(false);
  const [loading, load] = useState(customer);
  const valid =
    value.lat.trim() !== '' &&
    value.lon.trim() !== '' &&
    Math.abs(+value.lat) <= 90 &&
    Math.abs(+value.lon) <= 180;
  function select(place: Place) {
    requireConfirm(false);
    setAddress(place.address);
    onChange({ lat: String(place.lat), lon: String(place.lon) });
    toggle(false);
    notify('');
  }
  useEffect(() => {
    if (!customer) return;
    let active = true;
    apiRequest<Book>(path)
      .then((data) => {
        if (!active) return;
        setBook(data);
        const d = data.saved.find((s) => s.isDefault);
        if (d) {
          setAddress(d.address);
          onChange({ lat: String(d.lat), lon: String(d.lon) });
        }
      })
      .catch(() => {
        if (active) notify('Chưa tải được sổ địa chỉ. Bạn vẫn có thể chọn điểm mới.');
      })
      .finally(() => {
        if (active) load(false);
      });
    return () => {
      active = false;
    };
  }, [customer, onChange, setAddress]);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    notify('');
    try {
      await task();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Không thực hiện được yêu cầu');
    } finally {
      setBusy(false);
    }
  }
  async function update(place?: Saved, remove = false) {
    if (remove && !window.confirm('Xóa địa chỉ đã lưu? Lịch sử đặt ca vẫn giữ nguyên.')) return;
    await run(async () => {
      await apiRequest(
        remove ? path + '/' + place!.id : path,
        remove
          ? { method: 'DELETE' }
          : {
              method: 'POST',
              body: {
                label: place?.label ?? label.trim(),
                address: place?.address ?? address.trim(),
                lat: place?.lat ?? +value.lat,
                lon: place?.lon ?? +value.lon,
                makeDefault: !!place || preferred,
              },
            },
      );
      setBook(await apiRequest<Book>(path));
      name('');
      prefer(false);
      if (place && !remove) select(place);
      notify(remove ? 'Đã xóa địa chỉ đã lưu.' : 'Đã cập nhật sổ địa chỉ.');
    });
  }
  return (
    <fieldset disabled={busy || loading} className="min-w-0 space-y-3">
      <legend className="font-medium">
        {customer ? 'Địa chỉ thực hiện chăm sóc' : 'Địa chỉ hoạt động'}
      </legend>
      {customer && book.saved.length > 0 && (
        <div className="space-y-2">
          {book.saved.map((s) => (
            <div
              key={s.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-hairline p-3 text-sm"
            >
              <button type="button" className="min-w-40 flex-1 text-left" onClick={() => select(s)}>
                <strong>
                  {s.label}
                  {s.isDefault ? ' · Mặc định' : ''}
                </strong>
                <span className="block break-words">{s.address}</span>
              </button>
              {!s.isDefault && (
                <button type="button" className="text-accent-ink" onClick={() => void update(s)}>
                  Đặt mặc định
                </button>
              )}
              <button
                type="button"
                aria-label={'Xóa ' + s.label}
                onClick={() => void update(s, true)}
              >
                Xóa
              </button>
            </div>
          ))}
        </div>
      )}
      {customer && book.recent.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm">Địa chỉ đặt gần đây</summary>
          {book.recent.map((r, i) => (
            <button
              key={i}
              type="button"
              className="block py-2 text-left text-sm text-accent-ink"
              onClick={() => select(r)}
            >
              {r.address}
            </button>
          ))}
        </details>
      )}
      {open ? (
        <Suspense fallback={<p>Đang mở bản đồ…</p>}>
          <PinPicker
            initial={value}
            onClose={() => toggle(false)}
            onSelect={(text, point) => {
              requireConfirm(false);
              setAddress(text);
              onChange(point);
              toggle(false);
              edit(false);
              notify(text ? '' : 'Nhập địa chỉ cho điểm đã ghim.');
            }}
          />
        </Suspense>
      ) : (
        <div className="flex flex-wrap gap-2">
          {!configured && (
            <a
              className={btn}
              target="_blank"
              rel="noreferrer"
              href={
                'https://www.google.com/maps/search/?api=1&query=' +
                encodeURIComponent(address.trim() || 'Việt Nam')
              }
            >
              Mở Google Maps
            </a>
          )}
          {configured && (
            <button type="button" className={btn} onClick={() => toggle(true)}>
              Tìm và ghim trên {provider === 'google' ? 'Google Maps' : 'Geoapify'}
            </button>
          )}
          <button
            type="button"
            className={btn}
            onClick={() =>
              void run(async () => {
                const point = await readPosition();
                onChange({ lat: String(point.lat), lon: String(point.lon) });
                requireConfirm(false);
                setAddress('');
                notify('Đã lấy GPS. Nhập địa chỉ tương ứng.');
              })
            }
          >
            Lấy vị trí hiện tại
          </button>
          {configured && (
            <button type="button" className={btn} onClick={() => edit(!manual)}>
              Tọa độ
            </button>
          )}
        </div>
      )}
      <input
        className={field}
        aria-label="Địa chỉ"
        ref={(el) =>
          el?.setCustomValidity(open ? 'Hãy xác nhận ghim hoặc hủy trước khi tiếp tục.' : '')
        }
        placeholder="Số nhà, đường, phường/xã, tỉnh/thành"
        value={address}
        required
        maxLength={500}
        onChange={(e) => {
          if (valid && address.trim()) requireConfirm(true);
          setAddress(e.target.value);
        }}
      />
      {confirm && valid && (
        <label className="block text-sm">
          <input type="checkbox" required onChange={() => requireConfirm(false)} /> Địa chỉ đã sửa
          vẫn đúng với điểm đã chọn
        </label>
      )}
      {manual && (
        <div className="flex gap-3">
          {(['lat', 'lon'] as const).map((axis) => (
            <label key={axis} className="flex-1 text-sm">
              {axis === 'lat' ? 'Vĩ độ' : 'Kinh độ'}
              <input
                className={field}
                type="number"
                step="any"
                required
                min={axis === 'lat' ? -90 : -180}
                max={axis === 'lat' ? 90 : 180}
                value={value[axis]}
                onChange={(e) => onChange({ ...value, [axis]: e.target.value })}
              />
            </label>
          ))}
        </div>
      )}
      {valid ? (
        <p className="text-xs">
          Điểm đã chọn ·{' '}
          <a
            className="underline"
            href={locationUrl(+value.lat, +value.lon)}
            target="_blank"
            rel="noreferrer"
          >
            Xem trên Google Maps
          </a>
          . Nếu đổi địa điểm, hãy ghim lại.
        </p>
      ) : (
        <p className="text-sm">Chọn vị trí chính xác để tìm nhân viên gần bạn.</p>
      )}
      {customer && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Lưu địa chỉ này</summary>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <input
              className={field}
              aria-label="Tên gợi nhớ"
              placeholder="Nhà mẹ, nhà riêng, bệnh viện…"
              value={label}
              maxLength={60}
              onChange={(e) => name(e.target.value)}
            />
            <label>
              <input
                type="checkbox"
                checked={preferred}
                onChange={(e) => prefer(e.target.checked)}
              />{' '}
              Đặt mặc định
            </label>
            <button
              className={btn}
              disabled={confirm || !valid || !address.trim() || !label.trim() || open}
              type="button"
              onClick={() => void update()}
            >
              Lưu
            </button>
          </div>
        </details>
      )}
      <div role="status" className="text-sm">
        {loading ? 'Đang tải sổ địa chỉ…' : notice}
      </div>
    </fieldset>
  );
}
