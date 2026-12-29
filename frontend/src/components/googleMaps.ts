import { importLibrary, setOptions } from '@googlemaps/js-api-loader';
import { provider } from './mapConfig';
if (provider === 'google')
  setOptions({
    key: import.meta.env.VITE_GOOGLE_MAPS_API_KEY.trim(),
    language: 'vi',
    region: 'VN',
    v: 'weekly',
  });
export { importLibrary };
