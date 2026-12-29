import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseProvider } from '../src/components/mapConfig.ts';
import { lookup } from '../src/components/geoapify.ts';
const both = { VITE_GEOAPIFY_API_KEY: 'geo', VITE_GOOGLE_MAPS_API_KEY: 'google' };
test('Geoapify by default, preserve Google-only setups and explicit choice', () => {
  assert.equal(chooseProvider(both), 'geoapify');
  assert.equal(chooseProvider({ ...both, VITE_MAP_PROVIDER: 'google' }), 'google');
  assert.equal(chooseProvider({ VITE_GOOGLE_MAPS_API_KEY: 'x' }), 'google');
});
test('missing or invalid provider never sends data to another service', () => {
  assert.equal(chooseProvider({}), null);
  assert.equal(
    chooseProvider({ ...both, VITE_MAP_PROVIDER: 'geoapify', VITE_GEOAPIFY_API_KEY: ' ' }),
    null,
  );
  assert.equal(chooseProvider({ ...both, VITE_MAP_PROVIDER: 'typo' }), null);
});
test('autocomplete restricts results to Vietnam, reverse uses lon, and invalid points are skipped', async (t) => {
  const point = { lat: 10, lon: 106, formatted: 'Điểm mẫu' };
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ results: [point, { ...point, lat: 97 }] }),
  );
  const signal = new AbortController().signal;
  assert.deepEqual(await lookup('key', 'Hà Nội & Huế', signal), [point]);
  const url = new URL(mock.mock.calls[0].arguments[0]);
  assert.equal(url.searchParams.get('filter'), 'countrycode:vn');
  assert.equal(url.searchParams.get('text'), 'Hà Nội & Huế');
  assert.equal(mock.mock.calls[0].arguments[1].signal, signal);
  await lookup('key', point, signal);
  const reverse = new URL(mock.mock.calls[1].arguments[0]);
  assert.equal(reverse.pathname, '/v1/geocode/reverse');
  assert.equal(reverse.searchParams.get('lon'), '106');
  assert.equal(reverse.searchParams.get('lat'), '10');
});
test('rate limiting shows a readable error', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
  await assert.rejects(lookup('key', 'Huế', new AbortController().signal), /giới hạn/);
});
