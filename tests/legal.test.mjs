import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { handleRequest } from '../lib/handler.js';
import { legalPage, legalLanguage } from '../lib/legal.js';
import { isDynamicRoute } from '../lib/cloudflare.js';

async function get(path) {
  const captured = { statusCode: 200, headers: new Map(), body: '' };
  const res = {
    set statusCode(code) { captured.statusCode = code; },
    get statusCode() { return captured.statusCode; },
    setHeader(name, value) { captured.headers.set(name.toLowerCase(), value); },
    end(chunk) { captured.body = chunk ? String(chunk) : ''; },
  };
  await handleRequest(
    { url: path, method: 'GET', headers: { host: 'timtamz-bounty-tracker.pages.dev' } },
    res,
    { env: { TIMTAMZ_BASE_URL: 'https://timtamz-bounty-tracker.pages.dev' } },
  );
  return captured;
}

test('privacy and terms pages serve branded EN and ID legal copy', async () => {
  assert.equal(legalLanguage('id'), 'id');
  assert.equal(legalLanguage('xx'), 'en');

  const privacy = await get('/privacy');
  assert.equal(privacy.statusCode, 200);
  assert.match(privacy.headers.get('content-type'), /text\/html/);
  assert.match(privacy.body, /<html lang="en">/);
  assert.match(privacy.body, /Privacy Policy · Timtamz Bounty Tracker/);
  assert.match(privacy.body, /src="\/portrait\.svg\?v=black1" alt="Timtamz"/);
  assert.match(privacy.body, /<h1>Privacy Policy · Timtamz Bounty Tracker<\/h1>/);
  assert.match(privacy.body, /public profile only/);
  assert.match(privacy.body, /Vercel KV \(Upstash Redis\)/);
  assert.match(privacy.body, /30 days/);
  assert.match(privacy.body, /Export, import and deletion/);
  assert.match(privacy.body, /public API/);
  assert.match(privacy.body, /href="\/terms\?lang=en"/);
  assert.doesNotMatch(privacy.body, /itskeiko|Keiko/i);

  const termsId = await get('/terms?lang=id');
  assert.equal(termsId.statusCode, 200);
  assert.match(termsId.body, /<html lang="id">/);
  assert.match(termsId.body, /Persyaratan Layanan · Timtamz Bounty Tracker/);
  assert.match(termsId.body, /Tidak ada izin pengujian/);
  assert.match(termsId.body, /Kebijakan Privasi/);
  assert.match(termsId.body, /href="\/privacy\?lang=id"/);
  assert.doesNotMatch(termsId.body, /itskeiko|Keiko/i);

  assert.match(legalPage('privacy', 'id'), /Kebijakan Privasi/);
  assert.match(legalPage('terms', 'en'), /No testing permission/);
});

test('legal routes are dynamic on Cloudflare and linked from sign-in and footer', async () => {
  assert.equal(isDynamicRoute('/privacy'), true);
  assert.equal(isDynamicRoute('/terms'), true);

  const [index, app, preferences, vercel] = await Promise.all([
    readFile(new URL('../public/index.html', import.meta.url), 'utf8'),
    readFile(new URL('../public/app.js', import.meta.url), 'utf8'),
    readFile(new URL('../public/preferences.js', import.meta.url), 'utf8'),
    readFile(new URL('../vercel.json', import.meta.url), 'utf8'),
  ]);
  assert.match(index, /href="\/privacy">Privacy Policy<\/a>/);
  assert.match(index, /href="\/terms">Terms of Service<\/a>/);
  assert.match(app, /href="\/privacy\?lang='\+legalLang\+'">Privacy Policy<\/a>/);
  assert.match(app, /href="\/terms\?lang='\+legalLang\+'">Terms of Service<\/a>/);
  assert.match(app, /We only read your public profile \(name & avatar\)\. No email, no posting, nothing else\./);
  assert.match(preferences, /Privacy Policy\|Kebijakan Privasi/);
  assert.match(preferences, /Terms of Service\|Persyaratan Layanan/);
  assert.match(vercel, /"source": "\/privacy"/);
  assert.match(vercel, /"source": "\/terms"/);
});
