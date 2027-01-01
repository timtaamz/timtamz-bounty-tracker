// Cloudflare Pages adapter for Timtamz Bounty Tracker.
//
// Static files come from public/; this adapter runs the existing
// Node-style handler (lib/handler.js) inside a Pages Function with
// nodejs_compat, and swaps profile storage to the native Cloudflare
// KV binding TIMTAMZ_KV when present; otherwise the shared handler
// can use Vercel KV / Upstash REST env. Vercel is the primary runtime.

import { handleRequest } from './handler.js';
import { profileKey, authKey, sessionsKey } from './kv.js';

const DYNAMIC = [/^\/sitemap\.xml$/, /^\/api(\/|$)/, /^\/auth(\/|$)/, /^\/llms\.txt$/, /^\/changes(\.xml)?$/, /^\/program(\/|$)/, /^\/(privacy|terms)$/];

export const isDynamicRoute = (pathname) => DYNAMIC.some((re) => re.test(pathname));

function parseStored(raw) {
  if (raw === null) return { version: 0, updatedAt: null, profile: null };
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if(!Number.isInteger(parsed?.version)||!Object.hasOwn(parsed,'profile'))throw Error()
    return {
      version: Number.isInteger(parsed?.version) ? parsed.version : 0,
      updatedAt: parsed?.updatedAt || null,
      profile: parsed?.profile ?? null,
    };
  } catch {
    throw Error('Invalid profile');
  }
}

// Native Workers KV client with the same contract as lib/kv.js.
// Cloudflare KV has no atomic compare-and-set, so the version check is
// read-check-write; a stale writer still gets 409 with the server copy
// in the normal case, and KV eventual consistency is documented in
// docs/CLOUDFLARE.md.
export function createNativeKvClient(binding) {
  if (!binding?.get || !binding?.put || !binding?.delete) {
    const err = new Error('profile storage is not configured');
    err.status = 503;
    throw err;
  }
  return {
    async getProfile(user) {
      return parseStored(await binding.get(profileKey(user)));
    },
    async putProfile(user, profile, expectedVersion, now = new Date()) {
      const current = parseStored(await binding.get(profileKey(user)));
      if (current.version !== expectedVersion) {
        return { ok: false, conflict: true, ...current };
      }
      const stored = {
        version: expectedVersion + 1,
        updatedAt: now.toISOString(),
        profile,
      };
      await binding.put(profileKey(user), JSON.stringify(stored));
      return { ok: true, version: stored.version, updatedAt: stored.updatedAt };
    },
    async deleteProfile(user, expectedVersion, now = new Date()) {
      const current = parseStored(await binding.get(profileKey(user)));
      if (current.version !== expectedVersion) return { ok: false, conflict: true, ...current };
      const stored={version:expectedVersion+1,updatedAt:now.toISOString(),profile:null};
      await binding.put(profileKey(user),JSON.stringify(stored));
      return {ok:true,version:stored.version,updatedAt:stored.updatedAt};
    },
    // Native KV: TTL records; take is get+delete (not atomic, eventual
    // consistency documented) but state is single-use in the normal case
    // and fails closed when absent/expired.
    async saveAuth(kind,id,value,ttl){await binding.put(authKey(kind,id),JSON.stringify(value),{expirationTtl:ttl})},
    async getAuth(kind,id){const raw=await binding.get(authKey(kind,id));try{return raw?JSON.parse(raw):null}catch{return null}},
    async takeAuth(kind,id){const value=await this.getAuth(kind,id);if(value)await binding.delete(authKey(kind,id));return value},
    async deleteAuth(kind,id){await binding.delete(authKey(kind,id))},
    async revokedAt(user){return Number(await binding.get(sessionsKey(user)+':cutoff'))||0},
    async invalidateBefore(user,at,ttl){await binding.put(sessionsKey(user)+':cutoff',String(at),{expirationTtl:ttl})},
    async listSessions(user){const raw=await binding.get(sessionsKey(user));try{const rows=raw?JSON.parse(raw):[];return Array.isArray(rows)?rows:[]}catch{return[]}},
    async addSession(user,row){const rows=(await this.listSessions(user)).filter(r=>r.id!==row.id&&r.expiresAt>Date.now());rows.push(row);await binding.put(sessionsKey(user),JSON.stringify(rows.slice(-50)))},
    async removeSession(user,id){const rows=(await this.listSessions(user)).filter(r=>r.id!==id);await binding.put(sessionsKey(user),JSON.stringify(rows))},
    async clearSessions(user){await binding.delete(sessionsKey(user))},
  };
}

const ENV_KEYS = [
  'GITHUB_DATA_TOKEN',
  'TIMTAMZ_BASE_URL',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'TWITTER_CLIENT_ID',
  'TWITTER_CLIENT_SECRET',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'TIMTAMZ_KV_REST_API_URL',
  'TIMTAMZ_KV_REST_API_TOKEN',
];

// lib/data.js reads process.env; bridge Pages env/secrets into it.
export function bridgeEnv(env = {}) {
  const out = {};
  for (const key of ENV_KEYS) {
    if (typeof env[key] === 'string' && env[key].trim()) {
      // Trim dashboard copy-paste whitespace; a padded secret fails
      // provider token exchange. Wrangler [vars] only sets
      // TIMTAMZ_BASE_URL and does not override dashboard secrets.
      out[key] = env[key].trim();
      if (typeof process !== 'undefined' && !process.env[key]) process.env[key] = out[key];
    }
  }
  return out;
}

// Run one Fetch API Request through the Node-style handler.
export async function handleCloudflareRequest(request, env = {}) {
  const url = new URL(request.url);
  const headers = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  headers.host = url.host;
  headers['x-forwarded-host'] = url.host;
  headers['x-forwarded-proto'] = url.protocol.replace(':', '');
  if (!headers['x-forwarded-for'] && headers['cf-connecting-ip']) {
    headers['x-forwarded-for'] = headers['cf-connecting-ip'];
  }
  const method = request.method.toUpperCase();
  const body = method === 'GET' || method === 'HEAD' ? undefined : await request.text();

  const req = { url: url.pathname + url.search, method, headers, body };
  const captured = { statusCode: 200, headers: new Map(), body: '' };
  const res = {
    set statusCode(code) {
      captured.statusCode = code;
    },
    get statusCode() {
      return captured.statusCode;
    },
    setHeader(name, value) {
      captured.headers.set(name.toLowerCase(), value);
    },
    end(chunk) {
      captured.body = chunk ? String(chunk) : '';
    },
  };

  const bridged = bridgeEnv(env);
  let kv;
  try {
    kv = createNativeKvClient(env.TIMTAMZ_KV);
  } catch {
    kv = undefined; // handler falls back to REST KV env, else 503 on profile
  }
  await handleRequest(req, res, { env: { ...bridged }, kv });

  const responseHeaders = new Headers();
  for (const [name, value] of captured.headers) {
    if (Array.isArray(value)) value.forEach((v) => responseHeaders.append(name, v));
    else responseHeaders.set(name, String(value));
  }
  responseHeaders.set('X-Content-Type-Options', 'nosniff');
  responseHeaders.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return new Response(method === 'HEAD' ? null : captured.body, {
    status: captured.statusCode,
    headers: responseHeaders,
  });
}
