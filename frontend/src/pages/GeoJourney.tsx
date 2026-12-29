import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { createGeoMap } from '../components/geoMap';
import type { Journey } from '../api/bookings.api';
export default function GeoJourney({
  data,
  fail,
}: {
  data: Extract<Journey, { trip: number }>;
  fail: (v: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  useEffect(() => {
    const m = createGeoMap(host.current!, () => fail(true));
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, [fail]);
  useEffect(() => {
    const m = map.current!;
    const start: [number, number] = [data.point.lat, data.point.lon];
    const group = L.layerGroup().addTo(m);
    if (data.line.length) L.polyline(data.line, { color: '#0369a1', weight: 4 }).addTo(group);
    [start, data.destination].forEach((p, i) =>
      L.circleMarker(p, {
        radius: 8,
        fillOpacity: 1,
        fillColor: i ? '#166534' : '#0369a1',
        color: 'white',
        weight: 2,
      })
        .bindTooltip(i ? 'Điểm chăm sóc' : 'Nhân viên')
        .addTo(group),
    );
    if (!m.getZoom())
      m.fitBounds([start, data.destination, ...data.line], { padding: [26, 26], maxZoom: 17 });
    return () => {
      group.remove();
    };
  }, [data]);
  return (
    <div
      ref={host}
      className="relative z-0 h-64 rounded-lg"
      role="region"
      aria-label="Bản đồ hành trình nhân viên"
    />
  );
}
