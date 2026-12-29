export type Suggestion = { formatted: string; lat: number; lon: number };
export async function lookup(
  key: string,
  query: string | { lat: number; lon: number },
  signal: AbortSignal,
): Promise<Suggestion[]> {
  const params = new URLSearchParams({ apiKey: key, lang: 'vi', format: 'json' });
  const search = typeof query === 'string';
  if (search) {
    params.set('text', query.trim());
    params.set('filter', 'countrycode:vn');
    params.set('limit', '5');
  } else {
    params.set('lat', String(query.lat));
    params.set('lon', String(query.lon));
  }
  const res = await fetch(
    'https://api.geoapify.com/v1/geocode/' + (search ? 'autocomplete' : 'reverse') + '?' + params,
    { signal },
  );
  if (!res.ok)
    throw new Error(
      res.status === 429
        ? 'Đã đạt giới hạn tra cứu. Hãy thử lại sau.'
        : 'Không tra cứu được địa chỉ. Bạn vẫn có thể ghim thủ công.',
    );
  const { results } = await res.json();
  return results.filter(
    (r: Suggestion) =>
      r &&
      typeof r.formatted === 'string' &&
      r.formatted.trim() &&
      Number.isFinite(r.lat) &&
      Math.abs(r.lat) <= 90 &&
      Number.isFinite(r.lon) &&
      Math.abs(r.lon) <= 180,
  );
}
