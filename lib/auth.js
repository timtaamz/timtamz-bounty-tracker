// OAuth login for Timtamz Bounty Tracker (GitHub, Google, X).
//
// Flow: GET /api/auth/<provider> redirects to the provider with a signed
// state cookie; every provider uses PKCE S256. The provider returns to
// GET /api/auth/callback/<provider>; after the code exchange the server
// sets an opaque signed handle cookie; the revocable session record
// (8 hours) lives server-side in KV. No provider tokens are stored. The signing secret comes from
// TIMTAMZ_SESSION_SECRET and is never sent to the client.

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const APP_NAME = 'Timtamz Bounty Tracker';
export const SESSION_COOKIE = 'timtamz_session';
export const STATE_COOKIE = 'timtamz_oauth_state';
export const SESSION_MAX_AGE = 8 * 60 * 60; // 8 hours, seconds
export const STATE_MAX_AGE = 10 * 60; // 10 minutes, seconds

export const PROVIDERS = {
  github: {
    label: 'GitHub',
    clientIdEnv: 'TIMTAMZ_GITHUB_CLIENT_ID',
    clientSecretEnv: 'TIMTAMZ_GITHUB_CLIENT_SECRET',
    authorizeUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    userUrl: 'https://api.github.com/user',
    scope: 'read:user',
    pkce: true,
    basicAuthToken: false,
  },
  google: {
    label: 'Google',
    clientIdEnv: 'TIMTAMZ_GOOGLE_CLIENT_ID',
    clientSecretEnv: 'TIMTAMZ_GOOGLE_CLIENT_SECRET',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    userUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
    scope: 'openid profile email',
    pkce: true,
    basicAuthToken: false,
  },
  x: {
    label: 'X (Twitter)',
    clientIdEnv: 'TIMTAMZ_X_CLIENT_ID',
    clientSecretEnv: 'TIMTAMZ_X_CLIENT_SECRET',
    authorizeUrl: 'https://twitter.com/i/oauth2/authorize',
    tokenUrl: 'https://api.twitter.com/2/oauth2/token',
    userUrl: 'https://api.twitter.com/2/users/me?user.fields=profile_image_url',
    scope: 'tweet.read users.read',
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

export function sessionSecret(env = process.env) {
  const secret = env.TIMTAMZ_SESSION_SECRET;
  if (!secret || String(secret).length < 32) {
    throw httpError(503, 'login is not configured');
  }
  return String(secret);
}

function providerCredentials(provider, env) {
  const cfg = PROVIDERS[provider];
  const clientId = env[cfg.clientIdEnv];
  const clientSecret = env[cfg.clientSecretEnv];
  if (!clientId || !clientSecret) throw httpError(503, 'login is not configured');
  return { cfg, clientId: String(clientId), clientSecret: String(clientSecret) };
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
export const clearStateCookie = () => cookie(STATE_COOKIE, '', 0, '/api/auth');

// ---------- server-side session / state records ----------
const randomHandle=()=>randomBytes(32).toString('base64url');
const seconds=(now)=>Math.floor(now/1000);
function readHandle(req,env,kind,now=Date.now()){
  let secret;try{secret=sessionSecret(env)}catch{return null}
  const payload=unsign(parseCookies(req?.headers?.cookie)[kind==='session'?SESSION_COOKIE:STATE_COOKIE],secret);
  return payload?.v===2&&payload.kind===kind&&typeof payload.id==='string'&&/^[A-Za-z0-9_-]{43}$/.test(payload.id)&&Number.isInteger(payload.exp)&&payload.exp>seconds(now)?payload.id:null;
}
export async function createSession(user,store,env=process.env,now=Date.now()){
  if(!store?.saveAuth)throw httpError(503,'login is not configured');
  const id=randomHandle(),exp=seconds(now)+SESSION_MAX_AGE;
  const session={user,binding:randomHandle(),expiresAt:exp*1000};
  await store.saveAuth('session',id,session,SESSION_MAX_AGE);
  return {session,cookie:cookie(SESSION_COOKIE,sign({v:2,kind:'session',id,exp},sessionSecret(env)),SESSION_MAX_AGE)};
}
export async function readSession(req,store,env=process.env,now=Date.now()){
  const id=readHandle(req,env,'session',now);
  if(!id||!store?.getAuth)return null;
  let session;try{session=await store.getAuth('session',id)}catch{return null}
  if(!session?.user||!isProvider(session.user.provider)||!session.user.id||typeof session.binding!=='string'||!Number.isFinite(session.expiresAt)||session.expiresAt<=now)return null;
  return {user:{provider:session.user.provider,id:String(session.user.id),name:String(session.user.name||''),username:String(session.user.username||''),avatar:String(session.user.avatar||'')},binding:session.binding,expiresAt:session.expiresAt};
}
export async function revokeSession(req,store,env=process.env){const id=readHandle(req,env,'session');if(id)await store.deleteAuth('session',id)}
export async function revokeState(req,store,env=process.env){const id=readHandle(req,env,'state');if(id)await store.deleteAuth('state',id)}

// ---------- OAuth start ----------
export function callbackPath(provider){return `/api/auth/callback/${provider}`}
export async function startLogin(provider,base,store,env=process.env,now=Date.now()){
  if(!isProvider(provider))throw httpError(404,'unknown provider');
  if(!store?.saveAuth)throw httpError(503,'login is not configured');
  const secret=sessionSecret(env);const {cfg,clientId}=providerCredentials(provider,env);
  const id=randomHandle(),state=randomHandle(),verifier=randomHandle(),exp=seconds(now)+STATE_MAX_AGE;
  await store.saveAuth('state',id,{provider,state,verifier,base,exp},STATE_MAX_AGE);
  const params=new URLSearchParams({client_id:clientId,redirect_uri:base+callbackPath(provider),response_type:'code',scope:cfg.scope,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
  if(provider==='google')params.set('prompt','select_account');
  return {url:`${cfg.authorizeUrl}?${params}`,setCookie:cookie(STATE_COOKIE,sign({v:2,kind:'state',id,exp},secret),STATE_MAX_AGE,'/api/auth')};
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
      username: String(raw.email ? String(raw.email).split('@')[0] : ''),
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

async function providerJson(fetchImpl, url, options) {
  const res = await fetchImpl(url, {redirect:'error',signal:AbortSignal.timeout(10000),...options});
  if (!res.ok) throw httpError(502, 'provider request failed');
  return res.json();
}

export async function completeLogin(
  provider,
  { code, state },
  req,
  base,
  { env = process.env, fetchImpl = fetch, now = Date.now(), store } = {},
) {
  if (!isProvider(provider)) throw httpError(404, 'unknown provider');
  const secret = sessionSecret(env);
  const { cfg, clientId, clientSecret } = providerCredentials(provider, env);
  const id = readHandle(req, env, 'state', now);
  const saved = id && store?.getAuth ? await store.getAuth('state', id) : null;
  const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
  if (!code || String(code).length>4096 || !saved || saved.provider !== provider || saved.base !== base || !equal(saved.state,state) || !saved.verifier || !Number.isInteger(saved.exp) || saved.exp <= seconds(now)) {
    throw httpError(400, 'invalid login state');
  }
  const consumed = await store.takeAuth('state', id);
  if (!consumed || !equal(consumed.state,state)) throw httpError(400, 'invalid login state');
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
  });
  if (!token?.access_token) throw httpError(502, 'provider request failed');

  const rawUser = await providerJson(fetchImpl, cfg.userUrl, {
    headers: {
      Authorization: `Bearer ${token.access_token}`,
      Accept: 'application/json',
      'User-Agent': 'Timtamz-Bounty-Tracker',
    },
  });
  const user = normalizeUser(provider, rawUser);
  if (!user) throw httpError(502, 'provider request failed');
  return user;
}
