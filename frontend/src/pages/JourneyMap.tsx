import { useRef, useEffect } from 'react';
import type { Journey } from '../api/bookings.api';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
export default function JourneyMap({ data }: { data: Extract<Journey, { trip: number }> }) {
  const ref = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const fit = useRef(true);
  useEffect(() => {
    const m = L.map(ref.current!, { scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    map.current = m;
    fit.current = true;
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const m = map.current!;
    const group = L.layerGroup().addTo(m);
    const pos: [number, number] = [data.point.lat, data.point.lon];
    L.circleMarker(pos, { radius: 8, color: '#0369a1', fillOpacity: 1 })
      .bindTooltip('Nhân viên')
      .addTo(group);
    L.circleMarker(data.destination, { radius: 8, color: '#166534', fillOpacity: 1 })
      .bindTooltip('Điểm chăm sóc')
      .addTo(group);
    if (data.line.length) L.polyline(data.line, { color: '#0369a1', weight: 4 }).addTo(group);
    if (fit.current) {
      m.fitBounds([pos, data.destination, ...data.line], { padding: [24, 24], maxZoom: 16 });
      fit.current = false;
    }
    return () => {
      group.remove();
    };
  }, [data]);
  return (
    <div
      role="region"
      aria-label="Bản đồ hành trình nhân viên"
      className="relative z-0 h-64 rounded-lg"
      ref={ref}
    />
  );
}
