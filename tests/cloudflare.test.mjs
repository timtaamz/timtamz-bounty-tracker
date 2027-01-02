import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNativeKvClient,
  handleCloudflareRequest,
  isDynamicRoute,
} from '../lib/cloudflare.js';

function fakeKv() {
  const map = new Map();
  return {
    map,
    async get(key) {
      return map.has(key) ? map.get(key) : null;
    },
    async put(key, value, opts) {
      map.set(key, value); this.lastOpts=opts;
    },
    async delete(key) {
      map.delete(key);
    },
  };
}

test('dynamic routes cover api, llms, changes, program pages', () => {
  for (const p of ['/api', '/api/data', '/auth/github', '/api/profile', '/llms.txt', '/changes', '/changes.xml', '/program/onidel']) {
    assert.equal(isDynamicRoute(p), true, p);
  }
  for (const p of ['/', '/index.html', '/app.js', '/style.css', '/favicon.svg']) {
    assert.equal(isDynamicRoute(p), false, p);
  }
});

test('native KV profile round-trip, conflict, isolation, delete', async () => {
  const kv = createNativeKvClient(fakeKv());
  const a = { provider: 'github', id: '1' };
  const b = { provider: 'google', id: '1' };
  assert.deepEqual(await kv.getProfile(a), { version: 0, updatedAt: null, profile: null });
  const saved = await kv.putProfile(a, { entries: { x: { note: 'hi' } } }, 0);
  assert.equal(saved.ok, true);
  assert.equal(saved.version, 1);
  const stale = await kv.putProfile(a, { entries: {} }, 0);
  assert.equal(stale.ok, false);
  assert.equal(stale.version, 1);
  assert.equal(stale.profile.entries.x.note, 'hi');
  assert.equal((await kv.getProfile(b)).profile, null);
  const del=await kv.deleteProfile(a,1);
  assert.equal(del.version,2);
  assert.equal((await kv.getProfile(a)).profile,null);
  const id='a'.repeat(43);
  await kv.saveAuth('state',id,{state:'s'},600);
  assert.deepEqual(await kv.takeAuth('state',id),{state:'s'});
  assert.equal(await kv.takeAuth('state',id),null);
});

test('adapter serves auth/me and rejects anonymous profile', async () => {
  const env = { TIMTAMZ_KV: fakeKv(), TIMTAMZ_BASE_URL: 'https://timtamz-bounty-tracker.pages.dev' };
  const me = await handleCloudflareRequest(
    new Request('https://timtamz-bounty-tracker.pages.dev/api/auth/me'),
    env,
  );
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), { user: null, providers: [] });
  assert.equal(me.headers.get('x-content-type-options'), 'nosniff');

  const profile = await handleCloudflareRequest(
    new Request('https://timtamz-bounty-tracker.pages.dev/api/profile'),
    env,
  );
  assert.equal(profile.status, 401);
});

test('adapter reports login not configured without OAuth secrets', async () => {
  const res = await handleCloudflareRequest(
    new Request('https://timtamz-bounty-tracker.pages.dev/auth/github'),
    { TIMTAMZ_KV: fakeKv() },
  );
  assert.equal(res.status, 503);
});
