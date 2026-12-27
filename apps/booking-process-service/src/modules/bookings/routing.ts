import type { BookingEntity as Booking } from './entities/booking.entity';
import { travel } from './instant.policy';

type Point = { lat: number; lon: number };
const coords = (p: Point) => p.lon + ',' + p.lat;
const target = (b: Booking) => ({ lat: Number(b.serviceLat), lon: Number(b.serviceLon) });
const minutes = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));
async function request(path: string) {
  const base = process.env.OSRM_URL?.replace(/\/+$/, '');
  if (!base) return;
  try {
    const response = await fetch(base + path, {
      signal: AbortSignal.timeout(2000),
      redirect: 'error',
    });
    if (!response.ok) return;
    const data = await response.json();
    if (data?.code === 'Ok') return data;
  } catch {
    /* Timeout or network failure: keep GPS estimates. */
  }
}
export async function matrix(points: Point[], b: Booking) {
  if (!points.length) return [];
  const locations = [...points, target(b)].map(coords).join(';');
  const sources = points.map((_, i) => i).join(';');
  const result = await request(
    '/table/v1/driving/' + locations + '?sources=' + sources + '&destinations=' + points.length,
  );
  return points.map((p, index) => {
    const seconds = result?.durations?.[index]?.[0];
    if (seconds === null) return { trip: Infinity, routed: false };
    if (Number.isFinite(seconds) && seconds >= 0) return { trip: minutes(seconds), routed: true };
    return { trip: travel(p.lat, p.lon, b), routed: false };
  });
}
export async function route(p: Point, b: Booking) {
  const result = await request(
    '/route/v1/driving/' +
      coords(p) +
      ';' +
      coords(target(b)) +
      '?overview=simplified&geometries=geojson',
  );
  const path = result?.routes?.[0];
  const line = path?.geometry?.coordinates;
  if (
    Number.isFinite(path?.duration) &&
    path.duration >= 0 &&
    Array.isArray(line) &&
    line.length >= 2 &&
    line.every((v) => Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]))
  )
    return { trip: minutes(path.duration), line: line.map(([lon, lat]) => [lat, lon]) };
  return { trip: travel(p.lat, p.lon, b), line: [] };
}
