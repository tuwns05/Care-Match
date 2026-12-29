export function chooseProvider(env: Record<string, string | undefined>) {
  const provider = env.VITE_MAP_PROVIDER?.trim().toLowerCase();
  const geo = env.VITE_GEOAPIFY_API_KEY?.trim();
  const google = env.VITE_GOOGLE_MAPS_API_KEY?.trim();
  if (provider === 'google') return google ? 'google' : null;
  if (provider === 'geoapify') return geo ? 'geoapify' : null;
  if (provider) return null;
  return geo ? 'geoapify' : google ? 'google' : null;
}
export const provider = chooseProvider(import.meta.env ?? {});
export const configured = !!provider;
export const locationUrl = (lat: number, lon: number) =>
  'https://www.google.com/maps/search/?api=1&query=' + lat + ',' + lon;
