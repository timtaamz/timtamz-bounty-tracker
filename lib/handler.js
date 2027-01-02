// HTTP routing for Timtamz Bounty Tracker (Vercel functions, Cloudflare
// Pages Functions when its KV binding is present, and local dev).
//
// Public routes:
//   GET  /api/data              all visible programs + stats + flags summary
//   GET  /api/program/<slug>    one visible program
//   GET  /api/changes           change history (?days=7&type=new|reward|paused)
//   GET  /api                   API documentation (HTML)
//   GET  /api/mcp               MCP server info (JSON)
//   POST /api/mcp               MCP JSON-RPC (read-only tools)
//   GET  /program/<slug>        shareable program page (HTML)
//   GET  /changes               changes page (HTML)
//   GET  /changes.xml           RSS feed
//   GET  /llms.txt              machine-readable summary
//   GET  /privacy, /terms       Privacy Policy / Terms of Service (EN/ID)
//
// Hidden records never appear in any response: lib/data.js strips them
// before this layer sees the payload.
//
// Private routes (session cookie required, never cached):
//   GET  /api/auth/<provider>            start OAuth (github|google|x)
//   GET  /auth/<provider>/callback       OAuth callback, sets session
//   POST /api/auth/logout                clear session
//   GET  /api/auth/me                    current session user or null
//   GET  /api/profile                    own profile + version
//   PUT  /api/profile                    save with expectedVersion (409 on conflict)
//   DELETE /api/profile                  delete own profile
// The account for every private route comes from the verified session
// cookie only (lib/auth.js); profile data lives in KV (lib/kv.js).

import { getData, CREDIT, LICENSE_URL } from './data.js';
import {
  PROVIDERS, isProvider,
  startLogin,
  completeLogin,
  readSession,
  createSession,
  revokeSession,
  revokeState,
  listDeviceSessions,
  revokeAllSessions,
  clearSessionCookie,
  clearStateCookie,
} from './auth.js';
import { createKvClient, validateProfileWrite, MAX_PROFILE_BYTES } from './kv.js';
import { legalPage, legalLanguage } from './legal.js';

export const CACHE_CONTROL = 'public, s-maxage=60, stale-while-revalidate=300';
export const DEFAULT_BASE = 'https://timtamz-bounty-tracker.vercel.app';

export const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export function baseUrl(req, env = process.env) {
  if (String(env.TIMTAMZ_BASE_URL || '').trim()) return String(env.TIMTAMZ_BASE_URL).trim().replace(/\/+$/, '');
  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host;
  if (!host) return DEFAULT_BASE;
  const proto = req.headers['x-forwarded-proto'] || (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https');
  return `${proto}://${host}`;
}

function referenceDate(payload) {
  const snap = payload?.snapshot ? Date.parse(payload.snapshot) : NaN;
  return Number.isFinite(snap) ? snap : Date.now();
}

function withinDays(dateStr, days, refMs) {
  if (!dateStr) return false;
  const age = Math.floor(refMs/86400000) - Date.parse(dateStr+'T00:00:00Z')/86400000;
  return age>=0 && age<days;
}

function badInput(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function parseDays(value, fallback = 7) {
  if (value === undefined || value === null || value === '') return fallback;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    throw badInput('days must be an integer between 1 and 365');
  }
  return days;
}

export function searchPrograms(payload, { query = '', min_reward = 0 } = {}) {
  const text = String(query || '').trim().toLowerCase();
  if (text.length > 100) throw badInput('query is too long');
  const min = Number(min_reward ?? 0);
  if (!Number.isFinite(min) || min < 0) throw badInput('min_reward must be a number >= 0');
  return payload.programs.filter(
    (p) =>
      (!text ||
        `${p.company} ${p.slug} ${p.scope} ${p.scope_detail || ''}`.toLowerCase().includes(text)) &&
      (!min || (p.currency==='USD' && p.max_reward >= min)),
  );
}

export function getProgram(payload, slug) {
  const clean = String(slug || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(clean)) throw badInput('invalid slug');
  return payload.programs.find((p) => p.slug === clean) || null;
}

export function listNew(payload, days = 7) {
  const d = parseDays(days);
  const ref = referenceDate(payload);
  return payload.programs
    .filter((p) => p.status === 'Active' && withinDays(p.added, d, ref))
    .sort((a, b) => String(b.added).localeCompare(String(a.added)));
}

export function listChanges(payload, { days, type } = {}) {
  const d = days === undefined || days === null || days === '' ? null : parseDays(days);
  if (type && !['new', 'reward', 'paused'].includes(type)) {
    throw badInput('type must be new, reward or paused');
  }
  const ref = referenceDate(payload);
  return payload.changes.filter(
    (c) => (!type || c.type === type) && (d === null || withinDays(c.date, d, ref)),
  );
}

function envelope(payload, data) {
  return {
    snapshot: payload.snapshot,
    stale: payload.stale,
    fallback: payload.fallback,
    credit: CREDIT,
    license: LICENSE_URL,
    data,
  };
}

// ---------- rate limit (simple, in-memory, per IP) ----------
const hits = new Map();
export function rateLimited(ip, limit = 60, windowMs = 60000, now = Date.now()) {
  const key = ip || 'unknown';
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}
export function _resetRateLimitForTests() {
  hits.clear();
}

function clientIp(req) {
  const fwd = req?.headers?.['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req?.socket?.remoteAddress || 'unknown';
}

// ---------- MCP ----------
export const MCP_TOOLS = [
  {
    name: 'search_programs',
    description:
      'Search visible self-hosted bug bounty programs by text and minimum published maximum reward (USD amounts as published; currency is included per program). Hidden programs are never returned.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional text matched against company, slug and scope.' },
        min_reward: { type: 'number', minimum: 0, description: 'Optional minimum published maximum reward.' },
      },
    },
  },
  {
    name: 'get_program',
    description: 'Get one visible program by its slug. Hidden programs return not found.',
    inputSchema: {
      type: 'object',
      properties: { slug: { type: 'string', description: 'Lowercase program slug.' } },
      required: ['slug'],
    },
  },
  {
    name: 'list_new',
    description: 'List active programs added within the last N days of the data snapshot.',
    inputSchema: {
      type: 'object',
      properties: { days: { type: 'integer', minimum: 1, maximum: 365, default: 7 } },
    },
  },
];

export function mcpCall(payload, name, args = {}) {
  switch (name) {
    case 'search_programs':
      return envelope(payload, searchPrograms(payload, args));
    case 'get_program': {
      const program = getProgram(payload, args.slug);
      if (!program) {
        const err = new Error('program not found');
        err.status = 404;
        throw err;
      }
      return envelope(payload, program);
    }
    case 'list_new':
      return envelope(payload, listNew(payload, args.days ?? 7));
    default:
      throw badInput(`unknown tool: ${name}`);
  }
}

function handleMcp(payload, body) {
  const id = body?.id ?? null;
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
    return fail(-32600, 'invalid JSON-RPC request');
  }
  try {
    switch (body.method) {
      case 'initialize':
        return reply({
          protocolVersion: body.params?.protocolVersion || '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'timtamz-bounty-tracker', version: '1.0.0' },
          instructions:
            'Read-only directory of self-hosted bug bounty programs. Check the official program policy before acting; this directory grants no testing permission. Credit: ' +
            CREDIT,
        });
      case 'notifications/initialized':
        return null; // notification, no response body
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({ tools: MCP_TOOLS });
      case 'tools/call': {
        const data = mcpCall(payload, body.params?.name, body.params?.arguments || {});
        return reply({
          content: [{ type: 'text', text: JSON.stringify(data) }],
          structuredContent: data,
        });
      }
      default:
        return fail(-32601, `method not found: ${body.method}`);
    }
  } catch (err) {
    return fail(err.status === 404 ? -32004 : -32602, String(err.message || err));
  }
}

// ---------- text / HTML rendering ----------
export function llmsText(payload, base) {
  const s = payload.stats;
  const lines = [
    '# Timtamz Bounty Tracker',
    base,
    '',
    'Directory of self-hosted bug bounty programs, tracked in one notebook.',
    payload.snapshot ? `Data snapshot: ${payload.snapshot}` : 'Data snapshot: unavailable',
  ];
  if (payload.fallback) lines.push('Status: fallback snapshot (live data unavailable).');
  else if (payload.stale) lines.push('Status: stale snapshot.');
  if (s) {
    lines.push(
      `${s.total} total records · ${s.active} active · ${s.paused} paused · ${s.visible_active} visible active · ${s.hidden_flagged} hidden (flagged, details withheld)`,
      `${s.full_safe_harbour} with full safe harbour · ${s.with_reward_table} with a published reward table`,
    );
  }
  lines.push(
    `${payload.programs.length} visible programs in the public API`,
    '',
    'Endpoints:',
    `${base}/api`,
    `${base}/api/data`,
    `${base}/api/program/<slug>`,
    `${base}/api/changes`,
    `${base}/api/mcp`,
    `${base}/changes`,
    `${base}/changes.xml`,
    `${base}/program/<slug>`,
    `${base}/privacy`,
    `${base}/terms`,
    '',
    'MCP tools (read-only, POST JSON-RPC to /api/mcp): search_programs(query, min_reward), get_program(slug), list_new(days=7).',
    '',
    'Rules: directory only. Always check the official program policy before acting. Listing here grants no testing permission. Unknown KYC does not mean KYC is not required. Hidden/flagged programs are excluded; only aggregate counts are published. Credit required.',
    CREDIT,
    LICENSE_URL,
  );
  return lines.join('\n') + '\n';
}

const money = (amount, currency) =>
  amount === null || amount === undefined
    ? 'Undisclosed'
    : `${currency || 'USD'} ${Number(amount).toLocaleString('en-US')}`;

export function rssText(payload, base) {
  const labels = { new: 'New program', reward: 'Reward changed', paused: 'Paused' };
  const items = payload.changes
    .map((c) => {
      const title =
        labels[c.type] +
        ' · ' +
        c.company +
        (c.type === 'reward' ? ` · ${money(c.before, c.currency)} → ${money(c.after, c.currency)}` : '');
      return `<item><title>${esc(title)}</title><link>${base}/program/${c.slug}</link><guid isPermaLink="false">${esc([c.slug,c.type,c.date,c.before,c.after,c.currency].join("-"))}</guid><pubDate>${new Date(`${c.date}T12:00:00Z`).toUTCString()}</pubDate></item>`;
    })
    .join('\n');
  const built = payload.snapshot ? new Date(payload.snapshot) : new Date();
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>\n<title>Timtamz Bounty Tracker · Changes</title>\n<link>${base}/changes</link>\n<description>${esc(CREDIT)}</description><language>en</language>\n<lastBuildDate>${built.toUTCString()}</lastBuildDate>\n${items}\n</channel></rss>\n`;
}

function pageShell(title, body, base, description = '', canonicalPath='') {
  const site='https://timtamz-bounty-tracker.vercel.app';
  const href=site+(canonicalPath||({'API':'/api','Changes':'/changes','Programs':'/program'}[title]||'/'));
  description ||= title+' · Public self-hosted bounty directory and snapshot updates from Timtamz.';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Timtamz • Bounty Tracker</title>
<meta name="description" content="${esc(description)}">
${title==='Not found'?'':'<link rel="canonical" href="'+esc(href)+'">'}
<script defer src="/page.js"></script>
<meta name="robots" content="${title==='Not found'?'noindex':'index,follow'}">
<meta property="og:title" content="${esc(title)} · Timtamz Bounty Tracker">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(href)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Timtamz Bounty Tracker">
<meta property="og:image" content="${site}/portrait.svg?v=black1">
<meta property="og:image:type" content="image/svg+xml">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Timtamz Bounty Tracker artwork with Tamz in a black jacket">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)} · Timtamz Bounty Tracker">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${site}/portrait.svg?v=black1">
<meta name="twitter:image:alt" content="Timtamz Bounty Tracker artwork with Tamz in a black jacket">
<link rel="icon" href="/favicon.svg?v=black1" type="image/svg+xml">
<style>
body{font-family:Nunito,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:repeating-linear-gradient(transparent 0 31px,#7d9b8433 31px 32px),#f3f5ec;color:#24382c;margin:0;padding:24px;line-height:1.55;overflow-wrap:anywhere}
main{max-width:820px;margin:0 auto;background:#fffef7;border:1.5px solid #8fae94;border-left:7px double #5f8268;border-radius:16px;box-shadow:4px 5px #b9cdbd;padding:28px}
a{color:#38634a}h1{margin:.2em 0}.tag{display:inline-block;background:#e3efe2;border-radius:999px;padding:2px 10px;font-size:.85em}
.pair{display:flex;justify-content:space-between;gap:16px;border-bottom:1px dashed #b9cdbd;padding:8px 0;flex-wrap:wrap}
pre{background:#24382c;color:#f3f5ec;padding:14px;border-radius:10px;overflow:auto;font-size:.85em}
code{font-family:ui-monospace,Menlo,Consolas,monospace}footer{margin-top:24px;font-size:.9em;color:#5d7264}
.row{display:flex;gap:12px;flex-wrap:wrap;align-items:baseline;border-bottom:1px dashed #b9cdbd;padding:8px 0}
time{color:#5d7264;font-variant-numeric:tabular-nums}
button{border:1px solid currentColor;background:transparent;color:inherit;border-radius:8px;padding:9px;cursor:pointer}a:focus-visible{outline:3px solid #38634a}
.brand{display:flex;align-items:center;gap:12px;margin:14px 0}.brand img{width:54px;height:54px;object-fit:contain}.brand strong{display:block;font-size:24px;line-height:1.1}.brand span{color:#5d7264}
html.dark body,html.dark main{color:#eef5ee;background:#1d2b22}.dark a,.dark footer,.dark time,.dark .brand span{color:#b9d8bf}
</style></head><body><main>
<button id="language" type="button">Indonesia</button> <button id="theme" type="button">Dark mode</button><p><a href="/">← Timtamz • Bounty Tracker</a> · <a href="/changes">Changes</a> · <a href="/api">API</a> · <a href="/llms.txt">llms.txt</a></p>
<header class="brand"><img src="/portrait.svg?v=black1" alt="Timtamz"><div><strong>Timtamz Bounty Tracker</strong><span>Self-hosted bug bounty programs, tracked in one notebook.</span></div></header>
${body}
<footer>Timtamz Bounty Tracker · <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms of Service</a><br>Directory only. Check the official program policy before acting; listing grants no testing permission.</footer>
</main></body></html>`;
}

function programRecords(p){
 const e=p.eligibility
 const local=url=>process.env.TIMTAMZ_DEMO==='1'&&/^https:\/\/alpha\.example\/(payment|policy)$/.test(url)?'/sample-'+url.split('/').pop():url
 const link=(url,label)=>'<a rel="noopener noreferrer nofollow" target="_blank" href="'+esc(local(url))+'">'+esc(label)+' ↗</a>'
 return '<h2>Eligibility</h2><p>Deposit · '+esc(e?.deposit||'Unknown')+'</p><p>Countries · '+esc(!e?'Unknown':e.worldwide?'Worldwide':[e.allowed.length?'Only '+e.allowed.join(', '):'',e.excluded.length?'Except '+e.excluded.join(', '):''].filter(Boolean).join(' · ')||'Unknown')+'</p>'+
 (e?'<p>'+link(e.source,'Policy source')+' · '+esc(e.checked)+'</p>':'')+
 '<h2>Payment evidence</h2>'+((p.payment_evidence||[]).map(q=>'<p>'+esc(q.date)+' · '+link(q.source,q.kind==='publisher'?'Publisher':'Recipient')+(q.amount?' · '+esc(money(q.amount,q.currency)):'')+'</p>').join('')||'<p>No public payment evidence recorded.</p>')+
 '<h2>Observed policy changes</h2>'+((p.policy_history||[]).map(c=>'<p>'+esc(c.at.slice(0,10))+' · '+esc(c.field)+'<br><span translate="no">'+esc(c.before)+' → '+esc(c.after)+'</span></p>').join('')||'<p>No changes recorded yet.</p>')
}
export function programPage(payload, program, base) {
  const checkedTime = Date.parse(`${program.last_checked || ''}T00:00:00Z`);
  const days = Math.floor((Date.now() + 7 * 3600000 - checkedTime) / 86400000);
  const checkedAge = Number.isFinite(days) && days >= 0 ? days : null;
  const checkedLabel = checkedAge === null
    ? 'Unknown'
    : `${checkedAge === 0 ? 'today' : `${checkedAge} day${checkedAge === 1 ? '' : 's'} ago`}${checkedAge > 7 ? ' · Recheck due' : ''}`;
  const tiers = program.rewards.length
    ? program.rewards
        .map((t) => `<div class="pair"><span>${esc(t.label)}</span><b>${esc(money(t.max, program.currency))}</b></div>`)
        .join('')
    : '<p>Undisclosed</p>';
  const body = `<h1 translate="no">${esc(program.company)}</h1>
<p><span class="tag">${esc(program.status)}</span> <span class="tag">${esc(program.safe_harbour)} safe harbour</span> <span class="tag">KYC · ${esc(program.kyc)}</span></p>
<div class="pair"><span>Max reward</span><b>${esc(money(program.max_reward, program.currency))}</b></div>
<div class="pair"><span>Scope</span><b>${esc(program.scope_detail || program.scope)}</b></div>
<div class="pair"><span>Program score</span><b>${program.score === null ? 'Unranked' : `${program.score}/100`}</b></div>
<div class="pair"><span>Added</span><b>${esc(program.added || '—')}</b></div>
<div class="pair"><span>Last checked</span><b>${esc(program.last_checked || '—')} · ${esc(checkedLabel)}</b></div>
<div class="pair"><span>Report contact</span><b${program.contact?' translate="no"':''}>${program.contact ? esc(program.contact) : 'Contact not verified'}</b></div>
${program.kyc === 'Unknown' ? '<p>KYC is unknown and not verified. Unknown KYC never means KYC is not required.</p>' : ''}
${program.official_url ? `<p>Official program URL<br><a rel="nofollow noopener" href="${esc(program.official_url)}">${esc(program.official_url)}</a></p>` : ''}
<h2>Reward table</h2>${tiers}
${programRecords(program)}

${payload.changes.filter(c=>c.slug===program.slug&&c.type==='reward').map(c=>`<p>${esc(c.date)} · ${esc(money(c.before,c.currency))} → ${esc(money(c.after,c.currency))}</p>`).join('')}
<p>JSON: <a href="/api/program/${program.slug}">/api/program/${program.slug}</a> · Snapshot: ${esc(payload.snapshot || 'unavailable')}${payload.fallback ? ' (fallback)' : payload.stale ? ' (stale)' : ''}</p>`;
  return pageShell(
    program.company,
    body,
    base,
    `${program.company} self-hosted bug bounty program: ${program.status}, ${program.safe_harbour} safe harbour, max reward ${money(program.max_reward, program.currency)}.`,
    `/program/${program.slug}`,
  );
}

export function changesPage(payload, base) {
  const labels = { new: 'New program', reward: 'Reward changed', paused: 'Paused' };
  const rows = payload.changes.length
    ? payload.changes
        .map(
          (c) =>
            `<div class="row"><time>${esc(c.date)}</time><a href="/program/${c.slug}">${esc(c.company)}</a><span class="tag">${labels[c.type]}</span>${
              c.type === 'reward' ? `<b>${esc(money(c.before, c.currency))} → ${esc(money(c.after, c.currency))}</b>` : ''
            }</div>`,
        )
        .join('\n')
    : '<p>No changes recorded yet.</p>';
  const body = `<h1>Changes</h1>
<p>New programs, reward changes and programs paused, from the latest data snapshot (${esc(payload.snapshot || 'unavailable')}). RSS: <a href="/changes.xml">/changes.xml</a> · JSON: <a href="/api/changes">/api/changes</a></p>
${rows}`;
  return pageShell('Changes', body, base, 'Timtamz Bounty Tracker change history.');
}

export function apiDocsPage(payload, base) {
  const example = payload.programs[0];
  const exampleJson = example
    ? esc(JSON.stringify(envelope(payload, example), null, 2))
    : esc(JSON.stringify(envelope(payload, null), null, 2));
  const body = `<h1>Timtamz Bounty Tracker API</h1>
<p>Read-only public API for Timtamz Bounty Tracker. Responses are JSON with a
<code>snapshot</code> timestamp, <code>stale</code>/<code>fallback</code> flags and a
<code>credit</code> field. Hidden/flagged programs are never included; only aggregate
counts are published. No per-user data is exposed. Credit required:
<code>${esc(CREDIT)}</code></p>
<h2>Endpoints</h2>
<div class="pair"><span><code>GET /api/data</code></span><b>Optional query, min_reward (USD only), format=compact omits the legacy programs alias. Visible programs, stats, anonymous flag counts, changes</b></div>
<div class="pair"><span><code>GET /api/program/&lt;slug&gt;</code></span><b>One visible program (404 if unknown or hidden)</b></div>
<div class="pair"><span><code>GET /api/changes?days=7&amp;type=reward</code></span><b>Changes; days 1–365, type new|reward|paused</b></div>
<div class="pair"><span><code>GET /api/mcp</code></span><b>MCP server info</b></div>
<div class="pair"><span><code>POST /api/mcp</code></span><b>MCP JSON-RPC tools: search_programs(query, min_reward), get_program(slug), list_new(days=7). Rate limit 60/minute per IP.</b></div>
<div class="pair"><span><code>GET /llms.txt</code></span><b>Machine-readable summary</b></div>
<div class="pair"><span><code>GET /changes.xml</code></span><b>RSS feed of changes</b></div>
<div class="pair"><span><code>GET /program/&lt;slug&gt;</code></span><b>Shareable program page</b></div>
<h2>Example</h2>
<p><code>GET ${esc(base)}/api/program/${example ? esc(example.slug) : '&lt;slug&gt;'}</code></p>
<pre>${exampleJson}</pre>
<p>Errors: <code>400</code> invalid input, <code>404</code> program unavailable,
<code>429</code> rate limit (MCP). Dates are UTC. Rewards keep their published currency;
unknown KYC never means KYC is not required.</p>`;
  return pageShell('API', body, base, 'Timtamz Bounty Tracker API documentation.');
}

// ---------- request handling ----------
function send(res, status, body, contentType, cache = CACHE_CONTROL) {
  if(status>=400){res.setHeader('X-Robots-Tag','noindex');cache='no-store'}
  res.statusCode = status;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', cache);
  res.end(body);
}
const sendJson = (res, status, obj, cache) =>
  send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8', cache);

async function readBody(req, maxBytes = 1024 * 1024) {
  if (req.body !== undefined && req.body !== null) {
    const text = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      const err = new Error('request body is too large');
      err.status = 413;
      throw err;
    }
    return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const err = new Error('request body is too large');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

// Normalize the many ways a route can arrive: direct paths (local dev),
// /api/[...route] catch-all, and vercel.json rewrites that map public
// non-/api paths onto internal /api/_* paths.
export function normalizeRoute(pathname) {
  let p = pathname.replace(/\/+$/, '') || '/';
  if (p.startsWith('/api/_')) p = '/' + p.slice('/api/_'.length);
  if (p === '/api' || p === '/docs') return '/api-docs';
  return p;
}

// ---------- private auth / profile routes ----------
function redirect(res, location, cookies = []) {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.end();
}

function sameOrigin(req, base) {
  return req?.headers?.origin === base &&
    (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin');
}
function storeFor(deps, env) {
  if (deps.kv) return deps.kv;
  try { return createKvClient({ env, fetchImpl: deps.fetchImpl }); } catch { return null; }
}

// Returns true when the route was a private auth/profile route.
async function handlePrivate(req, res, route, url, base, method, deps) {
  const env = deps.env || process.env;
  const isAuth = route.startsWith('/api/auth/') || route.startsWith('/auth/');
  if (!isAuth && route !== '/api/profile') return false;
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  const store = storeFor(deps, env);

  if (route === '/api/auth/me') {
    if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' }, 'no-store'), true;
    const session = store ? await readSession(req, store, env) : null;
    const providers=store?Object.keys(PROVIDERS).filter(key=>{
      const cfg=PROVIDERS[key];
      return env[cfg.clientIdEnv]?.trim() && env[cfg.clientSecretEnv]?.trim();
    }):[];
    return sendJson(res, 200, session ? { user: session.user, binding: session.binding, expiresAt: session.expiresAt } : { user: null, providers }, 'no-store'), true;
  }

  if (route === '/api/auth/logout') {
    if (method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' }, 'no-store'), true;
    if (!sameOrigin(req, base)) return sendJson(res, 403, { error: 'cross-origin request' }, 'no-store'), true;
    try {
      if (!store) throw new Error('not configured');
      if(req.headers['x-timtamz-session']){
        const active=await readSession(req,store,env);
        if(active&&active.binding!==req.headers['x-timtamz-session'])return sendJson(res,401,{error:'session changed'},'no-store'),true;
      }
      await revokeSession(req, store, env);
      await revokeState(req, store, env);
    } catch { return sendJson(res, 503, { error: 'logout failed' }, 'no-store'), true; }
    res.setHeader('Set-Cookie', [clearSessionCookie(), clearStateCookie()]);
    return sendJson(res, 200, { ok: true }, 'no-store'), true;
  }

  if (route === '/api/auth/sessions' || route === '/api/auth/sessions/revoke-all') {
    const session = store ? await readSession(req, store, env) : null;
    if (!session) return sendJson(res, 401, { error: 'session changed or expired' }, 'no-store'), true;
    if(req.headers['x-timtamz-session'] && req.headers['x-timtamz-session']!==session.binding)return sendJson(res,401,{error:'session changed'},'no-store'),true;
    if (route.endsWith('/revoke-all')) {
      if (method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' }, 'no-store'), true;
      if (!sameOrigin(req, base)) return sendJson(res, 403, { error: 'cross-origin request' }, 'no-store'), true;
      const revoked = await revokeAllSessions(session, store);
      res.setHeader('Set-Cookie', [clearSessionCookie(), clearStateCookie()]);
      return sendJson(res, 200, { ok: true, revoked }, 'no-store'), true;
    }
    if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' }, 'no-store'), true;
    return sendJson(res, 200, { sessions: await listDeviceSessions(session, store) }, 'no-store'), true;
  }

  const callbackMatch = route.match(/^\/auth\/([^/]+)\/callback$/) || route.match(/^\/api\/auth\/callback\/([^/]+)$/);
  if (callbackMatch) {
    const provider = callbackMatch[1];
    if (method !== 'GET' || !isProvider(provider)) {
      return sendJson(res, 404, { error: 'not found' }, 'no-store'), true;
    }
    try {
      if (url.searchParams.getAll('state').length !== 1 || url.searchParams.getAll('code').length > 1) throw new Error('invalid callback');
      const user = await completeLogin(
        provider,
        { code: url.searchParams.get('error') ? null : url.searchParams.get('code'), state: url.searchParams.get('state') },
        req, base, { env, fetchImpl: deps.fetchImpl, store },
      );
      const created = await createSession(user, store, env, Date.now(), req.headers['user-agent'] || '');
      redirect(res, '/?auth=ok', [created.cookie, clearStateCookie()]);
    } catch (err) {
      // Server-side only, no code/state/secret: names the failing
      // stage (state, token, user, session) and the provider error
      // code so a failed login is diagnosable from platform logs.
      console.error(JSON.stringify({
        event: 'auth_callback_failed', provider,
        status: err?.status || 500, stage: err?.stage || 'state-or-session',
        providerError: err?.providerError || null,
        providerStatus: err?.providerStatus || null,
        message: String(err?.message || err).slice(0, 120),
      }));
      redirect(res, '/?auth=failed', [clearStateCookie()]);
    }
    return true;
  }

  if (isAuth) {
    const provider = route.match(/^\/(?:api\/)?auth\/([^/]+)$/)?.[1] || '';
    if (!isProvider(provider)) return sendJson(res, 404, { error: 'not found' }, 'no-store'), true;
    if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' }, 'no-store'), true;
    try {
      const { url: authorizeUrl, setCookie } = await startLogin(provider, base, store, env);
      // Switching accounts revokes the old app session first.
      try { await revokeSession(req, store, env); } catch {}
      redirect(res, authorizeUrl, [setCookie, clearSessionCookie()]);
    } catch (err) {
      sendJson(res, err.status || 500, { error: 'login is not configured' }, 'no-store');
    }
    return true;
  }

  // /api/profile — account from server session; binding fences stale tabs.
  const session = store ? await readSession(req, store, env) : null;
  if (!session) return sendJson(res, 401, { error: 'session changed or expired' }, 'no-store'), true;
  if (req.headers['x-timtamz-session'] !== session.binding) {
    return sendJson(res, 401, { error: 'session changed or expired' }, 'no-store'), true;
  }
  if (method !== 'GET' && !sameOrigin(req, base)) {
    return sendJson(res, 403, { error: 'cross-origin request' }, 'no-store'), true;
  }
  const user = session.user;
  const kv = store;
  if (method === 'GET') {
    const stored = await kv.getProfile(user);
    return sendJson(res, 200, stored, 'no-store'), true;
  }
  if (method === 'PUT' || method === 'DELETE') {
    let body;
    try {
      body = await readBody(req, MAX_PROFILE_BYTES + 64 * 1024);
    } catch (err) {
      return sendJson(res, err.status || 400, { error: String(err.message || err) }, 'no-store'), true;
    }
    const { expectedVersion, profile } = validateProfileWrite(
      method === 'DELETE' ? { expectedVersion: body?.expectedVersion, profile: {} } : body,
    );
    const result = method === 'DELETE'
      ? await kv.deleteProfile(user, expectedVersion)
      : await kv.putProfile(user, profile, expectedVersion);
    if (!result.ok) {
      return sendJson(res, 409, {
        error: 'version conflict', version: result.version,
        updatedAt: result.updatedAt, profile: result.profile,
      }, 'no-store'), true;
    }
    return sendJson(res, 200, { version: result.version, updatedAt: result.updatedAt }, 'no-store'), true;
  }
  return sendJson(res, 405, { error: 'method not allowed' }, 'no-store'), true;
}

export async function handleRequest(req, res, deps = {}) {
  const url = new URL(req.url || '/', 'http://localhost');
  const route = normalizeRoute(url.pathname);
  const base = baseUrl(req, deps.env || process.env);
  const method = (req.method || 'GET').toUpperCase();
  try {
    if(route.startsWith('/api/auth/')||route==='/api/profile')res.setHeader('X-Robots-Tag','noindex, nofollow');
    if (await handlePrivate(req, res, route, url, base, method, deps)) return;
    if (route === '/privacy' || route === '/terms') {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      return send(res, 200, legalPage(route.slice(1), legalLanguage(url.searchParams.get('lang')), base), 'text/html; charset=utf-8');
    }
    const payload = await getData();
    if(payload.fallback||payload.stale)res.setHeader('X-Robots-Tag','noindex');

    if(route==='/sitemap.xml'){
      if(payload.fallback&&!payload.programs.length)return sendJson(res,503,{error:'Catalog unavailable'},'no-store');
      const paths=['/','/changes','/api','/privacy','/terms',...payload.programs.map(p=>'/program/'+p.slug)];
      return send(res,200,'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(p=>'<url><loc>https://timtamz-bounty-tracker.vercel.app'+esc(p)+'</loc></url>').join('')+'</urlset>','application/xml; charset=utf-8');
    }
    if (route === '/api/data') {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      const compact=url.searchParams.get('format')==='compact';
      const list=searchPrograms(payload,Object.fromEntries(url.searchParams));
      return sendJson(res, 200, {
        ...envelope(payload, list),
        ...(compact?{}:{programs:list}),
        stats: payload.stats,
        changes: payload.changes,
        flags: payload.flags,
      });
    }

    if (route.startsWith('/api/program/')) {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      const program = getProgram(payload, decodeURIComponent(route.slice('/api/program/'.length)));
      if (!program) return sendJson(res, 404, { error: 'program not found' });
      return sendJson(res, 200, envelope(payload, program));
    }

    if (route === '/api/changes') {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      const data = listChanges(payload, {
        days: url.searchParams.get('days') ?? undefined,
        type: url.searchParams.get('type') || undefined,
      });
      return sendJson(res, 200, envelope(payload, data));
    }

    if (route === '/api/mcp') {
      if (rateLimited(clientIp(req))) {
        res.setHeader('Retry-After', '60');
        return sendJson(res, 429, {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32029, message: 'rate limit exceeded: 60 requests per minute' },
        });
      }
      if (method === 'GET') {
        return sendJson(res, 200, {
          name: 'timtamz-bounty-tracker',
          version: '1.0.0',
          transport: 'JSON-RPC 2.0 over HTTP POST',
          read_only: true,
          rate_limit: '60 requests per minute per IP',
          tools: MCP_TOOLS,
          snapshot: payload.snapshot,
          stale: payload.stale,
          fallback: payload.fallback,
          credit: CREDIT,
        });
      }
      if (method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
      let body;
      try {
        body = await readBody(req);
      } catch {
        return sendJson(res, 400, {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'parse error' },
        });
      }
      const result = handleMcp(payload, body);
      if (result === null) {
        res.statusCode = 202;
        res.setHeader('Cache-Control', 'no-store');
        return res.end();
      }
      return sendJson(res, 200, result, 'no-store');
    }

    if (route === '/api-docs') {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      return send(res, 200, apiDocsPage(payload, base), 'text/html; charset=utf-8');
    }

    if (route === '/llms.txt') {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      return send(res, 200, llmsText(payload, base), 'text/plain; charset=utf-8');
    }

    if (route === '/changes.xml') {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      return send(res, 200, rssText(payload, base), 'application/rss+xml; charset=utf-8');
    }

    if (route === '/changes') {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      return send(res, 200, changesPage(payload, base), 'text/html; charset=utf-8');
    }

    if (route.startsWith('/program/')) {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      const program = getProgram(payload, decodeURIComponent(route.slice('/program/'.length)));
      if (!program) {
        return send(
          res,
          404,
          pageShell('Not found', '<h1>Program unavailable</h1><p>This program is unknown or not publicly listed.</p>', base),
          'text/html; charset=utf-8',
        );
      }
      return send(res, 200, programPage(payload, program, base), 'text/html; charset=utf-8');
    }

    if (route === '/program') {
      // Vercel rewrite target: /program/<slug> -> /api/_program?slug=<slug>
      // (plain Vercel functions do not match multi-segment catch-alls, so
      // the slug travels as a query parameter on a single-segment route).
      const slugParam = url.searchParams.get('slug');
      if (slugParam) {
        if (method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
        const program = getProgram(payload, slugParam);
        if (!program) {
          return send(
            res,
            404,
            pageShell('Not found', '<h1>Program unavailable</h1><p>This program is unknown or not publicly listed.</p>', base),
            'text/html; charset=utf-8',
          );
        }
        return send(res, 200, programPage(payload, program, base), 'text/html; charset=utf-8');
      }
      const items = payload.programs
        .map((p) => `<div class="row"><a href="/program/${p.slug}">${esc(p.company)}</a><span class="tag">${esc(p.status)}</span></div>`)
        .join('\n');
      return send(
        res,
        200,
        pageShell('Programs', `<h1>Programs</h1>\n${items || '<p>No visible programs yet.</p>'}`, base),
        'text/html; charset=utf-8',
      );
    }

    return sendJson(res, 404, { error: 'not found' });
  } catch (err) {
    const status = err.status || 500;
    const cache =
      route.startsWith('/api/auth/') || route.startsWith('/auth/') || route === '/api/profile' ? 'no-store' : undefined;
    return sendJson(res, status, { error: String(err.message || err) }, cache);
  }
}
