// OAuth login for Timtamz Bounty Tracker (GitHub, Google, X).
//
// Flow: GET /auth/<provider> redirects to the provider with a signed
// state cookie; every provider uses PKCE S256. The provider returns to
// GET /auth/<provider>/callback; after the code exchange the server
// sets an opaque signed handle cookie; the revocable session record
// (30 days) lives server-side in KV. No provider tokens are stored. The signing secret comes from
// a random opaque ID and is never sent to the client.

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const APP_NAME = 'Timtamz Bounty Tracker';
export const SESSION_COOKIE = 'timtamz_session';
export const STATE_COOKIE = 'timtamz_oauth_state';
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // 30 days, seconds
export const STATE_MAX_AGE = 10 * 60; // 10 minutes, seconds

export const PROVIDERS = {
  github: {
    label: 'GitHub',
    clientIdEnv: 'GITHUB_CLIENT_ID',
    clientSecretEnv: 'GITHUB_CLIENT_SECRET',
    authorizeUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    userUrl: 'https://api.github.com/user',
    scope: '', // public profile only
    pkce: true,
    basicAuthToken: false,
  },
  google: {
    label: 'Google',
    clientIdEnv: 'GOOGLE_CLIENT_ID',
    clientSecretEnv: 'GOOGLE_CLIENT_SECRET',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    userUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
    scope: 'openid profile',
    pkce: true,
    basicAuthToken: false,
  },
  twitter: {
    label: 'X (Twitter)',
    clientIdEnv: 'TWITTER_CLIENT_ID',
    clientSecretEnv: 'TWITTER_CLIENT_SECRET',
    authorizeUrl: 'https://twitter.com/i/oauth2/authorize',
    tokenUrl: 'https://api.twitter.com/2/oauth2/token',
    userUrl: 'https://api.twitter.com/2/users/me?user.fields=profile_image_url',
    scope: 'users.read tweet.read',
    pkce: true,
    basicAuthToken: true,
  },
};

export const isProvider = (name) => Object.hasOwn(PROVIDERS, name);

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}


function providerCredentials(provider, env) {
  const cfg = PROVIDERS[provider];
  // Dashboard copy-paste can add stray whitespace/newlines to env
  // values; a padded client secret fails token exchange at GitHub
  // with incorrect_client_credentials, so trim before use.
  const clientId = String(env[cfg.clientIdEnv] || '').trim();
  const clientSecret = String(env[cfg.clientSecretEnv] || '').trim();
  if (!clientId || !clientSecret) throw httpError(503, 'login is not configured');
  return { cfg, clientId, clientSecret };
}

// ---------- signed cookie payloads ----------
const b64url = (buf) => Buffer.from(buf).toString('base64url');

function sign(payload, secret) {
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function unsign(value, secret) {
  if (typeof value !== 'string') return null;
  const dot = value.lastIndexOf('.');
  if (dot <= 0) return null;
  const body = value.slice(0, dot);
  const sig = Buffer.from(value.slice(dot + 1));
  const expected = Buffer.from(createHmac('sha256', secret).update(body).digest('base64url'));
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    try {
      out[name] = decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      out[name] = part.slice(eq + 1).trim();
    }
  }
  return out;
}

function cookie(name, value, maxAge, path = '/') {
  return (
    `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; ` +
    'HttpOnly; Secure; SameSite=Lax'
  );
}

export const clearSessionCookie = () => cookie(SESSION_COOKIE, '', 0);
export const clearStateCookie = () => cookie(STATE_COOKIE, '', 0, '/auth');

// ---------- server-side session / state records ----------
const randomHandle=()=>randomBytes(32).toString('base64url');
const seconds=(now)=>Math.floor(now/1000);
function readHandle(req,env,kind){const id=parseCookies(req?.headers?.cookie)[kind==='session'?SESSION_COOKIE:STATE_COOKIE];return /^[A-Za-z0-9_-]{43}$/.test(id||'')?id:null}
export async function createSession(user,store,env=process.env,now=Date.now(),device=''){
  if(!store?.saveAuth)throw httpError(503,'login is not configured');
  const id=randomHandle(),exp=seconds(now)+SESSION_MAX_AGE;
  const session={user,binding:randomHandle(),createdAt:now,device:String(device||'').slice(0,200),expiresAt:exp*1000};
  await store.saveAuth('session',id,session,SESSION_MAX_AGE);
  if(store.addSession)await store.addSession(user,{id,createdAt:now,device:session.device,expiresAt:session.expiresAt});
  return {session,cookie:cookie(SESSION_COOKIE,id,SESSION_MAX_AGE)};
}
export async function readSession(req,store,env=process.env,now=Date.now()){
  const id=readHandle(req,env,'session');
  if(!id||!store?.getAuth)return null;
  let session;try{session=await store.getAuth('session',id)}catch{return null}
  if(session?.user&&store.revokedAt){let cutoff=0;try{cutoff=await store.revokedAt(session.user)}catch{return null}if(session.createdAt<=cutoff)return null}
  if(!session?.user||!isProvider(session.user.provider)||!session.user.id||typeof session.binding!=='string'||!Number.isFinite(session.expiresAt)||session.expiresAt<=now)return null;
  return {id,user:{provider:session.user.provider,id:String(session.user.id),name:String(session.user.name||''),username:String(session.user.username||''),avatar:String(session.user.avatar||'')},binding:session.binding,createdAt:session.createdAt||null,device:session.device||'',expiresAt:session.expiresAt};
}
export async function revokeSession(req,store,env=process.env){const id=readHandle(req,env,'session');if(!id)return;const session=store?.getAuth?await store.getAuth('session',id).catch(()=>null):null;await store.deleteAuth('session',id);if(session?.user&&store.removeSession)await store.removeSession(session.user,id)}
export async function listDeviceSessions(session,store){if(!store?.listSessions)return[];const rows=await store.listSessions(session.user);const cutoff=await store.revokedAt?.(session.user)??0;return rows.filter(r=>r.expiresAt>Date.now()&&r.createdAt>cutoff).map(r=>({createdAt:r.createdAt,device:r.device||'',expiresAt:r.expiresAt,current:r.id===session.id}))}
export async function revokeAllSessions(session,store){
  // A cutoff also invalidates older sessions omitted from the bounded device list.
  if(store.invalidateBefore)await store.invalidateBefore(session.user, Date.now(), SESSION_MAX_AGE)
  const rows=await store.listSessions(session.user)
  const ids=new Set([session.id,...rows.map(r=>r.id)])
  await Promise.all([...ids].map(id=>store.deleteAuth('session',id)))
  await store.clearSessions(session.user)
  return ids.size
}
export async function revokeState(req,store,env=process.env){const id=readHandle(req,env,'state');if(id)await store.deleteAuth('state',id)}

// ---------- OAuth start ----------
export function callbackPath(provider){return `/auth/${provider}/callback`}
export async function startLogin(provider,base,store,env=process.env,now=Date.now()){
  if(!isProvider(provider))throw httpError(404,'unknown provider');
  if(!store?.saveAuth)throw httpError(503,'login is not configured');
  const {cfg,clientId,clientSecret}=providerCredentials(provider,env);
  const id=randomHandle(),state=randomHandle(),verifier=randomHandle(),exp=seconds(now)+STATE_MAX_AGE;
  await store.saveAuth('state',id,{provider,state,verifier,base,exp},STATE_MAX_AGE);
  const params=new URLSearchParams({client_id:clientId,redirect_uri:base+callbackPath(provider),response_type:'code',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
  if(cfg.scope)params.set('scope',cfg.scope);if(provider==='google')params.set('prompt','select_account');
  // The state cookie carries the same record HMAC-signed with the
  // provider client secret. Cloudflare KV is eventually consistent:
  // an already-authorized GitHub account redirects back instantly,
  // before the KV state write is visible to the callback, which
  // used to fail the login. The signed cookie is the fallback; the
  // KV record is still consumed when visible (replay guard), and
  // the provider code itself is single-use.
  const signed=sign({id,provider,state,verifier,base,exp},clientSecret);
  return {url:`${cfg.authorizeUrl}?${params}`,setCookie:cookie(STATE_COOKIE,signed,STATE_MAX_AGE,'/auth')};
}

// ---------- OAuth callback ----------
function normalizeUser(provider, raw) {
  if (provider === 'github') {
    if (!raw?.id) return null;
    return {
      provider,
      id: String(raw.id),
      name: String(raw.name || raw.login || ''),
      username: String(raw.login || ''),
      avatar: String(raw.avatar_url || ''),
    };
  }
  if (provider === 'google') {
    if (!raw?.sub) return null;
    return {
      provider,
      id: String(raw.sub),
      name: String(raw.name || ''),
      username: '',
      avatar: String(raw.picture || ''),
    };
  }
  const data = raw?.data;
  if (!data?.id) return null;
  return {
    provider,
    id: String(data.id),
    name: String(data.name || data.username || ''),
    username: String(data.username || ''),
    avatar: String(data.profile_image_url || ''),
  };
}

async function providerJson(fetchImpl, url, options, stage='provider') {
  const res = await fetchImpl(url, {redirect:'error',signal:AbortSignal.timeout(10000),...options});
  let data=null;
  try { data = await res.json(); } catch {}
  // GitHub answers token-exchange failures with HTTP 200 and an
  // {error: 'incorrect_client_credentials' | 'bad_verification_code'
  // | ...} body. Surface only that error code (never the secret or
  // code) so the callback log names the real failure stage.
  const providerError = typeof data?.error === 'string' ? data.error.slice(0, 80) : null;
  if (!res.ok || providerError) {
    const err = httpError(502, 'provider request failed');
    err.stage = stage;
    err.providerError = providerError;
    err.providerStatus = res.status;
    throw err;
  }
  return data;
}

export async function completeLogin(
  provider,
  { code, state },
  req,
  base,
  { env = process.env, fetchImpl = fetch, now = Date.now(), store } = {},
) {
  if (!isProvider(provider)) throw httpError(404, 'unknown provider');
  const { cfg, clientId, clientSecret } = providerCredentials(provider, env);
  const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
  const valid=(s)=>s && s.provider === provider && s.base === base && equal(s.state,state) && typeof s.verifier==='string' && s.verifier.length>=43 && Number.isInteger(s.exp) && s.exp > seconds(now);
  // Primary: HMAC-signed state cookie (immune to KV propagation lag
  // on instant callbacks). Legacy opaque-handle cookies fall back to
  // the KV record only.
  const rawCookie = parseCookies(req?.headers?.cookie)[STATE_COOKIE] || '';
  const signed = unsign(rawCookie, clientSecret);
  let consumed = null;
  if (signed) {
    if (!valid(signed)) throw httpError(400, 'invalid login state');
    consumed = signed;
    // Consume the KV copy when it is already visible; a visible
    // record that disagrees means replay/tampering, so fail closed.
    if (store?.takeAuth && /^[A-Za-z0-9_-]{43}$/.test(signed.id || '')) {
      const kvRecord = await store.takeAuth('state', signed.id).catch(() => null);
      if (kvRecord && !valid(kvRecord)) throw httpError(400, 'invalid login state');
    }
  } else {
    const id = readHandle(req, env, 'state');
    const saved = id && store?.getAuth ? await store.getAuth('state', id) : null;
    if (!valid(saved)) throw httpError(400, 'invalid login state');
    consumed = await store.takeAuth('state', id);
    if (!valid(consumed)) throw httpError(400, 'invalid login state');
  }
  if (!code || String(code).length>4096) throw httpError(400, 'invalid login state');
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code: String(code),
    redirect_uri: base + callbackPath(provider),
    client_id: clientId,
  });
  const headers = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
    'User-Agent': 'Timtamz-Bounty-Tracker',
  };
  if (cfg.basicAuthToken) {
    headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
    form.set('code_verifier', consumed.verifier);
  } else {
    form.set('client_secret', clientSecret);
    form.set('code_verifier', consumed.verifier);
  }
  const token = await providerJson(fetchImpl, cfg.tokenUrl, {
    method: 'POST',
    headers,
    body: form.toString(),
  }, 'token');
  if (!token?.access_token) { const err=httpError(502,'provider request failed'); err.stage='token'; throw err; }

  const rawUser = await providerJson(fetchImpl, cfg.userUrl, {
    headers: {
      Authorization: `Bearer ${token.access_token}`,
      Accept: 'application/json',
      'User-Agent': 'Timtamz-Bounty-Tracker',
    },
  }, 'user');
  const user = normalizeUser(provider, rawUser);
  if (!user) throw httpError(502, 'provider request failed');
  return user;
}
