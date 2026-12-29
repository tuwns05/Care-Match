import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { importLibrary } from './googleMaps';
import { readPosition } from './position';
import type { Coordinates } from './LocationFields';
export default function PinPicker({
  initial,
  onSelect,
  onClose,
}: {
  initial: Coordinates;
  onSelect: (address: string, point: Coordinates) => void;
  onClose: () => void;
}) {
  const container = useRef<HTMLDivElement>(null),
    search = useRef<HTMLDivElement>(null);
  const [origin] = useState(initial);
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, warn] = useState('');
  const map = useRef<google.maps.Map | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    let closed = false;
    const cancelPending = () => {
      generation.current++;
    };
    const host = search.current!;
    let release = () => {};
    async function init() {
      const { Map } = await importLibrary('maps');
      if (closed) return;
      const hasPoint = origin.lat !== '' && origin.lon !== '';
      const m = new Map(container.current!, {
        center: hasPoint ? { lat: +origin.lat, lng: +origin.lon } : { lat: 14.1, lng: 108 },
        zoom: hasPoint ? 17 : 5,
        fullscreenControl: false,
        streetViewControl: false,
        mapTypeControl: false,
        clickableIcons: false,
        gestureHandling: 'greedy',
      });
      map.current = m;
      const click = m.addListener('click', (e: google.maps.MapMouseEvent) => {
        if (e.latLng) m.panTo(e.latLng);
      });
      const drag = m.addListener('dragstart', () => {
        generation.current++;
        setBusy(false);
      });
      release = () => {
        click.remove();
        drag.remove();
      };
      setReady(true);
      const { PlaceAutocompleteElement } = await importLibrary('places');
      if (closed) return;
      const input = new PlaceAutocompleteElement({ includedRegionCodes: ['vn'] });
      input.placeholder = 'Tìm đường, tòa nhà, bệnh viện…';
      input.addEventListener('gmp-select', async (ev) => {
        const token = ++generation.current;
        const place = (
          ev as google.maps.places.PlacePredictionSelectEvent
        ).placePrediction.toPlace();
        setBusy(true);
        warn('');
        try {
          await place.fetchFields({ fields: ['location'] });
          if (closed || generation.current !== token) return;
          if (!place.location) throw new Error();
          m.setCenter(place.location);
          m.setZoom(18);
        } catch {
          if (!closed && token === generation.current)
            warn('Không xác định được địa điểm. Hãy kéo bản đồ để chọn.');
        } finally {
          if (!closed && token === generation.current) setBusy(false);
        }
      });
      host.append(input);
    }
    void init().catch(() => {
      if (!closed)
        warn('Không tải được Google Maps hoặc ô tìm kiếm. Có thể dùng GPS hay nhập tọa độ.');
    });
    return () => {
      closed = true;
      cancelPending();
      release();
      map.current = null;
      host.replaceChildren();
    };
  }, [origin]);
  async function choose(gps: boolean) {
    const m = map.current;
    if (!m) return;
    const token = ++generation.current;
    setBusy(true);
    warn('');
    try {
      if (gps) {
        const point = await readPosition();
        if (token !== generation.current) return;
        m.setCenter({ lat: point.lat, lng: point.lon });
        m.setZoom(18);
        return;
      }
      if ((m.getZoom() ?? 0) < 15) {
        warn('Phóng to bản đồ để ghim đúng lối vào.');
        return;
      }
      const location = m.getCenter()?.toJSON();
      if (!location) return;
      let address = '';
      try {
        const { Geocoder } = await importLibrary('geocoding');
        const { results } = await new Geocoder().geocode({ location });
        address = results[0]?.formatted_address ?? '';
      } catch {
        /* The user can provide a street address for an unnamed point. */
      }
      if (token !== generation.current || !m.getCenter()?.equals(location)) return;
      onSelect(address, { lat: location.lat.toFixed(6), lon: location.lng.toFixed(6) });
    } catch (e) {
      if (token === generation.current) warn(e instanceof Error ? e.message : 'Không thể định vị');
    } finally {
      if (token === generation.current) setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-xl border border-hairline p-3">
      <div
        ref={search}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault();
        }}
      />
      <div className="relative">
        <div
          ref={container}
          className="h-72 rounded-xl bg-surface"
          aria-label="Bản đồ điểm chăm sóc"
        />
        {ready && (
          <MapPin
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full text-white drop-shadow-md"
            fill="#b91c1c"
            size={38}
          />
        )}
      </div>
      <p className="text-sm">
        Kéo bản đồ để đầu ghim trỏ vào lối vào. Bấm xác nhận để dùng điểm này.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3 text-sm">
        <button type="button" onClick={onClose}>
          Hủy
        </button>
        <button type="button" disabled={busy || !ready} onClick={() => void choose(true)}>
          Tới vị trí GPS
        </button>
        <button
          type="button"
          disabled={busy || !ready}
          className="rounded-lg bg-accent px-3 py-2 text-white disabled:opacity-50"
          onClick={() => void choose(false)}
        >
          {busy ? 'Đang định vị…' : 'Xác nhận ghim'}
        </button>
      </div>
    </section>
  );
}
