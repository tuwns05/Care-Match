import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
export const key = import.meta.env.VITE_GEOAPIFY_API_KEY?.trim();
export function createGeoMap(host: HTMLDivElement, failed: () => void) {
  const map = L.map(host, { scrollWheelZoom: false });
  const tiles = L.tileLayer(
    'https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=' +
      encodeURIComponent(key),
    {
      maxZoom: 20,
      attribution:
        'Powered by <a href="https://www.geoapify.com/">Geoapify</a> | <a href="https://openmaptiles.org/">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> contributors',
    },
  );
  let loaded = 0;
  let errors = 0;
  tiles.on('loading', () => {
    loaded = 0;
    errors = 0;
  });
  tiles.on('tileload', () => {
    loaded++;
  });
  tiles.on('tileerror', () => {
    errors++;
  });
  tiles.on('load', () => {
    if (errors && !loaded) failed();
  });
  tiles.addTo(map);
  return map;
}
