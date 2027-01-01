'use strict'
// Timtamz Bounty Tracker — data boot.
//
// Fetches the public payload from /api/data (visible programs, aggregate
// stats, changes, anonymous flag counts), builds the notebook rows from it,
// then loads the UI scripts in order. Hidden programs are never sent by the
// server; Community Flags rows below are anonymous placeholders built from
// aggregate counts only (no company, no URL).
//
// Offline reads use the last public response only. Account documents never enter this cache.

const hubBase = location.origin
const attribution = 'Timtamz Bounty Tracker · https://timtamz-bounty-tracker.vercel.app'
const usd = n => n ? '$' + Number(n).toLocaleString('en-US') : 'Undisclosed'
const moneyFmt = (n, currency) => {
  if (!n) return 'Undisclosed'
  if (!currency || currency === 'USD') return usd(n)
  return currency + ' ' + Number(n).toLocaleString('en-US')
}

let rows = []
let catalog = []
let changeLog = []
let sourceInfo = { at: null, active: 0, paused: 0, visible: 0, hiddenActive: 0, hiddenPaused: 0, full: 0, tables: 0, total: 0 }
let dataState = { fallback: true, stale: true, snapshot: null }

const LOGOS = ['wave', 'layers', 'sun', 'bolt', 'up', 'target', 'book', 'grid']
const COLORS = ['#205ed4', '#7253c8', '#e48d14', '#157a70', '#267894', '#bd5344', '#745097', '#bc6731', '#25756c', '#5266b4']
const hashOf = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h }

function rowFromProgram(p, oldBySlug) {
  const h = hashOf(p.slug)
  const tiers = (p.rewards || []).map(t => t.label)
  return {
    id: p.slug,
    name: p.company,
    logo: LOGOS[h % LOGOS.length],
    color: COLORS[h % COLORS.length],
    safe: p.safe_harbour || 'Unknown',
    kyc: p.kyc || 'Unknown',
    max: p.max_reward ?? null,
    currency: p.currency || 'USD',
    scope: p.scope || 'Unknown',scopeDetail:p.scope_detail||'',
    added: p.added || '',
    lastChecked: p.last_checked || '',
    old: oldBySlug.get(p.slug) ?? null,
    status: p.status || 'Active',
    hidden: false,
    score: p.score ?? null,
    tiers,
    rewards: p.rewards || [],
    reasons: p.score_reasons || [],
    url: p.official_url || '',
    contact: p.contact || '',
  }
}

function anonymousFlagRows(flags) {
  const list = flags?.anonymous?.length
    ? flags.anonymous
    : [
        ...Array.from({ length: flags?.hidden_active || 0 }, () => ({ status: 'Active' })),
        ...Array.from({ length: flags?.hidden_paused || 0 }, () => ({ status: 'Paused' })),
      ]
  return list.map((f, i) => ({
    id: 'hidden-' + (i + 1),
    name: 'Hidden program',
    logo: 'flag',
    color: '#cb5444',
    safe: 'Unknown',
    kyc: 'Unknown',
    max: null,
    currency: 'USD',
    scope: 'Unknown',
    added: '',
    lastChecked: '',
    old: null,
    status: f.status || 'Active',
    hidden: true,
    score: null,
    tiers: [],
    rewards: [],
    reasons: [],
    url: '',
    contact: '',
  }))
}

function applyPayload(payload) {
  const programs = Array.isArray(payload?.programs) ? payload.programs : []
  changeLog = Array.isArray(payload?.changes) ? payload.changes : []
  const oldBySlug = new Map()
  for (const c of changeLog) {
    if (c.type === 'reward' && c.before && !oldBySlug.has(c.slug)) oldBySlug.set(c.slug, c.before)
  }
  rows = [...programs.map(p => rowFromProgram(p, oldBySlug)), ...anonymousFlagRows(payload?.flags)]
  catalog = programs.map(p => ({ ...p, url: hubBase + '/program/' + p.slug }))
  const s = payload?.stats || {}
  const visibleActive = programs.filter(p => p.status === 'Active').length
  sourceInfo = {
    at: payload?.snapshot || null,
    active: s.active ?? visibleActive + (payload?.flags?.hidden_active || 0),
    paused: s.paused ?? programs.filter(p => p.status === 'Paused').length + (payload?.flags?.hidden_paused || 0),
    visible: s.visible_active ?? visibleActive,
    hiddenActive: payload?.flags?.hidden_active ?? 0,
    hiddenPaused: payload?.flags?.hidden_paused ?? 0,
    full: s.full_safe_harbour ?? programs.filter(p => p.status === 'Active' && p.safe_harbour === 'Full').length,
    tables: s.with_reward_table ?? programs.filter(p => (p.rewards || []).length).length,
    total: s.total ?? programs.length + (payload?.flags?.total || 0),
  }
  dataState = {
    fallback: !!payload?.fallback,
    stale: !!payload?.stale,
    snapshot: payload?.snapshot || null,
  }
}

function newEnough(dateStr, days) {
  if (!dateStr) return false
  const ref = sourceInfo.at ? Date.parse(sourceInfo.at) : Date.now()
  const age = ref - Date.parse(dateStr + 'T12:00:00Z')
  return age >= -86400000 && age <= days * 86400000
}

function checkedAgeDays(dateStr, now = Date.now()) {
  const time = Date.parse((dateStr || '') + 'T12:00:00Z')
  return Number.isFinite(time) ? Math.max(0, Math.floor((now - time) / 86400000)) : null
}
function checkedAgeLabel(dateStr) {
  const age = checkedAgeDays(dateStr)
  if (age === null) return 'Unknown'
  const label = age === 0 ? 'today' : age + (age === 1 ? ' day ago' : ' days ago')
  return label + (age > 7 ? ' · Recheck due' : '')
}

function llms(lang = 'en') {
  const s = sourceInfo, id = lang === 'id'
  return ['# Timtamz Bounty Tracker', hubBase, '',
    dataState.fallback ? (id ? 'Snapshot cadangan · data langsung tidak tersedia.' : 'Fallback snapshot · live data unavailable.') : (s.at || ''),
    s.total + (id ? ' data program' : ' program records') + ' · ' + s.active + (id ? ' aktif' : ' active') + ' · ' + s.paused + (id ? ' dijeda' : ' paused'),
    catalog.length + (id ? ' program publik' : ' public programs'), '',
    ...['/api', '/api/data', '/api/program/<slug>', '/api/changes', '/api/mcp', '/changes', '/changes.xml', '/llms.txt'].map(x => hubBase + x), '',
    id ? 'Hanya direktori. Cek kebijakan resmi sebelum bertindak. Tanpa izin pengujian. KYC tidak diketahui bukan berarti bebas KYC. Cantumkan kredit.' : 'Directory only. Check official policies. No testing permission. Unknown KYC does not mean no KYC. Credit required.',
    attribution, 'https://timtamz-bounty-tracker.vercel.app/api'].join('\n')
}

const xmlEscape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
function rss(lang = 'en') {
  const labels = lang === 'id' ? { new: 'Program baru', reward: 'Perubahan reward', paused: 'Dijeda' } : { new: 'New program', reward: 'Reward changed', paused: 'Paused' }
  const built = sourceInfo.at ? new Date(sourceInfo.at) : new Date()
  return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>\n<title>Timtamz Bounty Tracker · Changes</title>\n<link>' + hubBase + '/changes</link>\n<description>' + xmlEscape(attribution) + '</description><language>' + lang + '</language>\n<lastBuildDate>' + built.toUTCString() + '</lastBuildDate>\n' + changeLog.map(e =>
    '<item><title>' + xmlEscape(labels[e.type] + ' · ' + e.company + (e.type === 'reward' ? ' · ' + moneyFmt(e.before, e.currency) + ' → ' + moneyFmt(e.after, e.currency) : '')) + '</title><link>' + hubBase + '/program/' + e.slug + '</link><guid isPermaLink="false">' + xmlEscape([e.slug,e.type,e.date,e.before,e.after,e.currency].join('-')) + '</guid><pubDate>' + new Date(e.date + 'T12:00:00Z').toUTCString() + '</pubDate></item>').join('\n') + '\n</channel></rss>'
}

function validPublic(body,data){
 return Array.isArray(data)&&data.length&&data.every(p=>!p.hidden&&p.slug&&p.company&&['Active','Paused'].includes(p.status))&&
  Number.isFinite(Date.parse(body.snapshot))&&Array.isArray(body.changes)&&body.stats?.total===data.length+body.flags?.total
}
async function bootData(){
 try{
  const res=await fetch('/api/data?format=compact',{credentials:'omit',signal:AbortSignal.timeout(17500)})
  if(!res.ok)throw Error()
  const body=await res.json()
  const data=body.data||body.programs
  if(!validPublic(body,data))throw Error()
  if(!body.fallback&&!body.stale){
   // Cache only the response of the public, compact catalog. No authenticated URLs.
   try{
    const store=await caches.open('tt-public-catalog-v1')
    await store.put('/api/data?format=compact',new Response(JSON.stringify({snapshot:body.snapshot,stats:body.stats,flags:body.flags,changes:body.changes,programs:data})))
   }catch{}
  }
  applyPayload({...body,programs:data})
  return
 }catch{
  try{
   const res=await (await caches.open('tt-public-catalog-v1')).match('/api/data?format=compact')
   const cached=await res.json()
   if(validPublic(cached,cached.programs)){applyPayload({...cached,fallback:true,stale:true});return}
  }catch{}
  applyPayload({programs:[],changes:[],fallback:true,stale:true})
 }
}

bootData().then(() => {
  for (const src of ['app.js', 'tools.js', 'planner.js', 'sync.js', 'routes.js', 'experience.js', 'reader.js', 'preferences.js']) {
    const script = document.createElement('script')
    script.src = src
    script.async = false
    document.body.appendChild(script)
  }
})
