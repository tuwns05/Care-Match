import { useEffect, useRef, useState } from 'react';
import type L from 'leaflet';
import { MapPin } from 'lucide-react';
import { createGeoMap, key } from './geoMap';
import { lookup, type Suggestion } from './geoapify';
import { readPosition } from './position';
import type { Coordinates } from './LocationFields';

export default function GeoPinPicker({
  initial,
  onClose,
  onSelect,
}: {
  initial: Coordinates;
  onClose: () => void;
  onSelect: (address: string, point: Coordinates) => void;
}) {
  const [origin] = useState(initial);
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const [query, setQuery] = useState('');
  const [results, show] = useState<Suggestion[]>([]);
  const [message, warn] = useState('');
  const [failed, fail] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const m = createGeoMap(host.current!, () => fail(true));
    map.current = m;
    const lat = Number(origin.lat),
      lon = Number(origin.lon);
    if (origin.lat.trim() && origin.lon.trim() && Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
      m.setView([lat, lon], 17);
    else m.setView([14.1, 108], 5);
    const cancel = () => {
      pending.current?.abort();
      setBusy(false);
    };
    m.on('movestart', cancel);
    m.on('click', (e) => m.panTo(e.latlng, { animate: false }));
    return () => {
      pending.current?.abort();
      m.off('movestart', cancel);
      m.remove();
      map.current = null;
    };
  }, [origin]);
  useEffect(() => {
    if (query.trim().length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const list = await lookup(key, query, controller.signal);
        if (controller.signal.aborted) return;
        show(list);
        if (!list.length) warn('Không có kết quả. Hãy thử tên đường hoặc kéo bản đồ.');
      } catch (e) {
        if (!controller.signal.aborted)
          warn(e instanceof Error ? e.message : 'Không tìm được địa chỉ.');
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  function reset(text = '') {
    setQuery(text);
    show([]);
    warn('');
  }
  async function choose(gps: boolean) {
    const m = map.current!;
    reset();
    if (!gps && m.getZoom() < 15) {
      warn('Phóng to bản đồ để ghim đúng lối vào.');
      return;
    }
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    try {
      if (gps) {
        const point = await readPosition();
        if (!signal.aborted) m.setView([point.lat, point.lon], 18, { animate: false });
        return;
      }
      const { lat, lng } = m.getCenter().wrap();
      let address = '';
      try {
        address = (await lookup(key, { lat, lon: lng }, signal))[0]?.formatted ?? '';
      } catch {
        /* Still allow manual address entry after pinning. */
      }
      if (!signal.aborted) onSelect(address, { lat: lat.toFixed(6), lon: lng.toFixed(6) });
    } catch (e) {
      if (!signal.aborted) warn(e instanceof Error ? e.message : 'Không thể định vị.');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-xl border border-hairline p-3 text-sm">
      <input
        className="h-11 w-full rounded-lg border border-hairline-strong bg-page px-3"
        aria-label="Tìm địa chỉ tại Việt Nam"
        placeholder="Tìm đường, tòa nhà, bệnh viện…"
        autoComplete="off"
        value={query}
        disabled={busy || failed}
        onChange={(e) => reset(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault();
        }}
      />
      {results.map((r, i) => (
        <button
          key={i}
          type="button"
          className="block w-full rounded-lg p-2 text-left hover:bg-surface"
          onClick={() => {
            reset();
            map.current?.setView([r.lat, r.lon], 18, { animate: false });
          }}
        >
          {r.formatted}
        </button>
      ))}
      <div className="relative isolate">
        <div
          ref={host}
          className="relative z-0 h-72 rounded-xl"
          aria-label="Bản đồ điểm chăm sóc"
        />
        <MapPin
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full text-white drop-shadow-md"
          fill="#b91c1c"
          size={38}
        />
      </div>
      {failed ? (
        <p role="alert">Không tải được bản đồ. Hãy đóng và dùng GPS hoặc nhập tọa độ.</p>
      ) : (
        <p>Kéo bản đồ để đầu ghim trỏ vào lối vào rồi xác nhận.</p>
      )}
      {message && <p role="alert">{message}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onClose}>
          Hủy
        </button>
        <button type="button" disabled={busy || failed} onClick={() => void choose(true)}>
          Tới vị trí GPS
        </button>
        <button
          type="button"
          disabled={busy || failed}
          className="rounded-lg bg-accent px-3 py-2 text-white disabled:opacity-50"
          onClick={() => void choose(false)}
        >
          {busy ? 'Đang định vị…' : 'Xác nhận ghim'}
        </button>
      </div>
    </section>
  );
}
