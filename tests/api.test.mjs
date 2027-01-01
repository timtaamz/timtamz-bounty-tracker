// API / data-layer tests (node:test, no dependencies).
// Run: node --test tests/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { buildPayload, normalizeProgram, _resetCacheForTests } from '../lib/data.js';
import {
  handleRequest,
  searchPrograms,
  getProgram,
  listNew,
  listChanges,
  mcpCall,
  llmsText,
  programPage,
  rssText,
  rateLimited,
  _resetRateLimitForTests,
} from '../lib/handler.js';

const RAW = [
  {
    company: 'Acme Cloud',
    url: 'https://acme.example.com/security',
    status: 'active',
    safe_harbour: 'full',
    kyc: 'unknown',
    scope: 'defined',
    contact: 'security@acme.example.com',
    payout_table: { critical: 10000, high: 5000, medium: 1000, low: 250 },
    max_payout: 10000,
    currency: 'USD',
    added_at: '2026-12-30',
    last_checked: '2026-12-31',
    evidence_quotes: { scope: 'PRIVATE EVIDENCE' },
    notes: 'PRIVATE NOTE',
    targets: ['*.acme.example.com'],
  },
  {
    company: 'Beta Labs',
    url: 'https://beta.example.org/bounty',
    status: 'paused',
    safe_harbour: 'partial',
    identity_verification: 'required',
    scope: 'unknown',
    contact: 'https://beta.example.org/report',
    rewards: null,
    max_payout: null,
    currency: null,
    first_seen_at: '2026-12-20',
    last_checked: '2026-12-28',
  },
  {
    company: 'Secret Hidden Co',
    url: 'https://hidden.example.net/bounty',
    status: 'active',
    safe_harbour: 'unknown',
    kyc: 'required',
    contact: 'security@hidden.example.net',
    payout_table: { critical: 99999 },
    max_payout: 99999,
    currency: 'USD',
    added_at: '2026-12-31',
    last_checked: '2026-12-31',
    hidden: true,
    visibility: 'hidden',
    flag: {
      status: 'community-reported',
      visibility: 'hidden',
      reason: 'Report about hidden.example.net PRIVATE REASON',
      evidence_url: 'https://flags.example.net/secret',
    },
  },
];
const CHANGES = [
  { slug: 'acme-cloud', company: 'Acme Cloud', type: 'reward', date: '2026-12-31', before: 8000, after: 10000, currency: 'USD' },
  { slug: 'acme-cloud', company: 'Acme Cloud', type: 'new', date: '2026-12-30' },
  { slug: 'beta-labs', company: 'Beta Labs', type: 'paused', date: '2026-12-28' },
  { slug: 'secret-hidden-co', company: 'Secret Hidden Co', type: 'new', date: '2026-12-31' },
];
const STATS = {
  generated_at: '2027-01-01',
  counts: { active: 2, visible_active: 1, hidden_flagged: 1, paused: 1, total: 3 },
  full_safe_harbour: 1,
  with_reward_table: 1,
  average_score: 90,
};
const MANIFEST = { generated_at_utc: '2027-01-01T00:24:45Z' };

const payload = buildPayload({
  programsRaw: RAW,
  statsRaw: STATS,
  manifestRaw: MANIFEST,
  changesRaw: CHANGES,
  source: 'test',
});

test('hidden records are stripped, only anonymous counts remain', () => {
  assert.equal(payload.programs.length, 2);
  assert.equal(payload.flags.total, 1);
  assert.equal(payload.flags.hidden_active, 1);
  assert.deepEqual(payload.flags.anonymous, [{ status: 'Active', flagged: true }]);
  const serialized = JSON.stringify(payload);
  for (const leak of ['Secret Hidden', 'hidden.example.net', 'PRIVATE REASON', 'flags.example.net', '99999']) {
    assert.ok(!serialized.includes(leak), `leaked: ${leak}`);
  }
});

test('private fields are not forwarded', () => {
  const serialized = JSON.stringify(payload);
  assert.ok(!serialized.includes('PRIVATE EVIDENCE'));
  assert.ok(!serialized.includes('PRIVATE NOTE'));
  assert.ok(!serialized.includes('*.acme.example.com'));
});

test('normalization: slug, status, safe harbour, kyc, tiers, score', () => {
  const acme = payload.programs.find((p) => p.slug === 'acme-cloud');
  assert.equal(acme.status, 'Active');
  assert.equal(acme.safe_harbour, 'Full');
  assert.equal(acme.kyc, 'Unknown');
  assert.equal(acme.scope, 'Defined scope');
  assert.deepEqual(acme.rewards.map((t) => t.label), ['Critical', 'High', 'Medium', 'Low']);
  assert.equal(acme.score, 98); // 40 reward + 25 harbour + 15 contact + 10 active + 8 tiers
  const beta = payload.programs.find((p) => p.slug === 'beta-labs');
  assert.equal(beta.status, 'Paused');
  assert.equal(beta.kyc, 'Required');
  assert.equal(beta.score, null); // paused = unranked
  assert.equal(normalizeProgram({}), null);
});

test('changes for hidden programs are dropped', () => {
  assert.equal(payload.changes.length, 3);
  assert.ok(payload.changes.every((c) => c.slug !== 'secret-hidden-co'));
});

test('search / get / list_new / changes queries', () => {
  assert.equal(searchPrograms(payload, { query: 'acme' }).length, 1);
  assert.equal(searchPrograms(payload, { min_reward: 5000 }).length, 1);
  assert.equal(searchPrograms(payload, { query: 'hidden' }).length, 0);
  assert.equal(getProgram(payload, 'acme-cloud').company, 'Acme Cloud');
  assert.equal(getProgram(payload, 'secret-hidden-co'), null);
  assert.throws(() => getProgram(payload, '../etc'), /invalid slug/);
  assert.deepEqual(listNew(payload, 7).map((p) => p.slug), ['acme-cloud']);
  assert.equal(listChanges(payload, { type: 'reward' }).length, 1);
  assert.throws(() => listChanges(payload, { days: 0 }), /days/);
  assert.throws(() => searchPrograms(payload, { min_reward: -1 }), /min_reward/);
});

test('MCP tools', () => {
  const found = mcpCall(payload, 'search_programs', { query: 'acme', min_reward: 1000 });
  assert.equal(found.data.length, 1);
  assert.equal(mcpCall(payload, 'get_program', { slug: 'beta-labs' }).data.status, 'Paused');
  assert.throws(() => mcpCall(payload, 'get_program', { slug: 'secret-hidden-co' }), /not found/);
  assert.equal(mcpCall(payload, 'list_new', { days: 7 }).data.length, 1);
  assert.throws(() => mcpCall(payload, 'nope', {}), /unknown tool/);
});

test('llms.txt and RSS carry counts and credit, no hidden details', () => {
  const llms = llmsText(payload, 'https://example.test');
  assert.match(llms, /3 total records/);
  assert.match(llms, /Timtamz Bounty Tracker/);
  assert.ok(!llms.includes('Secret Hidden'));
  const rss = rssText(payload, 'https://example.test');
  assert.match(rss, /<rss version="2.0">/);
  assert.match(rss, /Acme Cloud/);
  assert.ok(!rss.includes('Secret Hidden'));
});

test('rate limit: 60 per minute per IP', () => {
  _resetRateLimitForTests();
  const now = 1_000_000;
  for (let i = 0; i < 60; i++) assert.equal(rateLimited('1.2.3.4', 60, 60000, now + i), false);
  assert.equal(rateLimited('1.2.3.4', 60, 60000, now + 100), true);
  assert.equal(rateLimited('5.6.7.8', 60, 60000, now + 100), false);
  assert.equal(rateLimited('1.2.3.4', 60, 60000, now + 61000), false);
});

// ---- HTTP integration over a local data directory ----
let server;
let base;

before(async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'bounty-data-'));
  await writeFile(path.join(dir, 'programs.json'), JSON.stringify(RAW));
  await writeFile(path.join(dir, 'stats.json'), JSON.stringify(STATS));
  await writeFile(path.join(dir, 'manifest.json'), JSON.stringify(MANIFEST));
  await writeFile(path.join(dir, 'changes.json'), JSON.stringify(CHANGES));
  process.env.BOUNTY_DATA_DIR = dir;
  delete process.env.GITHUB_DATA_TOKEN;
  _resetCacheForTests();
  _resetRateLimitForTests();
  server = createServer((req, res) => handleRequest(req, res));
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  delete process.env.BOUNTY_DATA_DIR;
  _resetCacheForTests();
  await new Promise((resolve) => server.close(resolve));
});

test('HTTP routes', async () => {
  const data = await (await fetch(`${base}/api/data`)).json();
  assert.equal(data.programs.length, 2);
  assert.equal(data.stats.total, 3);
  assert.equal(data.flags.total, 1);
  assert.equal(data.fallback, false);

  const one = await fetch(`${base}/api/program/acme-cloud`);
  assert.equal(one.status, 200);
  assert.match(one.headers.get('cache-control'), /s-maxage=900/);
  assert.equal((await one.json()).data.company, 'Acme Cloud');

  assert.equal((await fetch(`${base}/api/program/secret-hidden-co`)).status, 404);
  assert.equal((await fetch(`${base}/program/secret-hidden-co`)).status, 404);

  const changes = await (await fetch(`${base}/api/changes?days=7&type=reward`)).json();
  assert.equal(changes.data.length, 1);
  assert.equal((await fetch(`${base}/api/changes?days=0`)).status, 400);

  const llms = await (await fetch(`${base}/llms.txt`)).text();
  assert.match(llms, /Timtamz Bounty Tracker/);
  assert.ok(!llms.includes('Secret Hidden'));

  const rss = await fetch(`${base}/changes.xml`);
  assert.match(rss.headers.get('content-type'), /rss\+xml/);
  assert.match(await rss.text(), /Acme Cloud/);

  const page = await (await fetch(`${base}/program/acme-cloud`)).text();
  assert.match(page, /Acme Cloud/);
  assert.match(page, /Timtamz • Bounty Tracker/);

  const changesPage = await (await fetch(`${base}/changes`)).text();
  assert.match(changesPage, /Reward changed/);

  const docs = await (await fetch(`${base}/api`)).text();
  assert.match(docs, /\/api\/data/);
  assert.match(docs, /search_programs/);

  // Vercel rewrite targets resolve to the same routes.
  const rewritten = await (await fetch(`${base}/api/_llms.txt`)).text();
  assert.match(rewritten, /Timtamz Bounty Tracker/);
  const rewrittenProgram = await fetch(`${base}/api/_program/acme-cloud`);
  assert.equal(rewrittenProgram.status, 200);
  // Production rewrite shape: slug as query on a single-segment route.
  const rewrittenQuery = await fetch(`${base}/api/_program?slug=acme-cloud`);
  assert.equal(rewrittenQuery.status, 200);
  assert.match(await rewrittenQuery.text(), /Acme Cloud/);
  assert.equal((await fetch(`${base}/api/_program?slug=secret-hidden-co`)).status, 404);
});

test('HTTP MCP JSON-RPC', async () => {
  const info = await (await fetch(`${base}/api/mcp`)).json();
  assert.equal(info.read_only, true);
  assert.equal(info.tools.length, 3);

  const call = async (body) =>
    (
      await fetch(`${base}/api/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    ).json();

  const init = await call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.serverInfo.name, 'timtamz-bounty-tracker');

  const list = await call({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(
    list.result.tools.map((t) => t.name),
    ['search_programs', 'get_program', 'list_new'],
  );

  const search = await call({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'search_programs', arguments: { query: 'acme', min_reward: 1000 } },
  });
  assert.equal(search.result.structuredContent.data.length, 1);
  assert.ok(!JSON.stringify(search).includes('Secret Hidden'));

  const hidden = await call({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'get_program', arguments: { slug: 'secret-hidden-co' } },
  });
  assert.ok(hidden.error);
});

test('production routing shape: explicit program function + single-segment rewrite', () => {
  // Plain Vercel functions do not match multi-segment catch-alls, so
  // /api/program/<slug> needs its own function file and /program/:slug
  // must rewrite to a single-segment route carrying the slug as query.
  const root = new URL('..', import.meta.url);
  assert.ok(existsSync(new URL('api/program/[slug].js', root)));
  const vercel = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8'));
  const rewrite = vercel.rewrites.find((r) => r.source === '/program/:slug');
  assert.equal(rewrite.destination, '/api/_program?slug=:slug');
});

test('missing contact is labeled not verified, never invented', () => {
  const program = {
    slug: 'no-contact-co',
    company: 'No Contact Co',
    status: 'Paused',
    safe_harbour: 'Unknown',
    kyc: 'Unknown',
    scope: 'Unknown',
    score: null,
    added: '2026-12-20',
    last_checked: '2026-12-28',
    contact: null,
    official_url: 'https://example.test/bounty',
    rewards: [],
    currency: 'USD',
    max_reward: null,
  };
  const html = programPage(payload, program, 'https://example.test');
  assert.match(html, /Report contact<\/span><b>Contact not verified<\/b>/);
});

test('fallback when no data source is configured', async () => {
  delete process.env.BOUNTY_DATA_DIR;
  _resetCacheForTests();
  const data = await (await fetch(`${base}/api/data`)).json();
  assert.equal(data.fallback, true);
  assert.equal(data.stale, true);
  assert.deepEqual(data.programs, []);
  assert.equal(data.stats, null);
});
