// Server-side data layer for Timtamz Bounty Tracker.
//
// Program data lives in the private repository timtaamz/timtamz-bounty-data
// (data/programs.json, data/manifest.json, data/stats.json,
// data/changes.json) and is read at runtime through the GitHub Contents API
// with the GITHUB_DATA_TOKEN environment variable (fine-grained, read-only,
// contents:read on that one repository). The token is created and set by the
// site owner; it is never hard-coded and never sent to the browser.
//
// For local testing, BOUNTY_DATA_DIR may point at a folder containing the
// same JSON files. That path is only active when the variable is set.
//
// Hidden records are stripped here, before any serialization: public
// payloads only carry aggregate counts plus anonymous flag entries (status
// only, no company, no URL, no reason). Private fields (evidence quotes,
// internal notes, flag reasons, targets) are never forwarded.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {createKvClient,kvRestConfig} from './kv.js';

export const CREDIT = 'Timtamz Bounty Tracker · https://timtamz-bounty-tracker.vercel.app';
export const LICENSE_URL = null;
export const DATA_REPO = 'timtaamz/timtamz-bounty-data';

const CACHE_MS = 60 * 1000; // 1 minute: data-repo updates show promptly
let cache = null; // { at: number, payload: object }

export function slugify(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const num = (v) => {
  if (typeof v === 'string') {
    // A range, a negative value or free text is not a single published amount.
    const match = v.trim().match(/^(?:[a-z]{3,5}\s*)?[$€£¥]?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(?:[a-z]{3,5})?$/i);
    if (!match) return null;
    v = Number(match[1].replaceAll(',', ''));
  }
  return Number.isFinite(v) && v >= 0 ? v : null;
};
const dateOnly = (v) => {
  const s = str(v);
  if (!s) return null;
  const m = s.match(/^\d{4}-\d{2}-\d{2}/);
  return m && Number.isFinite(Date.parse(m[0])) && new Date(m[0]).toISOString().slice(0,10)===m[0] ? m[0] : null;
};

function titleCase(s) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function normalizeSafeHarbour(v) {
  const s = String(v || '').toLowerCase();
  if (/^full(?:[ _-]+safe[ _-]*harbou?r)?$/.test(s.trim())) return 'Full';
  if (/^partial(?:[ _-]+safe[ _-]*harbou?r)?$/.test(s.trim())) return 'Partial';
  return 'Unknown';
}

export function normalizeKyc(raw) {
  const values = [raw?.kyc, raw?.identity_verification].map((value) => {
    const s = String(value ?? '').trim().toLowerCase();
    if (/^(?:kyc[ _-]+)?(?:not[ _-]+required|no|none)$/.test(s)) return 'Not required';
    if (/^(?:kyc[ _-]+)?(?:required|yes)$/.test(s)) return 'Required';
    return 'Unknown';
  });
  const explicit = [...new Set(values.filter((value) => value !== 'Unknown'))];
  // Satu nilai eksplisit yang sudah terverifikasi di data dipakai.
  // Konflik atau dua-duanya unknown tetap Unknown, tidak pernah ditebak.
  return explicit.length === 1 ? explicit[0] : 'Unknown';
}

export function normalizeScope(raw) {
  const s = str(raw?.scope_label) || str(raw?.scope_type) || str(raw?.scope);
  if (!s) return 'Unknown';
  const low = s.toLowerCase();
  if (/^not[-_ ]defined$/.test(low)) return 'Not defined';
  if (low === 'defined') return 'Defined scope';
  if (low === 'unknown' || low === 'undefined') return 'Unknown';
  if (low.includes('web') && low.includes('api')) return 'Web & API';
  if (low === 'web' || low === 'api' || low === 'mobile') return titleCase(low);
  return s.length <= 40 ? titleCase(s) : 'Defined scope';
}

function normalizeRewards(raw) {
  const table = raw?.payout?.table ?? raw?.payout_table ?? raw?.rewards ?? raw?.reward_table;
  const tiers = [];
  if (Array.isArray(table)) {
    for (const t of table) {
      const label = str(t?.label) || str(t?.tier) || str(t?.name);
      const max = num(t?.max ?? t?.amount ?? t?.value);
      if (label && max !== null) tiers.push({ label: titleCase(label), max });
    }
  } else if (table && typeof table === 'object') {
    for (const [label, value] of Object.entries(table)) {
      const max = num(value);
      if (max !== null) tiers.push({ label: titleCase(label), max });
    }
  }
  const order = ['Critical', 'High', 'Medium', 'Low'];
  tiers.sort((a, b) => {
    const ia = order.indexOf(a.label);
    const ib = order.indexOf(b.label);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || b.max - a.max;
  });
  return tiers;
}

function normalizeContact(raw) {
  const c = str(raw?.contact) || str(raw?.report_contact) || str(raw?.email);
  if (!c) return null;
  return /^mailto:/i.test(c) ? c.slice(7).split('?')[0].trim() || null : c;
}

function isHidden(raw) {
  return (
    raw?.hidden === true ||
    String(raw?.visibility || '').toLowerCase() === 'hidden' ||
    (raw?.flag != null && String(raw.flag?.visibility || 'hidden').toLowerCase() === 'hidden')
  );
}

// Program score: published reward 40, safe harbour full 25 / partial 10,
// published contact 15, active status 10, each reward tier 2 up to 10.
// Hidden and paused programs are unranked (score null).
export function scoreProgram(p) {
  const reasons = [
    ['Published reward', p.max_reward ? 40 : 0, 40],
    ['Safe harbour', p.safe_harbour === 'Full' ? 25 : p.safe_harbour === 'Partial' ? 10 : 0, 25],
    ['Published contact', p.contact ? 15 : 0, 15],
    ['Active status', p.status === 'Active' ? 10 : 0, 10],
    ['Reward tiers', Math.min(10, p.rewards.length * 2), 10],
  ];
  const score =
    p.hidden || p.status !== 'Active' ? null : reasons.reduce((sum, r) => sum + r[1], 0);
  return { score, reasons };
}

// Normalize one raw record into the public shape. Returns null for records
// without a usable company name. The `hidden` marker is kept on the
// normalized record for server-side filtering and removed before output.
// Only explicitly public, dated records may supply eligibility or evidence.
function publicSource(raw) {
 if(typeof raw!=='string'||!/^https:\/\/[^/]/i.test(raw)||/[\s\\?#]/.test(raw))return null
 try {
   const u=new URL(raw)
   return u.protocol==='https:' && !u.username && !u.password && !u.search && !u.hash ? u.href : null
 } catch { return null }
}
function publicDetails(raw) {
 const e=raw.public_eligibility
 const url=publicSource(e?.source)
 const verified=dateOnly(e?.checked)
 const countries=arr=>Array.isArray(arr)&&arr.length>0&&arr.length<=250&&arr.every(c=>typeof c==='string'&&/^[A-Z]{2}$/.test(c))?[...new Set(arr)].sort():[]
 const allowed=countries(e?.allowed),excluded=countries(e?.excluded)
 const cleanList=(values,normalized)=>values==null||Array.isArray(values)&&(!values.length||normalized.length>0)
 const validCountries=cleanList(e?.allowed,allowed)&&cleanList(e?.excluded,excluded)&&!allowed.some(c=>excluded.includes(c))&&!(e?.worldwide===true&&(e.allowed!=null||e.excluded!=null))
 const eligibility=url&&verified&&verified===e.checked&&Date.parse(verified)<=Date.now()+7*3600000?{
   source:url,checked:verified,deposit:['Required','Not required'].includes(e.deposit)?e.deposit:'Unknown',
   allowed:validCountries?allowed:[],excluded:validCountries?excluded:[],
   worldwide:e.worldwide===true&&e.allowed==null&&e.excluded==null
 }:null
 const evidence=[],seen=new Set()
 if(Array.isArray(raw.public_payments))for(const row of raw.public_payments){
   const source=publicSource(row?.source),date=dateOnly(row?.date)
   if(!source||!date||date!==row.date||Date.parse(date)>Date.now()+7*3600000||seen.has(source)||!['publisher','recipient'].includes(row.kind))continue
   const amount=typeof row.amount==='number'&&Number.isFinite(row.amount)&&row.amount>0&&typeof row.currency==='string'&&/^[A-Z]{3}$/.test(row.currency)?row.amount:null
   seen.add(source)
   evidence.push({source,date,kind:row.kind,amount,currency:amount?row.currency:null})
 }
 return {eligibility,payment_evidence:evidence.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,20)}
}
const policyFields={
 'Scope':p=>[p.scope,p.scope_detail].filter(Boolean).join(' · '),
 'Contact':p=>p.contact,'KYC':p=>p.kyc,'Safe harbour':p=>p.safe_harbour,
 'Status':p=>p.status,'Official policy':p=>p.official_url,
 'Deposit':p=>p.eligibility?.deposit,
 'Countries':p=>{const e=p.eligibility;return e?.worldwide?'Worldwide':[
  e?.allowed?.length?'Only '+e.allowed.join(', '):'',e?.excluded?.length?'Except '+e.excluded.join(', '):''].filter(Boolean).join(' · ')},
 'Reward':p=>p.max_reward==null?'':p.currency+' '+p.max_reward,
 'Reward tiers':p=>p.rewards?.map(t=>t.label+' '+p.currency+' '+t.max).sort().join(' · ')
}
function observedPolicies(current,prior){
 const previous=new Map(prior.programs.map(p=>[p.slug,p]))
 return current.programs.map(p=>{
   const old=previous.get(p.slug)
   if(!old)return p
   const history=Array.isArray(old.policy_history)?old.policy_history.slice():[]
   if(Date.parse(current.snapshot)>Date.parse(prior.snapshot)){
    for(const [field,read] of Object.entries(policyFields)){
     const before=read(old)||'Unknown', after=read(p)||'Unknown'
     if(before!==after)history.unshift({field,before,after,at:current.snapshot})
    }
   }
   return {...p,policy_history:history.slice(0,40)}
 })
}
export function normalizeProgram(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const company = str(raw.company) || str(raw.name);
  if (!company) return null;
  const slug = slugify(raw.slug || raw.id || company);
  if (!slug) return null;
  const status = String(raw.status || 'active').toLowerCase().includes('paus')
    ? 'Paused'
    : 'Active';
  const rewards = normalizeRewards(raw);
  const maxReward =
    num(raw.payout?.max ?? raw.max_payout ?? raw.reward_max ?? raw.max_reward ?? raw.max) ??
    (rewards.length ? Math.max(...rewards.map((t) => t.max)) : null);
  let officialUrl = str(raw.official_url) || str(raw.url);
  try {
    const u=new URL(officialUrl);
    if (u.username || u.password || !/^https?:$/.test(u.protocol)) officialUrl=null;
  } catch { officialUrl=null; }
  const p = {
    slug,
    company,
    status,
    ...publicDetails(raw),
    scope: normalizeScope(raw),
    ...(typeof raw.public_scope==='string' && raw.public_scope.trim() ? {scope_detail:raw.public_scope.trim().slice(0,500)} : {}),
    safe_harbour: normalizeSafeHarbour(raw.safe_harbour ?? raw.safe_harbor),
    kyc: normalizeKyc(raw),
    max_reward: maxReward,
    currency: maxReward ? (str(raw.payout?.currency) || str(raw.currency) || 'USD').toUpperCase() : null,
    rewards,
    contact: normalizeContact(raw),
    official_url:
      officialUrl && /^https?:\/\//i.test(officialUrl) ? officialUrl : null,
    added: dateOnly(raw.added_at ?? raw.added ?? raw.first_seen_at ?? raw.first_seen),
    last_checked: dateOnly(raw.last_checked ?? raw.screened_at),
    hidden: isHidden(raw),
  };
  const { score, reasons } = scoreProgram(p);
  p.score = score===null || raw.score===null ? null : Number.isFinite(raw.score) && raw.score>=0 && raw.score<=100 ? raw.score : score;
  p.score_reasons = Array.isArray(raw.score_reasons) && raw.score_reasons.length
    ? raw.score_reasons.map(r=>Array.isArray(r)?r:[r?.label,r?.points,r?.max])
      .filter(r=>typeof r[0]==='string' && Number.isFinite(r[1]) && Number.isFinite(r[2])).map(r=>r.slice(0,3))
    : reasons;
  if (!p.score_reasons.length) p.score_reasons=reasons;
  return p;
}

function publicProgram(p) {
  const { hidden, ...rest } = p;
  return rest;
}

export function normalizeChange(raw, visibleSlugs) {
  if (!raw || typeof raw !== 'object') return null;
  const slug = slugify(raw.slug || raw.id || raw.company || '');
  // Changes for hidden (or unknown) programs never leave the server: they
  // would identify the hidden record.
  if (!slug || !visibleSlugs.has(slug)) return null;
  const typeRaw = String(raw.type || raw.kind || '').toLowerCase();
  const type = typeRaw.includes('reward')
    ? 'reward'
    : typeRaw.includes('paus')
      ? 'paused'
      : typeRaw.includes('new') || typeRaw.includes('add')
        ? 'new'
        : null;
  const date = dateOnly(raw.date ?? raw.at ?? raw.changed_at);
  if (!type || !date) return null;
  const change = { slug, company: str(raw.company), type, date };
  if (type === 'reward') {
    change.before = num(raw.before ?? raw.old ?? raw.previous);
    change.after = num(raw.after ?? raw.new ?? raw.current);
    change.currency = (str(raw.currency) || 'USD').toUpperCase();
  }
  return change;
}

// Keep only aggregate, non-identifying stats fields.
export function sanitizeStats(stats, programs, flags) {
  const counts = stats?.counts || {};
  const visible = programs;
  const computed = {
    total: visible.length + flags.total,
    active:
      visible.filter((p) => p.status === 'Active').length + flags.hidden_active,
    visible_active: visible.filter((p) => p.status === 'Active').length,
    paused:
      visible.filter((p) => p.status === 'Paused').length + flags.hidden_paused,
    hidden_flagged: flags.total,
    full_safe_harbour: visible.filter(
      (p) => p.status === 'Active' && p.safe_harbour === 'Full',
    ).length,
    with_reward_table: visible.filter((p) => p.rewards.length > 0).length,
  };
  const pick = (...values) => {
    for (const v of values) if (typeof v === 'number' && Number.isFinite(v)) return v;
    return null;
  };
  return {
    generated_at: dateOnly(stats?.generated_at) || str(stats?.generated_at),
    total: pick(counts.total, stats?.total, computed.total),
    active: pick(counts.active, stats?.active_entries, stats?.active, computed.active),
    visible_active: pick(
      counts.visible_active,
      stats?.visible_active,
      computed.visible_active,
    ),
    paused: pick(counts.paused, stats?.paused, computed.paused),
    hidden_flagged: pick(
      counts.hidden_flagged,
      stats?.hidden_flagged,
      computed.hidden_flagged,
    ),
    full_safe_harbour: pick(
      stats?.full_safe_harbour,
      stats?.safe_harbour?.full,
      computed.full_safe_harbour,
    ),
    with_reward_table: pick(
      stats?.with_reward_table,
      counts.reward_tables,
      stats?.reward_tables?.active,
      stats?.rewards?.with_table,
      computed.with_reward_table,
    ),
    average_score: pick(stats?.average_score),
  };
}

// Build the public payload from raw file contents. Pure and testable.
export function buildPayload({ programsRaw, statsRaw, manifestRaw, changesRaw, source }) {
  const list = Array.isArray(programsRaw)
    ? programsRaw
    : Array.isArray(programsRaw?.programs)
      ? programsRaw.programs
      : [];
  const normalized = list.map(normalizeProgram).filter(Boolean);
  // De-duplicate by slug, first record wins.
  const seen = new Set();
  const unique = normalized.filter((p) =>
    seen.has(p.slug) ? false : (seen.add(p.slug), true),
  );
  const visible = unique.filter((p) => !p.hidden);
  const hidden = unique.filter((p) => p.hidden);
  const flags = {
    hidden_active: hidden.filter((p) => p.status === 'Active').length,
    hidden_paused: hidden.filter((p) => p.status === 'Paused').length,
    total: hidden.length,
    // Anonymous flag entries: status only. No company, URL, slug or reason.
    anonymous: hidden.map((p) => ({ status: p.status, flagged: true })),
  };
  const visibleSlugs = new Set(visible.map((p) => p.slug));
  const companyBySlug = new Map(visible.map((p) => [p.slug, p.company]));
  const changesList = Array.isArray(changesRaw)
    ? changesRaw
    : Array.isArray(changesRaw?.changes)
      ? changesRaw.changes
      : [];
  const eventKeys = new Set();
  const changes = changesList
    .map((c) => normalizeChange(c, visibleSlugs))
    .filter(Boolean)
     .filter(c=>{
      if(c.type==='reward' && (c.before==null || c.after==null || c.before===c.after))return false;
      const key=JSON.stringify([c.slug,c.date,c.type,c.before,c.after,c.currency]);
      if(eventKeys.has(key))return false;
      eventKeys.add(key);return true;
    })
    .map((c) => ({ ...c, company: companyBySlug.get(c.slug) }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const stats = sanitizeStats(statsRaw, visible, flags);
  const snapshot =
    str(manifestRaw?.generated_at_utc) ||
    str(manifestRaw?.generated_at) ||
    stats.generated_at ||
    null;
  return {
    programs: visible.map(publicProgram),
    stats,
    changes,
    flags,
    snapshot,
    source,
    stale: false,
    fallback: false,
    credit: CREDIT,
    license: LICENSE_URL,
  };
}

export function emptyFallbackPayload(reason) {
  return {
    programs: [],
    stats: null,
    changes: [],
    flags: { hidden_active: 0, hidden_paused: 0, total: 0, anonymous: [] },
    snapshot: null,
    source: 'fallback',
    stale: true,
    fallback: true,
    fallback_reason: reason || 'data unavailable',
    credit: CREDIT,
    license: LICENSE_URL,
  };
}

async function readJsonFile(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

async function loadFromDir(dir) {
  const programsRaw = await readJsonFile(path.join(dir, 'programs.json'));
  const optional = async (name) => {
    try {
      return await readJsonFile(path.join(dir, name));
    } catch {
      return null;
    }
  };
  let programs = programsRaw;
  // Local data folders may keep paused programs in a separate file.
  const pausedRaw = await optional('paused.json');
  if (Array.isArray(pausedRaw) && Array.isArray(programsRaw)) {
    const hasPaused = programsRaw.some((p) =>
      String(p?.status || '').toLowerCase().includes('paus'),
    );
    if (!hasPaused) programs = [...programsRaw, ...pausedRaw];
  }
  return buildPayload({
    programsRaw: programs,
    statsRaw: await optional('stats.json'),
    manifestRaw: await optional('manifest.json'),
    changesRaw: (await optional('changes.json')) || [],
    source: 'local-dir',
  });
}

async function fetchGithubJson(file, token) {
  const url = `https://api.github.com/repos/${DATA_REPO}/contents/data/${file}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(4500),
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github.raw+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'timtamz-bounty-tracker',
    },
  });
  if (!res.ok) throw new Error(`GitHub ${file}: HTTP ${res.status}`);
  return res.json();
}

async function loadFromGithub(token) {
  const [programsRaw,statsRaw,manifestRaw,changesRaw]=await Promise.all(
    ['programs','stats','manifest','changes'].map(name=>fetchGithubJson(name+'.json',token))
  );
  if(!Array.isArray(changesRaw)&&!Array.isArray(changesRaw?.changes))throw Error('Incomplete history');
  return buildPayload({
    programsRaw,
    statsRaw,
    manifestRaw,
    changesRaw: changesRaw || [],
    source: 'github',
  });
}

async function loadFallbackSnapshot() {
  const candidates = [
    path.join(process.cwd(), 'public', 'data-fallback.json'),
    path.join(process.cwd(), 'data-fallback.json'),
  ];
  for (const file of candidates) {
    try {
      const snap = await readJsonFile(file);
      const payload = emptyFallbackPayload('data source unavailable');
      if (Array.isArray(snap?.programs)) payload.programs = snap.programs;
      if (snap?.stats) payload.stats = snap.stats;
      if (Array.isArray(snap?.changes)) payload.changes = snap.changes;
      return payload;
    } catch {
      // try next candidate
    }
  }
  return emptyFallbackPayload('data source unavailable');
}

// Main entry: cached public payload. Never throws; on failure it serves the
// last good payload marked stale, or the empty fallback snapshot.
export function validSnapshot(p){
  return !!p?.programs?.length && Number.isFinite(Date.parse(p.snapshot)) &&
    p.programs.every(x=>x.slug && x.company && !x.hidden && ['Active','Paused'].includes(x.status)) &&
    new Set(p.programs.map(x=>x.slug)).size===p.programs.length &&
    Array.isArray(p.changes) && p.stats?.total===p.programs.length+p.flags?.total;
}
// Preserve observed same-currency changes across snapshots. An observed date
// is the snapshot date, not a claim about when the publisher edited a policy.
export function mergeRewardHistory(current, prior) {
  if(!validSnapshot(prior)||Date.parse(prior.snapshot)>Date.parse(current.snapshot))return current;
  const bySlug=new Map(current.programs.map(p=>[p.slug,p]));
  const changes=current.changes.slice();
  const key=c=>JSON.stringify([c.slug,c.date,c.before,c.after,c.currency]);
  const seen=new Set(changes.filter(c=>c.type==='reward').map(key));
  const add=c=>{
    if(seen.has(key(c)))return;
    seen.add(key(c));changes.push(c);
  };
  for(const c of prior.changes){
    if(c.type==='reward'&&c.observed&&bySlug.has(c.slug))add({...c,company:bySlug.get(c.slug).company});
  }
  for(const old of prior.programs){
    const p=bySlug.get(old.slug);
    if(!p||!p.currency||p.currency!==old.currency||old.max_reward===p.max_reward||
      !Number.isFinite(old.max_reward)||!Number.isFinite(p.max_reward))continue;
    const date=new Date(current.snapshot).toISOString().slice(0,10);
    if(changes.some(c=>c.type==='reward'&&c.slug===p.slug&&c.currency===p.currency&&
      c.date>=prior.snapshot.slice(0,10)&&c.after===p.max_reward))continue;
    add({slug:p.slug,company:p.company,type:'reward',date,before:old.max_reward,
      after:p.max_reward,currency:p.currency,observed:true});
  }
  return {...current,programs:observedPolicies(current,prior),changes:changes.sort((a,b)=>b.date.localeCompare(a.date))};
}

export async function getData({ force = false, snapshots } = {}) {
  const now = Date.now();
  if (!force && cache && now - cache.at < CACHE_MS) return cache.payload;
  const store=snapshots??(!process.env.BOUNTY_DATA_DIR && kvRestConfig()?createKvClient():null);
  try {
    let payload;
    if (process.env.BOUNTY_DATA_DIR) {
      payload = await loadFromDir(process.env.BOUNTY_DATA_DIR);
    } else if (process.env.GITHUB_DATA_TOKEN) {
      payload = await loadFromGithub(process.env.GITHUB_DATA_TOKEN);
    } else {
      throw new Error('GITHUB_DATA_TOKEN is not set');
    }
    if(!validSnapshot(payload))throw Error('Incomplete snapshot');
    let previous=null, readFailed=false;
    if(store){
      try{previous=await store.readSnapshot()}catch{readFailed=true}
    }
    payload=mergeRewardHistory(payload,previous||cache?.payload);
    if(store && !readFailed && (!previous || previous.snapshot!==payload.snapshot))await store.saveSnapshot(payload).catch(()=>{});
    cache = { at: now, payload };
    return payload;
  } catch (err) {
    if (cache) return { ...cache.payload, stale: true };
    if(store){
      const saved=await store.readSnapshot().catch(()=>null);
      if(validSnapshot(saved)){
        const payload={...saved,stale:true,fallback:true};
        cache={at:now-CACHE_MS+60000,payload};
        return payload;
      }
    }
    const payload = await loadFallbackSnapshot();
    payload.fallback_reason = String(err?.message || err);
    return payload;
  }
}

export function _resetCacheForTests() {
  cache = null;
}
