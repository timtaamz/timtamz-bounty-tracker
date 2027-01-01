// Auth + KV profile tests (node:test, no dependencies, no network).
// Provider and KV HTTP calls are faked; handler tests inject an
// in-memory KV stub at the lib/kv.js client interface.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';

import {
  startLogin,
  completeLogin,
  readSession,
  createSession,
  revokeSession,
  listDeviceSessions,
  revokeAllSessions,
  parseCookies,
} from '../lib/auth.js';
import { createKvClient, kvConfigured, kvRestConfig, profileKey, validateProfileWrite } from '../lib/kv.js';
import { DEFAULT_BASE, baseUrl, handleRequest } from '../lib/handler.js';

const SECRET = 'test-session-secret-at-least-32-chars-long';
const ENV = {
  GITHUB_CLIENT_ID: 'gh-id',
  GITHUB_CLIENT_SECRET: 'gh-secret',
  GOOGLE_CLIENT_ID: 'go-id',
  GOOGLE_CLIENT_SECRET: 'go-secret',
  TWITTER_CLIENT_ID: 'x-id',
  TWITTER_CLIENT_SECRET: 'x-secret',
  TIMTAMZ_KV_REST_API_URL: 'https://kv.example.test',
  TIMTAMZ_KV_REST_API_TOKEN: 'kv-token',
};
const BASE = 'https://timtamz-bounty-tracker.vercel.app';
const USER_A = { provider: 'github', id: '111', name: 'A', username: 'a', avatar: '' };
const USER_B = { provider: 'google', id: '222', name: 'B', username: 'b', avatar: '' };

const authStore=()=>{const m=new Map(),sessions=new Map();return{m,async saveAuth(k,id,v){m.set(k+id,structuredClone(v))},async getAuth(k,id){return m.get(k+id)||null},async takeAuth(k,id){const v=m.get(k+id)||null;m.delete(k+id);return v},async deleteAuth(k,id){m.delete(k+id)},async listSessions(u){return sessions.get(u.provider+u.id)||[]},async addSession(u,r){sessions.set(u.provider+u.id,[...(sessions.get(u.provider+u.id)||[]),r])},async removeSession(u,id){sessions.set(u.provider+u.id,(sessions.get(u.provider+u.id)||[]).filter(r=>r.id!==id))},async clearSessions(u){sessions.delete(u.provider+u.id)}}};
const jsonResponse = (data, ok = true) => ({ ok, json: async () => data });

// ---------- session cookie ----------
test('server session cookie is opaque, 30d, revocable', async () => {
  const store=authStore();
  const {session,cookie:header}=await createSession(USER_A,store,ENV);
  assert.match(header,/^timtamz_session=/);assert.match(header,/HttpOnly/);assert.match(header,/Secure/);assert.match(header,/SameSite=Lax/);assert.match(header,/Max-Age=2592000/);
  assert.ok(!header.includes(USER_A.id));
  const req={headers:{cookie:header.split(';')[0]}};
  const read=await readSession(req,store,ENV);
  assert.deepEqual(read.user,USER_A);assert.equal(read.binding,session.binding);
  await revokeSession(req,store,ENV);
  assert.equal(await readSession(req,store,ENV),null);
  assert.equal(await readSession({headers:{}},store,ENV),null);
});

// ---------- OAuth start / callback ----------
test('startLogin builds provider URLs; all providers PKCE S256', async () => {
  const store=authStore();const gh = await startLogin('github', BASE, store, ENV);
  const ghUrl = new URL(gh.url);
  assert.equal(ghUrl.origin + ghUrl.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(ghUrl.searchParams.get('redirect_uri'), `${BASE}/auth/github/callback`);
  assert.ok(ghUrl.searchParams.get('state'));assert.equal(ghUrl.searchParams.get('scope'),null);
  const goUrl=new URL((await startLogin('google',BASE,store,ENV)).url);assert.equal(goUrl.searchParams.get('redirect_uri'),`${BASE}/auth/google/callback`);assert.equal(goUrl.searchParams.get('scope'),'openid profile');assert.equal(goUrl.searchParams.get('prompt'),'select_account');assert.equal(goUrl.searchParams.get('code_challenge_method'),'S256');
  assert.match(gh.setCookie, /timtamz_oauth_state=/);
  assert.match(gh.setCookie, /HttpOnly; Secure; SameSite=Lax/);

  const x = await startLogin('twitter', BASE, store, ENV);
  const xUrl = new URL(x.url);
  assert.equal(xUrl.searchParams.get('redirect_uri'), `${BASE}/auth/twitter/callback`);
  assert.equal(xUrl.searchParams.get('scope'),'users.read tweet.read');assert.equal(xUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(xUrl.searchParams.get('code_challenge').length >= 43);

  await assert.rejects(startLogin('github', BASE, store, {}), /not configured/);
  await assert.rejects(startLogin('nope', BASE, store, ENV), /unknown provider/);
});

test('completeLogin exchanges the code and normalizes each provider user', async () => {
  const cases = {
    github: [{ access_token: 't' }, { id: 42, login: 'tamz', name: 'Tamz', avatar_url: 'https://a/x.png' }, '42', 'tamz'],
    google: [{ access_token: 't' }, { sub: '99', name: 'Tamz', picture: '' }, '99', ''],
    twitter: [{ access_token: 't' }, { data: { id: '7', name: 'Tamz', username: 'tamz' } }, '7', 'tamz'],
  };
  for (const [provider, [token, rawUser, id, username]] of Object.entries(cases)) {
    const store=authStore();const { url, setCookie } = await startLogin(provider, BASE, store, ENV);
    const state = new URL(url).searchParams.get('state');
    const calls = [];
    const fetchImpl = async (target, options = {}) => {
      calls.push({ target, options });
      return jsonResponse(calls.length === 1 ? token : rawUser);
    };
    const req = { headers: { cookie: setCookie.split(';')[0] } };
    const user = await completeLogin(provider, { code: 'code-1', state }, req, BASE, {
      env: ENV,
      fetchImpl, store,
    });
    assert.equal(user.provider, provider);
    assert.equal(user.id, id);
    assert.equal(user.username, username);
    assert.ok(new URLSearchParams(calls[0].options.body).get('code_verifier'), provider+' verifier');
    if (provider === 'twitter') {
      // X token exchange: HTTP Basic client auth + PKCE verifier.
      assert.match(calls[0].options.headers.Authorization, /^Basic /);
      assert.ok(new URLSearchParams(calls[0].options.body).get('code_verifier'));
    }
  }
});

test('completeLogin rejects a mismatched state', async () => {
  const store=authStore();const { setCookie } = await startLogin('github', BASE, store, ENV);
  const req = { headers: { cookie: setCookie.split(';')[0] } };
  await assert.rejects(
    completeLogin('github', { code: 'c', state: 'wrong' }, req, BASE, {
      env: ENV,
      fetchImpl: async () => jsonResponse({}), store,
    }),
    /invalid login state/,
  );
});

test('github callback succeeds when KV state is not yet visible (eventual consistency)', async () => {
  // Regression: an already-authorized GitHub account redirects back
  // instantly, before the KV state write propagates. The signed
  // state cookie must carry the login through on its own.
  const store = authStore();
  const { url, setCookie } = await startLogin('github', BASE, store, ENV);
  const state = new URL(url).searchParams.get('state');
  const laggingStore = { ...store, async getAuth() { return null; }, async takeAuth() { return null; } };
  const calls = [];
  const fetchImpl = async (target, options = {}) => {
    calls.push({ target, options });
    return jsonResponse(calls.length === 1
      ? { access_token: 't' }
      : { id: 42, login: 'tamz', name: 'Tamz', avatar_url: '' });
  };
  const req = { headers: { cookie: setCookie.split(';')[0] } };
  const user = await completeLogin('github', { code: 'code-1', state }, req, BASE, {
    env: ENV, fetchImpl, store: laggingStore,
  });
  assert.equal(user.username, 'tamz');
  assert.ok(new URLSearchParams(calls[0].options.body).get('code_verifier'));
});

test('tampered signed state cookie is rejected', async () => {
  const store = authStore();
  const { url, setCookie } = await startLogin('github', BASE, store, ENV);
  const state = new URL(url).searchParams.get('state');
  const [name, value] = setCookie.split(';')[0].split('=');
  const tampered = `${name}=${value.slice(0, -2)}xx`;
  await assert.rejects(
    completeLogin('github', { code: 'c', state }, { headers: { cookie: tampered } }, BASE, {
      env: ENV, fetchImpl: async () => jsonResponse({}), store,
    }),
    /invalid login state/,
  );
});

test('github token error body surfaces provider error code; env whitespace trimmed', async () => {
  const store = authStore();
  const paddedEnv = { ...ENV, GITHUB_CLIENT_ID: ' gh-id\n', GITHUB_CLIENT_SECRET: ' gh-secret\n' };
  const { url, setCookie } = await startLogin('github', BASE, store, paddedEnv);
  assert.equal(new URL(url).searchParams.get('client_id'), 'gh-id');
  const state = new URL(url).searchParams.get('state');
  const bodies = [];
  const fetchImpl = async (target, options = {}) => {
    bodies.push(options.body);
    // GitHub reports bad credentials as HTTP 200 + error JSON.
    return jsonResponse({ error: 'incorrect_client_credentials' });
  };
  const req = { headers: { cookie: setCookie.split(';')[0] } };
  await assert.rejects(
    completeLogin('github', { code: 'c', state }, req, BASE, { env: paddedEnv, fetchImpl, store }),
    (err) => err.stage === 'token' && err.providerError === 'incorrect_client_credentials',
  );
  assert.equal(new URLSearchParams(bodies[0]).get('client_secret'), 'gh-secret');
});

// ---------- KV key isolation + client ----------
test('profile keys are isolated per provider and account id', () => {
  assert.equal(profileKey(USER_A), 'timtamz:bounty:user:github:111:profile');
  assert.equal(profileKey(USER_B), 'timtamz:bounty:user:google:222:profile');
  assert.notEqual(profileKey(USER_A), profileKey({ ...USER_A, id: '112' }));
  assert.notEqual(profileKey(USER_A), profileKey({ ...USER_A, provider: 'twitter' }));
});

test('kv client sends versioned CAS writes to the account key only', async () => {
  const commands = [];
  const replies = [
    { result: JSON.stringify({ version: 3, updatedAt: 't', profile: { entries: {} } }) },
    { result: [1, '{}'] },
    { result: [0, JSON.stringify({ version: 5, updatedAt: 't2', profile: { entries: { a: 1 } } })] },
    { result: [1, '{}'] },
  ];
  const fetchImpl = async (url, options) => {
    assert.equal(url, ENV.TIMTAMZ_KV_REST_API_URL);
    assert.equal(options.headers.Authorization, `Bearer ${ENV.TIMTAMZ_KV_REST_API_TOKEN}`);
    commands.push(JSON.parse(options.body));
    return jsonResponse(replies.shift());
  };
  const kv = createKvClient({ env: ENV, fetchImpl });

  assert.deepEqual(await kv.getProfile(USER_A), {
    version: 3,
    updatedAt: 't',
    profile: { entries: {} },
  });
  assert.deepEqual(commands[0], ['GET', 'timtamz:bounty:user:github:111:profile']);

  const saved = await kv.putProfile(USER_A, { entries: {} }, 3);
  assert.equal(saved.ok, true);
  assert.equal(saved.version, 4);
  assert.equal(commands[1][0], 'EVAL');
  assert.equal(commands[1][3], 'timtamz:bounty:user:github:111:profile');
  assert.equal(commands[1][4], '3'); // expectedVersion
  assert.equal(JSON.parse(commands[1][5]).version, 4);

  const conflict = await kv.putProfile(USER_A, { entries: {} }, 3);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.version, 5);
  assert.deepEqual(conflict.profile, { entries: { a: 1 } });

  const del=await kv.deleteProfile(USER_B,0);
  assert.equal(del.version,1);
  assert.equal(commands[3][0],'EVAL');assert.equal(commands[3][3],'timtamz:bounty:user:google:222:profile');

  assert.throws(() => createKvClient({ env: {} }), /not configured/);
});

test('Vercel KV and Upstash REST env pairs are accepted without mixing', async () => {
  assert.equal(DEFAULT_BASE, 'https://timtamz-bounty-tracker.vercel.app');
  assert.equal(baseUrl({ headers: {} }, {}), DEFAULT_BASE);
  assert.equal(baseUrl({ headers: { host: 'preview.example.test' } }, { TIMTAMZ_BASE_URL: ' https://timtamz-bounty-tracker.vercel.app/ ' }), DEFAULT_BASE);

  const pairs = [
    [{ KV_REST_API_URL: ' https://vercel-kv.example.test/ ', KV_REST_API_TOKEN: ' vercel-token ' }, 'https://vercel-kv.example.test', 'vercel-token'],
    [{ UPSTASH_REDIS_REST_URL: 'https://upstash.example.test/', UPSTASH_REDIS_REST_TOKEN: 'upstash-token' }, 'https://upstash.example.test', 'upstash-token'],
    [{ TIMTAMZ_KV_REST_API_URL: 'https://legacy.example.test', TIMTAMZ_KV_REST_API_TOKEN: 'legacy-token' }, 'https://legacy.example.test', 'legacy-token'],
  ];
  for (const [env, url, token] of pairs) {
    assert.equal(kvConfigured(env), true);
    assert.deepEqual(kvRestConfig(env), {
      url, token,
      urlName: Object.keys(env)[0], tokenName: Object.keys(env)[1],
    });
    const calls = [];
    const kv = createKvClient({
      env,
      fetchImpl: async (target, options) => {
        calls.push({ target, options });
        return jsonResponse({ result: null });
      },
    });
    await kv.getProfile(USER_A);
    assert.equal(calls[0].target, url);
    assert.equal(calls[0].options.headers.Authorization, `Bearer ${token}`);
  }

  // Preferred pair wins, and a half pair never borrows the other token.
  assert.equal(kvRestConfig({
    KV_REST_API_URL: 'https://preferred.example.test', KV_REST_API_TOKEN: 'preferred',
    UPSTASH_REDIS_REST_URL: 'https://other.example.test', UPSTASH_REDIS_REST_TOKEN: 'other',
  }).url, 'https://preferred.example.test');
  assert.equal(kvConfigured({ KV_REST_API_URL: 'https://only-url.example.test', UPSTASH_REDIS_REST_TOKEN: 'only-token' }), false);
});

test('validateProfileWrite checks shape, version and size', () => {
  assert.deepEqual(validateProfileWrite({ expectedVersion: 0, profile: { entries: {} } }), {
    expectedVersion: 0,
    profile: { entries: {} },
  });
  assert.throws(() => validateProfileWrite({ profile: {} }), /expectedVersion/);
  assert.throws(() => validateProfileWrite({ expectedVersion: -1, profile: {} }), /expectedVersion/);
  assert.throws(() => validateProfileWrite({ expectedVersion: 0, profile: [] }), /profile must/);
  assert.throws(
    () => validateProfileWrite({ expectedVersion: 0, profile: { entries: [] } }),
    /entries/,
  );
  assert.throws(
    () =>
      validateProfileWrite({
        expectedVersion: 0,
        profile: { entries: {}, blob: 'x'.repeat(600 * 1024) },
      }),
    (err) => err.status === 413,
  );
});

// ---------- handler integration ----------
let server;
let base;
const store = new Map();
const kvStub = {
  async getProfile(user) {
    return store.get(profileKey(user)) || { version: 0, updatedAt: null, profile: null };
  },
  async putProfile(user, profile, expectedVersion) {
    const key = profileKey(user);
    const current = store.get(key) || { version: 0, updatedAt: null, profile: null };
    if (current.version !== expectedVersion) {
      return { ok: false, conflict: true, ...current };
    }
    const next = { version: expectedVersion + 1, updatedAt: new Date().toISOString(), profile };
    store.set(key, next);
    return { ok: true, version: next.version, updatedAt: next.updatedAt };
  },
  async deleteProfile(user, expectedVersion) {
    const key=profileKey(user);const current=store.get(key)||{version:0,updatedAt:null,profile:null};
    if(current.version!==expectedVersion)return {ok:false,conflict:true,...current};
    const next={version:expectedVersion+1,updatedAt:new Date().toISOString(),profile:null};store.set(key,next);
    return {ok:true,version:next.version,updatedAt:next.updatedAt};
  },
  ...(()=>{const m=new Map();return{async saveAuth(k,id,v){m.set(k+id,structuredClone(v))},async getAuth(k,id){return m.get(k+id)||null},async takeAuth(k,id){const v=m.get(k+id)||null;m.delete(k+id);return v},async deleteAuth(k,id){m.delete(k+id)}}})(),
};
let providerCalls = [];
const fetchStub = async () => {
  providerCalls.push(1);
  return jsonResponse(
    providerCalls.length === 1
      ? { access_token: 'token' }
      : { id: 111, login: 'a', name: 'A', avatar_url: '' },
  );
};

before(async () => {
  server = createServer((req, res) =>
    handleRequest(req, res, { env: ENV, kv: kvStub, fetchImpl: fetchStub }),
  );
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const sessions=new Map();
const cookieFor=async(user)=>{const key=user.provider+user.id;if(!sessions.has(key)){const c=await createSession(user,kvStub,ENV);sessions.set(key,{cookie:c.cookie.split(';')[0],binding:c.session.binding})}return sessions.get(key)};

test('profile routes require a session and never cache', async () => {
  const res = await fetch(`${base}/api/profile`);
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const me = await (await fetch(`${base}/api/auth/me`)).json();
  assert.equal(me.user, null);
});

test('profile PUT/GET, stale write 409 with server copy, account isolation', async () => {
  const put = async (user, body) => {const s=await cookieFor(user);return fetch(`${base}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: s.cookie, Origin: base, 'X-Timtamz-Session': s.binding },
      body: JSON.stringify(body),
    });};
  const get = async (user) => {const s=await cookieFor(user);return (await fetch(`${base}/api/profile`, { headers: { Cookie: s.cookie, 'X-Timtamz-Session': s.binding } })).json();};

  assert.deepEqual(await get(USER_A), { version: 0, updatedAt: null, profile: null });

  // A client-supplied user id must be ignored: the session decides the key.
  const first = await put(USER_A, {
    expectedVersion: 0,
    userId: 'google:222',
    profile: { entries: { acme: { status: 'Researching', saved: true, note: 'a', updated: 1 } }, history: [], favorite: null },
  });
  assert.equal(first.status, 200);
  assert.equal((await first.json()).version, 1);

  // The other account still sees an empty profile.
  assert.deepEqual(await get(USER_B), { version: 0, updatedAt: null, profile: null });

  const stale = await put(USER_A, { expectedVersion: 0, profile: { entries: {}, history: [], favorite: null } });
  assert.equal(stale.status, 409);
  const conflict = await stale.json();
  assert.equal(conflict.version, 1);
  assert.equal(conflict.profile.entries.acme.note, 'a');

  const retry = await put(USER_A, {
    expectedVersion: conflict.version,
    profile: { entries: {}, history: [], favorite: null },
  });
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).version, 2);

  const bad = await put(USER_A, { expectedVersion: 'x', profile: {} });
  assert.equal(bad.status, 400);

  const crossOrigin = await fetch(`${base}/api/profile`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Cookie: (await cookieFor(USER_A)).cookie, 'X-Timtamz-Session': (await cookieFor(USER_A)).binding,
      Origin: 'https://evil.example.test',
    },
    body: JSON.stringify({ expectedVersion: 2, profile: { entries: {} } }),
  });
  assert.equal(crossOrigin.status, 403);

  const sA=await cookieFor(USER_A);
  const del = await fetch(`${base}/api/profile`, {
    method: 'DELETE',
    headers: { Cookie: sA.cookie, Origin: base, 'X-Timtamz-Session': sA.binding, 'Content-Type':'application/json' },
    body: JSON.stringify({expectedVersion:2}),
  });
  assert.equal(del.status, 200);
  assert.deepEqual(await get(USER_A), { version: 3, updatedAt: (await get(USER_A)).updatedAt, profile: null });
});

test('auth start redirects, callback sets the session, logout clears it', async () => {
  providerCalls = [];
  const start = await fetch(`${base}/auth/github`, { redirect: 'manual' });
  assert.equal(start.status, 302);
  const authorize = new URL(start.headers.get('location'));
  assert.equal(authorize.hostname, 'github.com');
  const stateCookie = start.headers.get('set-cookie').split(';')[0];
  assert.match(start.headers.get('set-cookie'), /HttpOnly/);

  const callback = await fetch(
    `${base}/auth/github/callback?code=abc&state=${authorize.searchParams.get('state')}`,
    { redirect: 'manual', headers: { Cookie: stateCookie } },
  );
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get('location'), '/?auth=ok');
  const cookies = callback.headers.get('set-cookie');
  assert.match(cookies, /timtamz_session=/);
  assert.match(cookies, /HttpOnly/);
  assert.match(cookies, /Secure/);
  assert.match(cookies, /SameSite=Lax/);

  const session = cookies.split(',').find((c) => c.includes('timtamz_session=')).split(';')[0].trim();
  const me = await (
    await fetch(`${base}/api/auth/me`, { headers: { Cookie: session } })
  ).json();
  assert.equal(me.user.provider, 'github');
  assert.equal(me.user.id, '111');

  const replay = await fetch(`${base}/auth/github/callback?code=abc&state=${authorize.searchParams.get('state')}`, {redirect:'manual',headers:{Cookie:stateCookie}});
  assert.equal(replay.headers.get('location'),'/?auth=failed');
  const badState = await fetch(`${base}/auth/github/callback?code=abc&state=nope`, {
    redirect: 'manual',
    headers: { Cookie: stateCookie },
  });
  assert.equal(badState.headers.get('location'), '/?auth=failed');

  assert.equal((await fetch(`${base}/api/auth/logout`)).status, 405);
  const logout = await fetch(`${base}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: session, Origin: base },
  });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /timtamz_session=;.*Max-Age=0/);
  assert.deepEqual(parseCookies('a=1; b=2'), { a: '1', b: '2' });
});

test('Vercel function auth paths start and complete GitHub login', async () => {
  providerCalls = [];
  const start = await fetch(`${base}/api/auth/github`, { redirect: 'manual' });
  assert.equal(start.status, 302);
  const authorize = new URL(start.headers.get('location'));
  assert.equal(authorize.hostname, 'github.com');
  assert.equal(authorize.searchParams.get('redirect_uri'), `${base}/auth/github/callback`);
  const stateCookie = start.headers.get('set-cookie').split(';')[0];
  const callback = await fetch(
    `${base}/api/auth/callback/github?code=abc&state=${authorize.searchParams.get('state')}`,
    { redirect: 'manual', headers: { Cookie: stateCookie } },
  );
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get('location'), '/?auth=ok');
  assert.match(callback.headers.get('set-cookie'), /timtamz_session=/);
});

test('production routing shape: explicit auth/profile function files', async () => {
  const root = new URL('..', import.meta.url);
  assert.ok(existsSync(new URL('api/auth/[provider].js', root)));
  assert.ok(existsSync(new URL('api/auth/callback/[provider].js', root)));
  assert.ok(existsSync(new URL('api/auth/sessions/revoke-all.js', root)));
  assert.ok(existsSync(new URL('api/profile.js', root)));
  const vercel = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('vercel.json', root), 'utf8'));
  assert.ok(vercel.rewrites.some((r) => r.source === '/auth/:provider' && r.destination === '/api/auth/:provider'));
  assert.ok(vercel.rewrites.some((r) => r.source === '/auth/:provider/callback' && r.destination === '/api/auth/callback/:provider'));
});

test('device sessions list and revoke all', async () => {
  const store=authStore();
  const a=await createSession(USER_A,store,ENV,Date.now(),'Phone');
  await createSession(USER_A,store,ENV,Date.now(),'Laptop');
  const session=await readSession({headers:{cookie:a.cookie.split(';')[0]}},store,ENV);
  const rows=await listDeviceSessions(session,store);
  assert.equal(rows.length,2);assert.equal(rows.filter(r=>r.current).length,1);
  assert.equal(await revokeAllSessions(session,store),2);
  assert.equal(await readSession({headers:{cookie:a.cookie.split(';')[0]}},store,ENV),null);
});
