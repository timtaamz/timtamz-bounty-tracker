import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,rm} from 'node:fs/promises'
import {getData,_resetCacheForTests} from '../lib/data.js'
import {handleRequest,_resetRateLimitForTests} from '../lib/handler.js'
import {createNativeKvClient} from '../lib/cloudflare.js'
import {createKvClient} from '../lib/kv.js'
import {createSession} from '../lib/auth.js'
import {fixture} from './fixture.mjs'
const env={TIMTAMZ_BASE_URL:'https://example.test'}
async function run(url,options={},kv){
 let body
 const headers={}
 const res={setHeader(k,v){headers[k]=v},end(v){body=v}}
 await handleRequest({url,method:'GET',headers:{host:'example.test'},...options},res,{env,kv})
 return {body,status:res.statusCode,headers}
}
test('catalog integration with synthetic source',async t=>{
 delete process.env.GITHUB_DATA_TOKEN
 const dir=process.env.BOUNTY_DATA_DIR=await fixture()
 t.after(()=>rm(dir,{force:true,recursive:true}))
 const live=await getData()
 assert.equal(live.fallback,false)
 await t.test('Rewards rise, drop, duplicate event, hidden program and metadata',async()=>{
  assert.equal(live.changes.length,2)
  for(const path of ['/changes','/changes.xml','/program/alpha']){
   const {body,status}=await run(path)
   assert.equal(status,200);assert.match(body,/4,000/);assert.match(body,/7,000/);assert.match(body,/5,100/)
   assert.doesNotMatch(body,/PRIVATE_DATA|hidden@example/)
  }
  assert.equal((await run('/changes.xml')).body.match(/<item>/g).length,2)
  for(const path of ['/api','/changes','/program/alpha']){
   const {body}=await run(path)
   for(const label of ['og:title','og:image','og:description','twitter:card','name="description"','rel="canonical"'])assert.ok(body.includes(label))
   assert.ok(body.includes('vercel.app'+path+'"'))
  }
  const sitemap=await run('/api/_sitemap.xml')
  assert.match(sitemap.body,/program\/alpha/);assert.doesNotMatch(sitemap.body,/program\/hidden/)
  for(const path of ['/program/hidden','/program/unknown','/api/program/hidden']){
   const missing=await run(path)
   assert.equal(missing.status,404);assert.equal(missing.headers['X-Robots-Tag'],'noindex')
  }
  assert.equal((await run('/api/_program?slug=alpha')).status,200)
  const home=await readFile('public/index.html','utf8')
  assert.match(home,/twitter:card/);assert.match(home,/rel="canonical"/)
 })
 await t.test('compact, legacy, USD-only and unknown',async()=>{
  const json=async path=>JSON.parse((await run(path)).body)
  const a=await json('/api/data')
  assert.deepEqual(a.data,a.programs)
  assert.equal(a.data.find(x=>x.slug==='gamma').max_reward,null)
  const b=await json('/api/data?format=compact&min_reward=5000')
  assert.equal(b.programs,undefined);assert.deepEqual(b.data.map(x=>x.slug),['alpha'])
  assert.equal((await json('/api/changes?type=reward')).data.length,2)
 })
 await t.test('MCP 60 requests per minute in one server process',async()=>{
  _resetRateLimitForTests()
  for(let i=1;i<=61;i++){
   const result=await run('/api/mcp',{method:'POST',body:{id:i,jsonrpc:'2.0',method:'tools/call',params:{name:['get_program','list_new','search_programs'][i%3],arguments:{slug:'alpha',days:7,query:'alpha'}}}})
   assert.equal(result.status,i===61?429:200)
   if(i<=60)assert.ok(JSON.parse(result.body).result)
  }
 })
 await t.test('cold process recovers public snapshot with no private evidence',async()=>{
  let value
  const snapshots={async saveSnapshot(x){value=JSON.stringify(x)},async readSnapshot(){return value?JSON.parse(value):null}}
  await getData({force:true,snapshots})
  assert.doesNotMatch(value,/PRIVATE_DATA|hidden@example|profile"/)
  _resetCacheForTests();process.env.BOUNTY_DATA_DIR=dir+'/missing'
  const copy=await getData({snapshots})
  assert.equal(copy.stale,true);assert.deepEqual(copy.programs,live.programs.map(p=>({...p,policy_history:[] })))
 })
})
test('malformed Redis response never becomes an empty profile',async()=>{
 for(const bad of [{},{result:'{'},{result:'{}'}]){
  const kv=createKvClient({env:{KV_REST_API_URL:'https://local.invalid',KV_REST_API_TOKEN:'dummy'},fetchImpl:async()=>Response.json(bad)})
  await assert.rejects(()=>kv.getProfile({provider:'google',id:'1'}))
 }
})
test('synthetic accounts, two devices, stale writes, expiry and revocation',async()=>{
 const values=new Map()
 const kv=createNativeKvClient({get:async k=>values.get(k)??null,put:async(k,v)=>values.set(k,v),delete:async k=>values.delete(k)})
 const login=async(provider,now=Date.now())=>{
  const s=await createSession({provider,id:'123'},kv,env,now)
  return {cookie:s.cookie.split(';')[0],origin:env.TIMTAMZ_BASE_URL,host:'example.test','x-timtamz-session':s.session.binding}
 }
 const a=await login('google'),b=await login('github'),a2=await login('google'),expired=await login('twitter',0)
 const profile=(headers,body)=>run('/api/profile',{headers,method:body?'PUT':'GET',body},kv)
 const update={expectedVersion:0,profile:{entries:{},history:[],favorite:null,marker:'only A'}}
 assert.equal((await profile(a,update)).status,200)
 assert.match((await profile(a2)).body,/only A/)
 assert.doesNotMatch((await profile(b)).body,/only A/)
 assert.equal((await profile({...a,cookie:b.cookie},update)).status,401)
 assert.equal((await profile(a2,update)).status,409)
 assert.equal((await profile(expired)).status,401)
 assert.equal((await run('/api/auth/sessions/revoke-all',{method:'POST',headers:a},kv)).status,200)
 assert.equal((await profile(a2)).status,401);assert.equal((await profile(b)).status,200)
 assert.equal((await run('/api/auth/logout',{method:'POST',headers:b},kv)).status,200)
 assert.equal((await profile(b)).status,401)
})

test('observed reward deltas survive refresh without disclosing removed records',async()=>{
 const {mergeRewardHistory,buildPayload}=await import('../lib/data.js')
 const snapshot=(day,max,currency='USD')=>buildPayload({programsRaw:[{slug:'demo',company:'Demo',max_reward:max,currency}],manifestRaw:{generated_at:'2027-01-0'+day+'T00:00:00Z'},changesRaw:[]})
 const start=snapshot(1,100)
 const up=mergeRewardHistory(snapshot(2,300),start)
 const down=mergeRewardHistory(snapshot(3,250),up)
 const again=mergeRewardHistory(snapshot(3,250),down)
 assert.deepEqual(again.changes.map(x=>[x.before,x.after]),[[300,250],[100,300]])
 assert.equal(mergeRewardHistory(snapshot(4,100,'GBP'),again).changes.length,2)
 const replaced=buildPayload({programsRaw:[{company:'Other',slug:'other'}],manifestRaw:{generated_at:'2027-01-05T00:00:00Z'}})
 assert.deepEqual(mergeRewardHistory(replaced,again).changes,[])
})
test('revoke all includes sessions no longer shown in device list',async()=>{
 const values=new Map()
 const store=createNativeKvClient({get:async k=>values.get(k)??null,put:async(k,v)=>values.set(k,v),delete:async k=>values.delete(k)})
 const user={provider:'github',id:'123'}
 const first=await createSession(user,store)
 await store.clearSessions(user)
 const second=await createSession(user,store)
 const {readSession,revokeAllSessions}=await import('../lib/auth.js')
 const read=x=>readSession({headers:{cookie:x.cookie.split(';')[0]}},store)
 await revokeAllSessions(await read(second),store)
 assert.equal(await read(first),null)
})
test('remove entry uses inline confirmation and cannot be resurrected by autosave',async()=>{
 const app=await readFile('public/app.js','utf8')
 assert.match(app,/button\.dataset\.armed/)
 assert.match(app,/removed=true;checkpoint\(\);trashEntry\(r\)/)
 assert.match(app,/const autosaveEntry=\(\)=>\{if\(removed\)return/)
 assert.doesNotMatch(app,/\$\('remove'\)\.onclick=\(\)=>\{if\(confirm/)
})

test('audit branding, crawler content, freshness and unknown data',async()=>{
 const {normalizeKyc}=await import('../lib/data.js')
 assert.equal(normalizeKyc({kyc:'unknown',identity_verification:'required'}),'Required')
 assert.equal(normalizeKyc({kyc:'unknown',identity_verification:'not-required'}),'Not required')
 assert.equal(normalizeKyc({kyc:'required',identity_verification:'not-required'}),'Unknown')
 assert.equal(normalizeKyc({kyc:'unknown',identity_verification:'unknown'}),'Unknown')
 const [home,legal,handler,catalog,app,planner,favicon]=await Promise.all([
  readFile('public/index.html','utf8'),readFile('lib/legal.js','utf8'),readFile('lib/handler.js','utf8'),
  readFile('public/catalog.js','utf8'),readFile('public/app.js','utf8'),readFile('public/planner.js','utf8'),
  readFile('public/favicon.svg','utf8')])
 assert.match(home,/<noscript>[\s\S]*Timtamz Bounty Tracker[\s\S]*Unknown KYC/)
 assert.match(home,/og:image" content="https:\/\/timtamz-bounty-tracker\.vercel\.app\/portrait\.svg\?v=black1"/)
 assert.match(home,/og:image:alt" content="Timtamz Bounty Tracker artwork with Tamz in a black jacket/)
 assert.match(home,/id="freshnessSummary"/)
 assert.match(catalog,/Recheck due/)
 assert.match(app,/Checked within 7 days/)
 assert.match(planner,/Unknown · Not verified/)
 assert.match(legal,/<h1>\$\{esc\(title\)\} · Timtamz Bounty Tracker<\/h1>/)
 assert.match(legal,/portrait\.svg\?v=black1/)
 assert.match(handler,/<h1>Timtamz Bounty Tracker API<\/h1>/)
 assert.match(handler,/black jacket/)
 assert.ok(Buffer.byteLength(favicon)<20000)
})
