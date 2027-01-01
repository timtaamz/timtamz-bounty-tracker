// Per-account profile storage for Timtamz Bounty Tracker on Upstash /
// Vercel KV (REST API).
//
// One key per account: timtamz:bounty:user:<provider>:<id>:profile
// The provider and id always come from the verified session cookie
// (lib/auth.js); a user id sent by the client is never trusted, so one
// account can never read or write another account's profile.
//
// Stored value: { version, updatedAt, profile }. Writes carry the
// expectedVersion the client last saw and run as one atomic Lua
// compare-and-set, so a stale writer gets a conflict (HTTP 409 with the
// server copy) instead of silently overwriting newer data.

export const MAX_PROFILE_BYTES = 512 * 1024;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export function authKey(kind,id){
  if(!['state','session'].includes(kind)||!/^[A-Za-z0-9_-]{43}$/.test(String(id)))throw httpError(400,'invalid auth handle');
  return `timtamz:bounty:auth:${kind}:${id}`;
}
export function sessionsKey(user){return `timtamz:bounty:user:${user.provider}:${encodeURIComponent(String(user.id))}:sessions`}
export function profileKey(user) {
  return `timtamz:bounty:user:${user.provider}:${encodeURIComponent(String(user.id))}:profile`;
}

// Vercel KV / Upstash integrations inject KV_REST_API_* or
// UPSTASH_REDIS_REST_*; TIMTAMZ_* remains a legacy/manual alias.
// A URL and token are only ever taken from the same pair, never mixed
// across integrations, and dashboard copy-paste whitespace is trimmed.
const KV_REST_PAIRS = [
  ['KV_REST_API_URL', 'KV_REST_API_TOKEN'],
  ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
  ['TIMTAMZ_KV_REST_API_URL', 'TIMTAMZ_KV_REST_API_TOKEN'],
];

export function kvRestConfig(env = process.env) {
  for (const [urlName, tokenName] of KV_REST_PAIRS) {
    const url = String(env?.[urlName] || '').trim().replace(/\/+$/, '');
    const token = String(env?.[tokenName] || '').trim();
    if (url && token) return { url, token, urlName, tokenName };
  }
  return null;
}

export function kvConfigured(env = process.env) {
  return Boolean(kvRestConfig(env));
}

// Atomic compare-and-set: only write when the stored version still equals
// the expected one. Returns {1, newValue} on success, {0, currentValue}
// on conflict (currentValue is false when no profile exists yet).
const CAS_SCRIPT = `
local cur = redis.call('GET', KEYS[1])
local version = 0
if cur then
  local ok, decoded = pcall(cjson.decode, cur)
  if not ok or type(decoded) ~= 'table' or type(decoded.version) ~= 'number' or decoded.profile == nil then return redis.error_reply('invalid stored profile') end
  if ok and type(decoded) == 'table' and decoded.version then
    version = tonumber(decoded.version) or 0
  end
end
if version ~= tonumber(ARGV[1]) then
  return {0, cur or false}
end
redis.call('SET', KEYS[1], ARGV[2])
return {1, ARGV[2]}
`;

function parseStored(raw) {
  if (raw === null) return { version: 0, updatedAt: null, profile: null };
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Number.isInteger(parsed?.version) || parsed.version < 0 || !Object.hasOwn(parsed,'profile')) throw Error();
    return {
      version: Number.isInteger(parsed?.version) ? parsed.version : 0,
      updatedAt: parsed?.updatedAt || null,
      profile: parsed?.profile ?? null,
    };
  } catch {
    throw httpError(502,'Invalid stored profile');
  }
}

export function createKvClient({ env = process.env, fetchImpl = fetch } = {}) {
  const config = kvRestConfig(env);
  if (!config) throw httpError(503, 'profile storage is not configured');
  const { url, token } = config;

  async function command(args) {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args), signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw httpError(502, 'profile storage request failed');
    const data = await res.json();
    if (!data || !Object.hasOwn(data,'result') || data.error) throw httpError(502, 'profile storage request failed');
    return data?.result;
  }

  return {
    async saveSnapshot(payload) {
      // Different namespace from accounts. Only call with a validated public projection.
      const key='timtamz:bounty:public:v1';
      await command(['EVAL',`local stamp = redis.call('HGET', KEYS[1], 'at')
        if not stamp or tonumber(stamp) <= tonumber(ARGV[1]) then
          redis.call('HSET',KEYS[1],'at',ARGV[1],'payload',ARGV[2])
        end
        return 1`,'1',key,String(Date.parse(payload.snapshot)),JSON.stringify(payload)]);
    },
    async readSnapshot() {
      return JSON.parse(await command(['HGET','timtamz:bounty:public:v1','payload']));
    },
    async getProfile(user) {
      return parseStored(await command(['GET', profileKey(user)]));
    },

    // Returns { ok: true, version, updatedAt } or, on a version conflict,
    // { ok: false, conflict: true, version, updatedAt, profile } carrying
    // the current server copy so the client can merge and retry.
    async putProfile(user, profile, expectedVersion, now = new Date()) {
      const stored = {
        version: expectedVersion + 1,
        updatedAt: now.toISOString(),
        profile,
      };
      const result = await command([
        'EVAL',
        CAS_SCRIPT,
        '1',
        profileKey(user),
        String(expectedVersion),
        JSON.stringify(stored),
      ]);
      if (Array.isArray(result) && Number(result[0]) === 1) {
        return { ok: true, version: stored.version, updatedAt: stored.updatedAt };
      }
      const server = parseStored(Array.isArray(result) ? result[1] : null);
      return { ok: false, conflict: true, ...server };
    },

    async deleteProfile(user, expectedVersion, now = new Date()) {
      const stored={version:expectedVersion+1,updatedAt:now.toISOString(),profile:null};
      const result=await command(['EVAL',CAS_SCRIPT,'1',profileKey(user),String(expectedVersion),JSON.stringify(stored)]);
      if(Array.isArray(result)&&Number(result[0])===1)return {ok:true,version:stored.version,updatedAt:stored.updatedAt};
      return {ok:false,conflict:true,...parseStored(Array.isArray(result)?result[1]:null)};
    },
    async saveAuth(kind,id,value,ttl){await command(['SET',authKey(kind,id),JSON.stringify(value),'EX',String(ttl),'NX'])},
    async getAuth(kind,id){const raw=await command(['GET',authKey(kind,id)]);try{return raw?JSON.parse(raw):null}catch{return null}},
    async takeAuth(kind,id){const raw=await command(['GETDEL',authKey(kind,id)]);try{return raw?JSON.parse(raw):null}catch{return null}},
    async deleteAuth(kind,id){await command(['DEL',authKey(kind,id)])},
    async revokedAt(user){return Number(await command(['GET',sessionsKey(user)+':cutoff']))||0},
    async invalidateBefore(user,at,ttl){await command(['SET',sessionsKey(user)+':cutoff',String(at),'EX',String(ttl)])},
    async listSessions(user){const raw=await command(['GET',sessionsKey(user)]);try{const rows=raw?JSON.parse(raw):[];return Array.isArray(rows)?rows:[]}catch{return[]}},
    async addSession(user,row){const rows=(await this.listSessions(user)).filter(r=>r.id!==row.id&&r.expiresAt>Date.now());rows.push(row);await command(['SET',sessionsKey(user),JSON.stringify(rows.slice(-50))])},
    async removeSession(user,id){const rows=(await this.listSessions(user)).filter(r=>r.id!==id);await command(['SET',sessionsKey(user),JSON.stringify(rows)])},
    async clearSessions(user){await command(['DEL',sessionsKey(user)])},
  };
}

// Basic shape and size validation for a profile write. The profile is the
// client's notebook document; the server only stores it, keyed by session.
export function validateProfileWrite(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'body must be an object');
  }
  const { expectedVersion, profile } = body;
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
    throw httpError(400, 'expectedVersion must be a non-negative integer');
  }
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    throw httpError(400, 'profile must be an object');
  }
  for (const key of Object.keys(profile)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      throw httpError(400, 'invalid profile key');
    }
  }
  if (
    profile.entries !== undefined &&
    (!profile.entries || typeof profile.entries !== 'object' || Array.isArray(profile.entries))
  ) {
    throw httpError(400, 'profile.entries must be an object');
  }
  if (profile.history !== undefined && !Array.isArray(profile.history)) {
    throw httpError(400, 'profile.history must be an array');
  }
  if (
    profile.favorite !== undefined &&
    profile.favorite !== null &&
    (typeof profile.favorite !== 'object' || Array.isArray(profile.favorite))
  ) {
    throw httpError(400, 'profile.favorite must be an object or null');
  }
  if (Buffer.byteLength(JSON.stringify(profile), 'utf8') > MAX_PROFILE_BYTES) {
    throw httpError(413, 'profile is too large');
  }
  return { expectedVersion, profile };
}
