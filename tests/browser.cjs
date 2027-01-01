const {chromium}=require('playwright'), assert=require('node:assert/strict'),{spawn}=require('node:child_process')
;(async()=>{
 const dir=await (await import('./fixture.mjs')).fixture()
 const server=spawn(process.execPath,['scripts/dev-server.mjs'],{env:{PATH:process.env.PATH,BOUNTY_DATA_DIR:dir,PORT:'4239'}})
 let b
 try{
 await new Promise((ok,no)=>{server.stdout.once('data',ok);server.once('exit',()=>no(Error('server failed')))})
 b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']})
 const p=await b.newPage({reducedMotion:'reduce',baseURL:'http://127.0.0.1:4239',viewport:{width:1366,height:900},permissions:['clipboard-read','clipboard-write']})
 p.setDefaultTimeout(7000)
 const errors=[]
 p.on('pageerror',e=>{errors.push(e);console.log(e.message,e.stack?.slice(0,190))})
 const go=async path=>{await p.goto(path);await p.waitForSelector('#groups button');await p.waitForFunction(()=>document.body.dataset.ready==='true'||document.querySelector('#retryRead'))}
 const click=s=>p.locator(s).first().click(),txt=s=>p.locator(s).first().innerText(),fill=(s,v)=>p.locator(s).fill(v)
 const wait=async s=>p.locator(s).first().waitFor({state:'visible'})
 const ok=s=>console.log('PASS',s)
 await go('/')
 await click('[data-choice=reward]');await wait('#currency')
 await p.selectOption('#currency','EUR');assert.match(await txt('#list'),/beta/i)
 await p.selectOption('#currency','');await p.locator('#filters select').nth(2).selectOption({index:3})
 assert.match(await txt('#list'),/alpha/i);assert.doesNotMatch(await txt('#list'),/beta/i)
 await click('[data-choice=paused]');await fill('#search','test');await click('#reset')
 assert.equal(new URL(p.url()).hash,'');assert.equal(await p.inputValue('#search'),'');assert.equal(await p.locator('#sort').evaluate(x=>x.selectedIndex),0)
 assert.match(await txt('#count'),/4 entries/);ok('currency and reset')
 await go('/workspace/contact');await wait('#email');
 for(const [v,expect] of [['wrong','Invalid format'],['a@outsider.example','Different host'],['','Contact unavailable']]){
 await fill('#email',v);assert.ok((await txt('#checks')).includes(expect))}
 for(const [v,label] of [['beta','Official reporting form'],['gamma','Security policy page']]){
 await p.selectOption('#program',v);assert.ok((await txt('#checks')).includes(label))}
 ok('contact')
 await go('/workspace/lookup');await fill('#term','alpha');assert.match(await txt('#results'),/Public policy section A/)
 await go('/workspace/policy');await wait('#policy')
 await go('/workspace/toolbox');await fill('#scratch',' a \n a ');await click('#trimLines');await click('#dedup');assert.equal(await p.inputValue('#scratch'),'a')
 await fill('#scratch','{"foo":1}');await click('#json');assert.match(await p.inputValue('#scratch'),/\n/)
 await fill('#dateA','2026-12-30');await fill('#dateB','2027-01-01');assert.match(await txt('#days'),/2 days/);await fill('#fee','10');assert.match(await txt('#net'),/90.00/)
 await p.goBack();await wait('#policy');ok('lookup policy toolbox Back')
 await go('/');await click('#language');await p.getByText('Indonesia',{exact:true}).click();await click('#theme')
 await p.reload();await wait('#list table');assert.equal(await p.getAttribute('html','lang'),'id');assert.match(await txt('body'),/Scope ditentukan/);assert.doesNotMatch(await txt('body'),/Bounty Pelacak|Defined scope/);assert.ok(await p.locator('html.dark').count())

 await click('#language');await p.getByText('English',{exact:true}).click();await click('#theme')
 await click('[data-open=alpha] button');await wait('#modal');assert.match(await txt('#modal'),/1 day at snapshot/);await p.keyboard.press('Escape')
 ok('language theme modal')
 for(const path of ['/#/api','/#/api/mcp']){
 await go(path);await wait('#query');await fill('#query','alpha')
 const method=path.endsWith('mcp')?'POST':'GET'
 const response=p.waitForResponse(r=>r.request().method()===method&&r.url().includes(method==='POST'?'/api/mcp':'query=alpha'))
 await click('#requestForm button');assert.equal((await response).status(),200)
 await p.waitForFunction(()=>document.querySelector('#http').textContent.includes('200'))
 assert.match(await txt('#result'),/alpha/);await click('#copyJson');assert.match(await p.evaluate(()=>navigator.clipboard.readText()),/alpha/)
 }
 ok('HTTP API MCP clipboard')
 let doc=null,version=0,fail=0,readFail=false,events=[],delay=0
 await p.route('**/api/auth/**',r=>{
 const u=new URL(r.request().url()).pathname
 if(r.request().method()==='POST')events.push(u)
 return r.fulfill({json:u.endsWith('/me')?{user:{provider:'github',id:'123',name:'Test'},binding:'fake',expiresAt:Date.now()+3600000}:u.endsWith('/sessions')?{sessions:[{current:true,device:'Test Browser',expiresAt:Date.now()+10000}]}:{ok:true}})
 })
 await p.route('**/api/profile',async r=>{
 if(r.request().method()==='GET')return r.fulfill({status:readFail?503:200,json:{profile:doc,version}})
 const x=r.request().postDataJSON()
 events.push('begin')
 if(delay)await new Promise(done=>setTimeout(done,delay))
 if(fail||x.expectedVersion!==version)return r.fulfill({status:fail||409,json:{profile:doc,version}})
 doc=x.profile;version++;events.push('saved')
 return r.fulfill({json:{version,updatedAt:Date.now()}})
 })
 const saved=()=>p.waitForFunction(()=>document.querySelector('#syncLabel')?.textContent==='Saved')
 await go('/reports/builder');await wait('#field0');await fill('#field0','Synthetic draft');await fill('#field1','Body');await saved()
 await p.reload();await wait('#field0');assert.equal(await p.inputValue('#field0'),'Synthetic draft')
 const download=p.waitForEvent('download');await click('#md');assert.match((await download).suggestedFilename(),/\.md$/)
 await click('#forward');await wait('#markdown');assert.match(await p.inputValue('#markdown'),/Synthetic draft/);await click('#copyRich')
 await p.waitForFunction(()=>document.querySelector('#copyStatus').textContent.includes('copied'))
 assert.ok(await p.evaluate(async()=> (await navigator.clipboard.read())[0].types.includes('text/html')))
 await saved();await click('#surface [data-tool="6"]');await wait('#reportTitle')
 await fill('#reportTitle','Synthetic report');await p.selectOption('#outcome','Paid');await fill('#amount','125')
 await click('#reportForm button:not([type=button])');await saved();assert.equal(doc.work.reports[0].timeline[0].amount,'125')
 ok('draft refresh export Gmail HTML report tracker payment')
 await go('/dashboard');await wait('#planner');assert.match(await txt('#planner'),/7,000/);await click('#bell');assert.match(await txt('#inside'),/7,000/);await click('#close')
 await go('/account/recovery');await wait('#deviceList');await p.getByText(/Test Browser/).waitFor();await click('#close')
 ok('dashboard notifications devices')
 await go('/reports/builder');await wait('#field0');delay=600
 await fill('#field0','slow');await p.waitForFunction(()=>document.querySelector('#syncLabel').textContent.includes('Saving'))
 await fill('#field0','last edit');await p.evaluate(()=>signOut());await p.waitForURL('http://127.0.0.1:4239/')
 assert.equal(doc.work.byId.alpha.fields[0],'last edit');assert.deepEqual(events.slice(-3),['begin','saved','/api/auth/logout'])
 ok('logout waits for in-flight + queued edits')
 delay=0
 for(const status of [409,503,401]){
 await go('/reports/builder');await wait('#field0');fail=status
 await fill('#field0','unsaved '+status);await p.evaluate(()=>signOut(true));await wait('#forceOut')
 assert.equal(events.at(-1),'begin');assert.ok(await p.isVisible('#syncExport'))
 const rescue=p.waitForEvent('download');await click('#syncExport')
 assert.equal(JSON.parse(await require('node:fs/promises').readFile(await (await rescue).path(),'utf8')).profile.work.byId.alpha.fields[0],'unsaved '+status)
 p.once('dialog',d=>d.accept());await click('#forceOut');await p.waitForURL('http://127.0.0.1:4239/')
 assert.equal(events.at(-1),'/api/auth/sessions/revoke-all')
 }
 ok('409 503 401 export and forced revoke-all')
 readFail=true;const before=events.length;await go('/');await wait('#retryRead');assert.equal(events.length,before);ok('load fail closed')
 readFail=false;fail=0
 await go('/');await wait('#account.logged');await click('[data-open=alpha] button');await wait('#note')
 await fill('#note','private fixture');await p.selectOption('#state','Researching');await click('#saved');await click('#commit');await saved()
 await go('/workspace/notes');await wait('#list [data-open=alpha]');assert.equal(doc.entries.alpha.note,'private fixture')
 await go('/dashboard/watchlist');await wait('#watchAdd');await p.selectOption('#watchPick','alpha');await click('#watchAdd');await saved();assert.ok(doc.planner.watch.includes('alpha'))
 await go('/dashboard/calendar');await wait('#addTask');await click('#addTask');await fill('#taskText','Synthetic follow-up');await click('#taskForm button');await saved();assert.equal(doc.planner.tasks[0].text,'Synthetic follow-up')
 await go('/account/recovery');await wait('#syncExport');const file=p.waitForEvent('download');await click('#syncExport')
 const backup=await (await file).path();await click('#syncRestore')
 p.once('dialog',d=>d.accept());await p.setInputFiles('#file',backup);await p.locator('#modal').waitFor({state:'hidden'});await saved()
 ok('notes watchlist reminder same-owner restore')
 await go('/reports/builder');await wait('#field0')
 fail=503;await fill('#field0','retry fixture');await p.evaluate(()=>signOut());await wait('#forceOut')
 fail=0;await click('#syncRetry');await p.waitForURL('http://127.0.0.1:4239/')
 assert.equal(doc.work.byId.alpha.fields[0],'retry fixture');ok('retry after failed save')
 await go('/reports/builder');await wait('#field0')
 await p.evaluate(()=>rememberRoute());await go('/?auth=ok');await wait('#field0');assert.equal(new URL(p.url()).pathname,'/reports/builder')
 ok('return path after synthetic callback')
 await p.route('**/api/data?format=compact',r=>r.fulfill({status:503,json:{error:'unavailable'}}))
 await go('/');await wait('#retryData');assert.match(await txt('#dataStatus'),/Cached data/)
 await p.unroute('**/api/data?format=compact')
 ok('cached public fallback')
 await go('/');await wait('#account.logged')
 await p.evaluate(()=>{prefs().lang='id';savePrefs()});await p.waitForFunction(()=>!pending())
 for(const path of ['/workspace/contact','/workspace/policy','/workspace/lookup','/reports/builder','/reports/markdown','/reports/tracker','/dashboard','/dashboard/calendar','/account/privacy','/workspace/toolbox']){
  await go(path);await wait('#account.logged')
  assert.equal(await p.getAttribute('html','lang'),'id')
  const view=await txt('body')
  assert.doesNotMatch(view,/Bounty Pelacak|Defined scope|Use fictional details|Offline ready|Email checker/)
  if(process.env.REVIEW)console.log('VIEW',path,view.split('Data langsung').pop().slice(0,1300))
 }
 await p.goto('/program/alpha');assert.equal(await p.getAttribute('html','lang'),'id');await click('#language')
 assert.equal(await p.getAttribute('html','lang'),'en');ok('ID tool pages and standalone EN')
 for(const width of [320,390,768,1280]){
 await p.setViewportSize({width,height:840})
 for(const path of ['/','/workspace/contact','/reports/builder','/dashboard/calendar','/account/privacy']){
 await go(path);await p.waitForFunction(()=>document.querySelector('#account.logged'))
 const over=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 if(over>1) console.log('OVER',width,path,over)
 assert.ok(over<=1)
 }
 }
 ok('mobile widths')
 assert.deepEqual(errors,[])
 }finally{await b?.close();server.kill();await require('node:fs/promises').rm(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
