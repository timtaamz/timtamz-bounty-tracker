'use strict'
const $=id=>document.getElementById(id)
const paths={
grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
book:'M5 3h15v18H5zM3 7h4M3 12h4M3 17h4M11 8h5M11 12h4',
box:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',down:'m6 9 6 6 6-6',
clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
chart:'M4 20V10m7 10V4m7 16v-7M2 20h20',
search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
reset:'M3 10a9 9 0 1 1 2 8M3 4v6h6',sort:'M5 3v18m-3-4 3 4 3-4M11 5h10m-10 6h7m-7 6h4',
flag:'M5 21V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0',
pause:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M10 9v6m4-6v6',
shield:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM8 11l3 3 5-5',
cash:'M2 5h20v14H2zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 12h.1M19 12h.1',
up:'M2 18l7-7 4 4 8-10m-7 0h7v7',
star:'M12 2l2.8 6.5L22 10l-5 5 1 7-6-3.5L6 22l1-7-5-5 7-1.5z',
eye:'M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
check:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 6-6',
target:'M21 11a9 9 0 1 1-8-8M17 12a5 5 0 1 1-5-5M12 12l6-6V3l3-2v3h3l-3 3h-4',
save:'M5 4q0-1 1-1h12q1 0 1 1v17l-7-5-7 5z',arrow:'M3 12h17m-6-6 6 6-6 6',right:'m9 5 7 7-7 7',
wave:'M2 15 9 4l4 7 2-3 7 11H3l3-5m3 1 4-4',
layers:'m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
bolt:'M14 2 4 14h7l-1 8 10-12h-7z'}
function icon(i,size=18,color='currentColor'){return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="'+color+'" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[i]+'"/></svg>'}
document.querySelectorAll('[data-i]').forEach(e=>e.outerHTML=icon(e.dataset.i))
const metrics=[['Active',sourceInfo.active,'check','#168366'],['Visible active',sourceInfo.visible,'eye','#2765d3'],['Paused',sourceInfo.paused,'pause','#bf7712'],['Full safe harbour',sourceInfo.full,'shield','#168366'],['Reward tables',sourceInfo.tables,'cash','#2765d3'],['Hidden active',sourceInfo.hiddenActive,'flag','#cb5444']]
$('numbers').innerHTML=metrics.map(([name,n,i,c])=>'<div class="metric"><b>'+icon(i,21,c)+n+'</b><span>'+name+'</span></div>').join('')
const stamp=$('snapshotTime')
if(sourceInfo.at){
 stamp.dateTime=new Date(sourceInfo.at).toISOString()
 stamp.textContent=new Date(sourceInfo.at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'})+' WIB'
}else stamp.textContent='No snapshot'
if($('totalRecords'))$('totalRecords').textContent=sourceInfo.total+' total records'
if($('dataStatus'))$('dataStatus').textContent=dataState.fallback?'Fallback data · live data unavailable':dataState.stale?'Stale snapshot':'Live data'
const find=id=>rows.find(r=>r.id===id)
const visible=rows.filter(r=>!r.hidden)
function refreshSummary(){
 const summary=$('freshnessSummary')
 const dated=visible.filter(r=>checkedAgeDays(r.lastChecked)!==null)
 const fresh=dated.filter(r=>checkedAgeDays(r.lastChecked)<=7).length
 const missing=visible.length-dated.length
 const id=document.documentElement.lang==='id'
 summary.setAttribute('translate','no')
 summary.replaceChildren()
 if(!visible.length)return
 const figures=[
  [id?'Diperiksa dalam 7 hari terakhir':'Checked within 7 days',fresh+' / '+visible.length],
  [id?'Lebih dari 7 hari':'Over 7 days',dated.length-fresh],
  [id?'Tanpa tanggal valid':'No valid date',missing]
 ]
 for(const [label,value] of figures){
  const box=document.createElement('span'),number=document.createElement('b')
  number.textContent=value
  box.append(number,document.createTextNode(label))
  summary.append(box)
 }
 summary.setAttribute('aria-label',id?'Riwayat pemeriksaan program publik':'Checks across public programs')
}
refreshSummary()
function toast(s){$('toast').textContent=s;clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',3500)}
const states=['Unseen','Researching','In progress','Reported','Paid','Skipped']
const providers={google:'Google',github:'GitHub',twitter:'X'}
const empty=()=>({entries:{},history:[],favorite:null})
let account=null,profileVersion=0,syncSuppressed=false,sessionBinding='',sessionExpiresAt=0,syncPaused=false,conflictServer=null
let user='',profile=empty(),notes=profile.entries,tab='All Programs',timer,dash=false
const displayName=()=>account?.name||account?.username||''
const personal=r=>notes[r.id]?.status||states[0]
const badge=(s,c)=>'<span class="tag '+c+'">'+esc(s)+'</span>'
const logo=r=>'<span class="logo" style="--tile:'+r.color+'">'+icon(r.logo,24)+'</span>'
const tabs={'All Programs':'grid','Recently Added':'clock','Reward Changes':'up','Paused':'pause','Community Flags':'flag','My Notes':'book'}
const filterOptions={'Safe harbour':['Full','Partial','Unknown'],KYC:['Not required','Required','Unknown'],Reward:['Published','Undisclosed','≥ $5,000'],Scope:[...new Set(visible.map(r=>r.scope))].sort(),Status:['Active','Paused'],Score:['90+','75+','Below 75']}
const options=a=>a.map(x=>'<option>'+esc(x)+'</option>').join('')
$('filters').innerHTML=Object.entries(filterOptions).map(([k,v])=>'<select aria-label="'+k+'"><option value="">'+k+'</option>'+options(v)+'</select>').join('')
const filters=[...$('filters').children]
$('filters').insertAdjacentHTML('afterend','<select id="currency" aria-label="Currency"><option value="">Currency</option>'+options([...new Set(visible.filter(r=>r.max!=null).map(r=>r.currency))].sort())+'</select>')
$('currency').onchange=()=>{pageLimit=8;drawList()}
const byScore=(a,b)=>(b.score??-1)-(a.score??-1)||String(b.added).localeCompare(String(a.added))
function target(list){
 const r=suggest(list)
 $('target').innerHTML='<div class="line">'+icon('target',21)+' Next Target</div>'+(r?
 '<div class="pick">'+logo(r)+'<h2>'+companyText(r)+'</h2></div><div class="policyFacts">'+badge(r.safe+' safe harbour',r.safe==='Full'?'green':'gray')+'<span>'+moneyFmt(r.max,r.currency)+'</span><span>'+r.tiers.length+' reward tiers</span><span>KYC · '+esc(r.kyc)+'</span></div><button class="grade" data-grade="'+r.id+'"><span>Program score</span><strong>'+r.score+'<small>/100</small></strong><span>Why this score? '+icon('right',14)+'</span></button><div class="actions"><button class="primary" data-open="'+r.id+'">View program '+icon('arrow')+'</button><button data-save="'+r.id+'">'+icon('save')+(notes[r.id]?.saved?'Saved':'Save')+'</button></div>':'<p>No eligible active program matches this view.</p>')
 $('target').insertAdjacentHTML('beforeend',targetReason(r,list))
}
function render(){
 accountUI()
 $('noteCount').textContent=Object.values(notes).filter(n=>n.note).length
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('current',!dash&&(b.dataset.go==='My Notes'?tab==='My Notes':tab!=='My Notes')))
 $('tabs').innerHTML=Object.entries(tabs).slice(0,5).map(([s,i])=>'<button class="'+(tab===s?'current':'')+'" data-go="'+s+'">'+icon(i)+s+'</button>').join('')
 pageLimit=8;drawList()
}
function directoryRows(){
 const [safe,kyc,reward,scope,status,score]=filters.map(x=>x.value)
 const flags=tab==='Community Flags',change=tab==='Reward Changes'
 const q=$('search').value.trim().toLowerCase()
 let list=(flags?rows.filter(r=>r.hidden):visible).filter(r=>{
 if(!flags&&!matchesCriteria(r))return false
 const currency=$('currency').value
 if(currency && r.currency!==currency || (choice==='reward'||currency)&&r.max==null)return false
 if(tab==='Recently Added'&&!newEnough(r.added,7)||change&&r.old==null||tab==='Paused'&&r.status!=='Paused'||tab==='My Notes'&&!notes[r.id]?.note||tab==='Saved Programs'&&!notes[r.id]?.saved)return false
 return (r.name+' '+r.id+' '+r.scope+' '+(r.scopeDetail||'')+' '+r.url+' '+(notes[r.id]?.note||'')).toLowerCase().includes(q)&&(!safe||safe===r.safe)&&(!kyc||kyc===r.kyc)&&(!reward||(reward==='Published'?r.max!=null:reward==='Undisclosed'?r.max==null:r.currency==='USD'&&r.max>=5000))&&(!scope||r.scope===scope)&&(!status||status===r.status)&&(!score||r.score!==null&&(score==='Below 75'?r.score<75:r.score>=parseInt(score)))
 })
 const sorts=[byScore,(a,b)=>String(b.added).localeCompare(String(a.added)),(a,b)=>(a.max==null)-(b.max==null)||a.currency.localeCompare(b.currency)||b.max-a.max,(a,b)=>a.name.localeCompare(b.name),(a,b)=>String(b.lastChecked).localeCompare(String(a.lastChecked))]
 list.sort(sorts[flags?3:$('sort').selectedIndex])
 return list
}
function drawList(){
 paintChoices()
 const list=directoryRows(),flags=tab==='Community Flags',change=tab==='Reward Changes',status=filters[4].value
 target(list);refreshCriteria(flags)
 $('sort').disabled=flags;$('currency').disabled=flags
 for(const i of [0,1,2,3,5])filters[i].disabled=flags
 filters[4].disabled=tab==='Paused'
 filters.forEach(x=>x.classList.toggle('on',!!x.value))
 $('count').textContent=(['My Notes','Saved Programs'].includes(tab)?tab+' · ':'')+list.length+' '+(list.length===1?'entry':'entries')
 $('warning').innerHTML=flags?'<div class="alert"><b>Hidden from rankings and Next Target.</b> '+sourceInfo.hiddenActive+' hidden active and '+sourceInfo.hiddenPaused+' hidden paused records. Flags are unverified community reports. Only anonymous counts are shown; names and links are withheld.</div>':tab==='Recently Added'?'Last 7 days at snapshot':change?'Changes to the maximum published reward.':''
 if(tab==='Paused'||status==='Paused')$('warning').insertAdjacentHTML('beforeend','<p>'+visible.filter(r=>r.status==='Paused').length+' visible paused · '+sourceInfo.hiddenPaused+' hidden paused</p>')
 if($('sort').selectedIndex===2)$('warning').insertAdjacentHTML('beforeend','<p>Grouped by currency, highest first within each group. No conversion.</p>')
 const heads=['Program',change?'Previous → Current':tab==='Recently Added'?'Added':'Max reward','Safe harbour','KYC','Scope','Status',flags?'Visibility':'Score','']
 $('more').innerHTML=list.length>pageLimit?'<button id="loadMore">Load more · '+(list.length-pageLimit)+'</button>':''
 if($('loadMore'))$('loadMore').onclick=()=>{pageLimit+=16;drawList()}
 $('list').innerHTML=list.length?'<table><thead><tr>'+heads.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+list.slice(0,pageLimit).map(r=>{
 const cells=['<div class="who">'+logo(r)+'<div><button data-open="'+r.id+'">'+companyText(r)+'</button>'+(notes[r.id]?'<div>'+personal(r)+'</div>':'')+'</div></div>',change?moneyFmt(r.old,r.currency)+' → '+moneyFmt(r.max,r.currency):tab==='Recently Added'?(esc(r.added)||'—'):'<b>'+moneyFmt(r.max,r.currency)+'</b>',badge(r.safe,r.safe==='Full'?'green':r.safe==='Partial'?'':'gray'),esc(r.kyc),esc(r.scope),badge(r.status,r.status==='Active'?'green':'gray'),flags?badge('Hidden','red'):r.score===null?badge('Unranked','gray'):'<button class="score" data-grade="'+r.id+'">'+r.score+'<span class="meter"><span style="display:block;height:100%;background:#3d81d9;width:'+r.score+'%"></span></span>'+icon('right',14)+'</button>',(flags?'':'<button class="icon '+(notes[r.id]?.saved?'saved':'')+'" aria-label="Save or edit '+esc(r.name)+'" data-save="'+r.id+'">'+icon('save')+'</button>')+'<button class="icon" aria-label="Open '+esc(r.name)+'" data-open="'+r.id+'">'+icon('right')+'</button>']
 return '<tr data-open="'+r.id+'">'+cells.map((v,i)=>'<td '+(i&&i<7?'data-label="'+heads[i]+'"':'')+'>'+v+'</td>').join('')+'</tr>'
 }).join('')+'</tbody></table>':'<div class="empty">'+(tab==='My Notes'&&!Object.values(notes).filter(n=>n.note).length?'Save a program to start your notebook.':'No matches. Try clearing the filters.')+' <button data-go="All Programs">All programs</button></div>'
}
function go(to){
 clearCriteria()
 navigate(tabPaths[to]||'/');$('currency').value=''
 leavePage();choice=''
 clearTimeout(searchJob)
 if(['My Notes','Saved Programs'].includes(to)&&!user){tool=0;dash=false;tab='All Programs';render();return login()}
 tool=0
 dash=false
 
 tab=to
 filters.forEach(x=>x.selectedIndex=0)
 if(to==='Paused')filters[4].value='Paused'
 $('search').value=''
 $('sort').selectedIndex=to==='Recently Added'?1:to==='Community Flags'?3:0
 render()
 motion($('list'),'appear');$('directory').scrollIntoView({block:'start'})
}
const dialog=$('modal')
function show(html){if(!dialog.open)focusOrigin=document.activeElement;dialog.className="";$('inside').innerHTML=html;dialog.setAttribute('aria-label',$('inside').querySelector('h2').textContent);dialog.showModal();dialog.scrollTop=0}
let focusOrigin
dialog.addEventListener('close',()=>{if(!dialog.open&&focusOrigin?.isConnected)focusOrigin.focus({preventScroll:true})})
const pair=(k,v)=>'<div class="pair"><span>'+k+'</span><b>'+v+'</b></div>'
function detail(r){
 const head='<div class="pick">'+logo(r)+'<h2>'+companyText(r)+'</h2></div>'
 if(r.hidden){show(head+'<div class="alert">Hidden · '+r.status+' · Community flag</div><p>Unverified community report. Excluded from rankings and Next Target. Program name, links and contact details are withheld.</p>');return}
 const url=r.url
 show(head+badge(r.status,'blue')+'<p>Check the official program policy before acting. Listing grants no testing permission.</p>'+
 '<div class="actions"><button class="primary" data-tool="1" data-program="'+r.id+'">Check contact</button><button data-tool="7" data-program="'+r.id+'">Build report</button></div>'+(url?pair('Official program URL','<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+literal(url)+'</a>'):'')+pair('Report contact',literal(r.contact)||'Contact not verified')+
 pair('Scope',esc(r.scopeDetail||r.scope))+pair('Safe harbour',esc(r.safe))+pair('KYC',esc(r.kyc)+(r.kyc==='Unknown'?' · Not verified; unknown does not mean no KYC':''))+pair('Added',esc(r.added)||'—')+pair('Last checked',(esc(r.lastChecked)||'—')+' · '+checkedAgeLabel(r.lastChecked))+

 '<h3>Reward table · '+r.currency+'</h3>'+(r.rewards.length?'<table><thead><tr><th>Tier</th><th>Up to</th></tr></thead><tbody>'+r.rewards.map(t=>'<tr><td>'+esc(t.label)+'</td><td>'+moneyFmt(t.max,r.currency)+'</td></tr>').join('')+'</tbody></table>':'Undisclosed')+(r.old!=null?pair('Previous maximum',moneyFmt(r.old,r.currency)):'')+
 (r.score===null?'<p>Unranked</p>':'<button class="explain" data-grade="'+r.id+'">Program score · '+r.score+'/100 · Why this score?</button>')+
 (!user?'<button class="primary" id="unlock">Sign in to add notes</button>':'<h3>My notebook</h3><label class="bookmark"><input type="checkbox" id="saved"> Saved program</label><label>Personal status <select id="state">'+options(states)+'</select></label><textarea id="note" aria-label="Personal notes" maxlength="10000" rows="4" placeholder="Write a private note…"></textarea><div class="actions"><button class="primary" id="commit">Save entry</button>'+(notes[r.id]?'<button id="remove">Remove entry</button>':'')+'</div>'))
 remember(r);programExtras(r)
 $('inside').querySelector('.actions').insertAdjacentHTML('afterbegin',pageLink('/program/'+r.id,'Program page'))
 if(!user){$('unlock').onclick=()=>{dialog.close();login(()=>detail(r))};return}
 $('saved').checked=!!notes[r.id]?.saved
 $('state').value=personal(r)
 $('note').value=notes[r.id]?.note||''
 let removed=false
 const autosaveEntry=()=>{if(removed)return;entryChange(r);update(r,$('state').value,$('note').value,$('saved').checked,true)}
 $('note').oninput=autosaveEntry
 $('state').onchange=$('saved').onchange=autosaveEntry
 $('note').insertAdjacentHTML('afterend','<small id="entrySync">Autosave on</small>')
 $('commit').onclick=()=>{if(!removed)update(r,$('state').value,$('note').value,$('saved').checked);dialog.close()}
 if($('remove'))$('remove').onclick=()=>{
  const button=$('remove')
  if(!button.dataset.armed){button.dataset.armed='1';button.textContent='Confirm remove';$('entrySync').textContent='Clear this entry? Status history will remain.';return}
  removed=true;checkpoint();trashEntry(r)
  $('note').value='';$('saved').checked=false;$('state').value=states[0];dirtyNote=false
  update(r,states[0],'',false);dialog.close();toast('Entry removed')
 }
}
$('close').onclick=()=>{if(!leaving)dialog.close()}
document.addEventListener('click',e=>{
 const g=e.target.closest('[data-grade]')
 if(g)return explain(find(g.dataset.grade))
 const el=e.target.closest('[data-go],[data-save],[data-open]')
 if(!el)return
 const {go:to,save,open}=el.dataset
 if(to)return go(to)
 if(open&&find(open))return detail(find(open))
 const toggle=()=>{checkpoint();update(find(save),personal(find(save)),notes[save]?.note||'',!notes[save]?.saved)}
 if(!user)return login()
 toggle()
})
$('search').oninput=()=>{clearTimeout(searchJob);searchJob=setTimeout(()=>{pageLimit=8;drawList()},130)}
$('reset').onclick=()=>go('All Programs')
;[...filters,$('sort')].forEach(x=>x.onchange=()=>{pageLimit=8;drawList()})
// Real OAuth accounts: the session cookie is HttpOnly and the profile
// document syncs to the account via /api/profile (KV). Nothing personal
// is kept in localStorage, so switching accounts cannot leak the
// previous account's notebook into the next one.

const dateText=v=>new Date(v).toLocaleString(prefs().lang==='id'?'id-ID':'en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
function validateProfile(p){
 const ok=id=>visible.some(r=>r.id===id)
 const f=p?.favorite
 return p&&validExtensions(p)&&validExperience(p)&&validPlanner(p)&&validPrefs(p)&&(!p.work||validWork(p.work))&&p.entries&&typeof p.entries==='object'&&!Array.isArray(p.entries)&&
 Object.entries(p.entries).every(([id,n])=>ok(id)&&n&&states.includes(n.status)&&typeof n.saved==='boolean'&&typeof n.note==='string'&&n.note.length<=10000&&Number.isFinite(n.updated))&&
 Array.isArray(p.history)&&p.history.every(h=>h&&ok(h.id)&&states.includes(h.from)&&states.includes(h.to)&&Number.isFinite(h.at))&&
 (f===null||f&&Array.isArray(f.filters)&&(!f.tab||Object.hasOwn(tabs,f.tab)||f.tab==='Saved Programs')&&(!f.search||typeof f.search==='string')&&(!f.currency||typeof f.currency==='string')&&(!f.choice||['reward','new','full','paused'].includes(f.choice))&&f.filters.length===6&&f.filters.every((v,i)=>typeof v==='string'&&(i===3||[...filters[i].options].some(o=>o.value===v)))&&[...$('sort').options].some(o=>o.value===f.sort))
}
function clearLocalAccountState(){
 try{for(const k of Object.keys(localStorage))if(k.startsWith('timtamz.notebook.')&&k!=='timtamz.notebook.guest.ui')localStorage.removeItem(k)}catch{}
 try{sessionStorage.removeItem('tt-notebook-session')}catch{}
}
function activate(nextAccount,serverProfile,version){
 syncSuppressed=true
 resetExperience()
 resetPlanner();resetFiles()
 const previous={...prefs()}
 clearLocalAccountState()
 account=nextAccount||null
 if(!account){sessionBinding='';sessionExpiresAt=0;syncPaused=false;conflictServer=null}
 user=account?account.provider+':'+account.id:''
 profile=empty()
 profileVersion=Number.isInteger(version)?version:0
 if(account&&serverProfile&&validateProfile(serverProfile))profile=serverProfile
 if(!user)loadGuestView()
 if(user&&!profile.prefs)profile.prefs=previous
 notes=profile.entries
 syncSuppressed=false
 syncState(user?'Synced':'Notebook')
}
function putProfile(doc,expectedVersion){
 const body=JSON.stringify({expectedVersion,profile:doc})
 return request('/api/profile',{method:'PUT',headers:{'Content-Type':'application/json','X-Timtamz-Session':sessionBinding},body,keepalive:new Blob([body]).size<60000})
}
async function deleteProfileData(){
 if(!await drain())return recover()
 const res=await fetch('/api/profile',{method:'DELETE',headers:{'Content-Type':'application/json','X-Timtamz-Session':sessionBinding},body:JSON.stringify({expectedVersion:profileVersion})})
 if(!res.ok)throw Error()
 profileVersion=(await res.json()).version
 syncSuppressed=true;resetExperience();syncSuppressed=false
 profile=empty();notes=profile.entries;resetFiles()
 clearLocalAccountState();render();toast('Your profile data was deleted.')
}
function store(){
 if(!user)return
 persist();render()
}
function update(r,status,note,saved,quiet=false){
 if(!user||r.hidden)return
 const from=personal(r),now=Date.now()
 if(from!==status)profile.history.unshift({id:r.id,from,to:status,at:now})
 if(!saved&&!note&&status===states[0])delete notes[r.id]
 else notes[r.id]={status,note,saved,updated:notes[r.id]?.note===note?notes[r.id].updated:now}
 if(quiet){queueWrite();return}
 store()
}
const avatar=()=>account?.avatar&&account.avatar.startsWith('https://')?'<img class="avatar" src="'+escapeText(account.avatar).replaceAll('"','&quot;')+'" alt="">':'<span class="avatar '+escapeText(account?.provider||'')+'">'+escapeText((displayName()[0]||'?').toUpperCase())+'</span>'
function login(){
 if(blocked)return loadError()
 const legalLang=typeof prefs==='function'?prefs().lang:'en'
 show('<div class="signin"><div class="line">'+icon('book')+' Timtamz Bounty Tracker</div><h2>Sign in</h2><p>Public profile only. We only read your public profile (name & avatar). No email, no posting, nothing else.</p><p class="legalLinks">Keep your saved programs, notes and progress together, synced to your account. <a href="/privacy?lang='+legalLang+'">Privacy Policy</a> · <a href="/terms?lang='+legalLang+'">Terms of Service</a></p><button class="provider" id="google"><img width="22" height="22" src="assets/google.svg" alt=""><span>Continue with Google</span></button><button class="provider" id="github"><img width="22" height="22" src="assets/github.svg" alt=""><span>Continue with GitHub</span></button><button class="provider" id="twitter"><img width="22" height="22" src="assets/x.svg" alt=""><span>Continue with X</span></button><button id="guest">Continue as guest</button></div>')
 dialog.className='login'
 $('guest').onclick=()=>{
  dialog.close()
  if(location.pathname.startsWith('/account')||location.pathname.startsWith('/dashboard')||
    ['/workspace/notes','/workspace/saved'].includes(location.pathname)||[3,6,7].includes(tool))go('All Programs')
 }
 for(const id in providers){
  $(id).hidden=!!loginProviders&&!loginProviders.includes(id)
  $(id).onclick=()=>{rememberRoute();location.href='/auth/'+id}
 }
 if(loginProviders?.length===0)$('guest').before(Object.assign(document.createElement('p'),{textContent:'Sign-in is unavailable on this server.'}))
}
function dashboard(page=0,stay=false){
 if(!stay)navigate(deskPaths[page]);if(!user)return login()
 leavePage()
 motion($("dashboard"),"appear")
 deskPage=page
 tool=0;dash=true;render();window.scrollTo(0,0)
}
function drawDashboard(){
 const saved=visible.filter(r=>notes[r.id]?.saved)
 const recent=visible.filter(r=>notes[r.id]?.note).sort((a,b)=>notes[b.id].updated-notes[a.id].updated)
 const next=suggest(directoryRows())
 const item=(r,text,raw=false)=>'<button data-open="'+r.id+'" class="entry">'+logo(r)+'<span><b>'+companyText(r)+'</b><small '+(raw?'translate="no"':'')+'>'+escapeText(text)+'</small></span>'+icon('right')+'</button>'
 const events=profile.history.filter(h=>find(h.id)).map(h=>item(find(h.id),h.from+' → '+h.to+' · '+dateText(h.at))).join('')
 $('dashboard').innerHTML='<div class="dashhead"><div><p class="line" translate="no">'+escapeText(displayName())+'</p><h1>My Dashboard</h1></div><button data-go="All Programs">Back to tracker '+icon('arrow')+'</button></div>'+
 '<article class="summary">'+states.map(s=>'<div><strong>'+visible.filter(r=>personal(r)===s).length+'</strong>'+s+'</div>').join('')+'</article>'+
 '<div class="board"><article class="target"><h3>My next target</h3><p>Uses current directory filters. Saved programs come first.</p>'+(next?item(next,personal(next)+' · '+next.score+'/100 · '+(notes[next.id]?.saved?'Saved':'Suggested')):'All caught up.')+'</article>'+
 '<article><h3>Favorite view</h3>'+(profile.favorite?'<p>'+[profile.favorite.tab,...profile.favorite.filters,profile.favorite.currency,...Object.values(profile.favorite.criteria||{}),profile.favorite.sort].filter(Boolean).map(escapeText).join(' · ')+(profile.favorite.search?' · '+literal(profile.favorite.search):'')+'</p><button id="applyDash">Apply to tracker</button>':'Choose filters in the tracker and select Save favorite.')+'</article>'+
 '<article><h3>Saved programs · '+saved.length+'</h3>'+(saved.map(r=>item(r,personal(r))).join('')||'Use the bookmark to save a program.')+'</article>'+
 '<article><h3>Latest notes</h3>'+(recent.slice(0,5).map(r=>item(r,notes[r.id].note,true)).join('')||'Open a program to write your first note.')+'</article>'+
 '<article><h3>Status history</h3>'+(events||'Your status changes will appear here.')+'</article>'+
 '<article><h3>Data controls</h3><p>Your data syncs to your Timtamz Bounty Tracker account. JSON backups are unencrypted.</p><div class="actions"><button id="download">Export My Data</button><button id="restore">Import backup</button><button id="erase">Delete My Data</button></div></article></div>'
 $('dashboard').querySelector('.board').insertAdjacentHTML('beforeend',workSummary())
 mountPlanner()
 if($('applyDash'))$('applyDash').onclick=apply
 $('download').onclick=download
 $('restore').onclick=restore
 $('erase').onclick=async()=>{
 if(!confirm('Permanently delete your profile data from your account?'))return
 try{await deleteProfileData()}catch{toast('Could not delete your profile data. Try again.')}
 }
}
function download(){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify({version:3,account:displayName(),owner:account?{provider:account.provider,id:account.id}:null,provider:account?.provider,profile,server:conflictServer},null,2)],{type:'application/json'}))
 a.download='Timtamz-'+(account?.username||'profile').replace(/[^a-z0-9_-]/gi,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function restore(){
 if(pending()||expired||syncPaused)return recover()
 show('<h2>Import backup</h2><p>Choose a version 3 backup from this account. This replaces the current profile.</p><label class="filePicker"><span>Choose file</span><input type="file" id="file" accept=".json"></label><p id="error" role="alert"></p>')
 $('file').onchange=async e=>{
 try{
 const file=e.target.files[0]
 if(!file||file.size>12000000)throw Error()
 const data=JSON.parse(await file.text())
 if(!dialog.open||!e.target.isConnected||data.version!==3||pending()||expired||syncPaused||
    new Blob([JSON.stringify(data.profile)]).size>524288||!validateProfile(data.profile)||
    !account||data.owner?.provider!==account.provider||String(data.owner?.id)!==String(account.id))throw Error()
 if(confirm('Replace all entries, preferences and history with the backup'+(data.account?' from '+data.account:'')+'?')){
 resetExperience();resetPlanner();profile=data.profile;notes=profile.entries;dialog.close();store();if(tool)openTool(tool);else if(dash)dashboard(deskPage)
 }
 }catch{if(e.target.isConnected&&$('error'))$('error').textContent='Invalid file. No data changed.'}
 }
}
function apply(){loadView(profile.favorite)}
function loadView(f){
 go(f.tab||'All Programs')
 if(f.choice)preset(f.choice)
 setCriteria(f.criteria)
 $('search').value=f.search||''
 $('currency').value=f.currency||''
 filters.forEach((x,i)=>x.value=f.filters[i])
 $('sort').value=f.sort
 if(f.currency&&$('currency').value!==f.currency||f.filters.some((v,i)=>filters[i].value!==v))toast('Some saved filters are no longer available.')
 render()
}
function accountUI(){
 paintDock()
 refreshHeader()
 syncTabs()
 $('account').innerHTML=user?avatar()+'<b translate="no">'+escapeText(displayName())+'</b>'+icon('down'):'Sign in '+icon('arrow',16)
 $('account').className=user?'logged':'paper'
 $('account').setAttribute('aria-label',user?'Account menu for '+displayName():'Sign in')
 $('public').hidden=dash||!!tool||!!activePage
 $('dashboard').hidden=!dash
 $('dashboard').innerHTML=''
 if(dash){drawDashboard();arrange()}
 $('favorites').innerHTML=tab==='Community Flags'?'':'<button id="favorite">'+icon('star',15)+' Save favorite</button>'+(user&&profile.favorite?'<button id="apply">Load favorite</button>':'')
 if($('favorite'))$('favorite').onclick=()=>{
 const save=()=>{profile.favorite=currentView();store()}
 if(user)save();else login(save)
 }
 if(user&&tab!=='Community Flags'){
 $('favorites').insertAdjacentHTML('beforeend',btn('Saved views','viewsBtn'))
 $('viewsBtn').onclick=manageViews
 }
 if($('apply'))$('apply').onclick=apply
}
$('account').onclick=()=>{
 if(blocked)return loadError()
 if(!user)return login()
 const items=[['clock','Sync & Recovery Center',openRecovery],['grid','My Dashboard',dashboard],['save','Saved Programs',()=>go('Saved Programs')],['book','My Notes',()=>go('My Notes')],['box','Export My Data',download],['arrow','Sign Out',signOut]]
 items.push(['eye','Watchlist',()=>dashboard(1)],['clock','Calendar',()=>dashboard(2)],['cash','Earnings',()=>dashboard(3)],['shield','Privacy Center',()=>dashboard(5)],['reset','Sign out all devices',revokeAllDevices])
 show('<div class="pick">'+avatar()+'<h2 translate="no">'+escapeText(displayName())+'</h2></div><p>Timtamz Bounty Tracker · '+(providers[account.provider]||'Account')+'</p>'+items.map(([i,label],n)=>'<button id="menu'+n+'">'+icon(i)+label+'</button>').join(''))
 dialog.className='menu'
 items.forEach((item,i)=>$('menu'+i).onclick=()=>{dialog.close();item[2]()})
}
dialog.addEventListener('click',e=>{if(!leaving&&e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}})

function explain(r){
 if(!r||r.score===null)return toast('No ranked programs available.')
 const peers=visible.filter(x=>x.score!==null&&x.id!==r.id).sort(byScore)
 show('<div class="line">'+icon('chart')+' Program score</div><h2 class="gradeTitle">'+companyText(r)+'</h2><p>Points reflect published program information. A high score does not guarantee safety, permission or payment.</p><label class="compare">Compare with<select id="peer"><option value="">No comparison</option>'+peers.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join('')+'</select></label><div id="breakdown"></div><p class="fine">Full safe harbour earns 25 points, partial earns 10. Each published reward tier adds 2 points, up to 10. KYC and payout size do not affect the score.</p><button class="primary" id="backProgram">View program</button>')
 const draw=()=>{
 const other=find($('peer').value)
 const cols=other?[r,other]:[r]
 const head=cols.map(x=>'<th>'+companyText(x)+'</th>').join('')
 const parts=[...new Set(cols.flatMap(x=>x.reasons.map(row=>row[0])))]
 const body=parts.map(name=>'<tr><td>'+esc(name)+'</td>'+cols.map(x=>{
  const row=x.reasons.find(part=>part[0]===name)
  return row?'<td><b>'+esc(row[1])+'</b> / '+esc(row[2])+'</td>':'<td>—</td>'
 }).join('')+'</tr>').join('')
 const totals=cols.map(x=>'<td>'+x.score+' / 100</td>').join('')
 const facts=[['Max reward',x=>moneyFmt(x.max,x.currency)],['Scope',x=>x.scope],['KYC',x=>x.kyc],['Last checked',x=>x.lastChecked||'—']]
 $('breakdown').innerHTML='<table><thead><tr><th>Component</th>'+head+'</tr></thead><tbody>'+body+'<tr class="totals"><td>Total</td>'+totals+'</tr>'+facts.map(([k,f])=>'<tr><td>'+k+'</td>'+cols.map(x=>'<td>'+esc(f(x))+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
 }
 $('peer').onchange=draw
 $('backProgram').onclick=()=>detail(r)
 draw()
}
