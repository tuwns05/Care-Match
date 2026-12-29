import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { Journey } from '../api/bookings.api';
import { configured, locationUrl, provider } from '../components/mapConfig';
const GeoJourney = lazy(() => import('./GeoJourney'));
export default function JourneyMap({ data }: { data: Extract<Journey, { trip: number }> }) {
  const ref = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const [failed, fail] = useState(!configured);
  useEffect(() => {
    if (failed || provider !== 'google') return;
    let closed = false;
    const layers: (google.maps.Circle | google.maps.Polyline)[] = [];
    async function draw() {
      const { importLibrary } = await import('../components/googleMaps');
      const { Map, Circle, Polyline } = await importLibrary('maps');
      if (closed) return;
      const start = { lat: data.point.lat, lng: data.point.lon };
      const end = { lat: data.destination[0], lng: data.destination[1] };
      const path = data.line.map(([lat, lng]) => ({ lat, lng }));
      if (!map.current) {
        map.current = new Map(ref.current!, {
          center: start,
          zoom: 16,
          streetViewControl: false,
          mapTypeControl: false,
        });
        const bounds = new google.maps.LatLngBounds();
        for (const p of [start, end, ...path]) bounds.extend(p);
        map.current.fitBounds(bounds, 36);
      }
      const m = map.current;
      if (path.length)
        layers.push(new Polyline({ map: m, path, strokeColor: '#0369a1', strokeWeight: 4 }));
      for (const [i, center] of [start, end].entries())
        layers.push(
          new Circle({
            map: m,
            center,
            radius: 16,
            fillColor: i ? '#166534' : '#0369a1',
            fillOpacity: 1,
            strokeColor: 'white',
            strokeWeight: 2,
          }),
        );
    }
    void draw().catch(() => {
      if (!closed) fail(true);
    });
    return () => {
      closed = true;
      layers.forEach((layer) => layer.setMap(null));
    };
  }, [data, failed]);
  return (
    <div className="space-y-2 text-sm">
      {!failed && provider === 'geoapify' && (
        <Suspense fallback={<p>Đang mở bản đồ…</p>}>
          <GeoJourney data={data} fail={fail} />
        </Suspense>
      )}
      {!failed && provider === 'google' && (
        <div
          role="region"
          aria-label="Bản đồ hành trình nhân viên"
          className="relative z-0 h-64 rounded-lg"
          ref={ref}
        />
      )}
      <div className="flex gap-4">
        <a
          className="text-sky-700 underline"
          href={locationUrl(data.point.lat, data.point.lon)}
          target="_blank"
          rel="noreferrer"
        >
          Vị trí nhân viên
        </a>
        <a
          className="text-green-800 underline"
          href={locationUrl(...data.destination)}
          target="_blank"
          rel="noreferrer"
        >
          Điểm chăm sóc
        </a>
      </div>
    </div>
  );
}
