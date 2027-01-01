// UI state is local to the selected simulated identity.
let pageLimit=8,searchJob,writeJob,entrySession='',dirtyNote=false,undoStack=[],redoStack=[],saveLabel='Local only'
const viewDefault=()=>({compact:false,reduce:false,order:[0,1,2,3,4,5,6],hidden:[]})
const extras=()=>profile.ui??={view:viewDefault(),recent:[],forms:{},bin:[],last:null}
const ensureKey=r=>r.uid??=crypto.randomUUID()
const views=['My next target','Favorite view','Saved programs','Latest notes','Status history','Data controls','Report workspace']
function validExperience(p){
 const x=p.ui
 if(x===undefined)return true
 const id=k=>visible.some(r=>r.id===k)
 const str=v=>typeof v==='string'
 const validEntry=v=>v&&states.includes(v.status)&&typeof v.saved==='boolean'&&str(v.note)&&Number.isFinite(v.updated)
 const report=v=>v&&id(v.id)&&str(v.title)&&str(v.memo)&&str(v.date)&&str(v.amount)&&outcomes.includes(v.outcome)&&replies.includes(v.reply)&&(!v.uid||str(v.uid))
 return !!(x&&x.view&&Array.isArray(x.view.order)&&x.view.order.length===7&&new Set(x.view.order).size===7&&x.view.order.every(n=>Number.isInteger(n)&&n>=0&&n<7)&&Array.isArray(x.view.hidden)&&x.view.hidden.every(n=>x.view.order.includes(n))&&Array.isArray(x.recent)&&x.recent.every(id)&&x.forms&&typeof x.forms==='object'&&!Array.isArray(x.forms)&&Object.values(x.forms).every(report)&&Array.isArray(x.bin)&&x.bin.every(t=>t&&Number.isFinite(t.time)&&(t.kind==='note'?id(t.data?.id)&&validEntry(t.data.entry):t.kind==='report'&&report(t.data)&&validDay(t.data.date)&&(!t.data.paidDate||validDay(t.data.paidDate))))&&(!x.last||id(x.last.id)&&[0,3,6,7].includes(x.last.n)))
}
function syncState(s){
 saveLabel=s
 for(const id of ['syncLabel','draftHint','entrySync','autosave'])if($(id))$(id).textContent=s
}
function queueWrite(){
 if(!user)return
 clearTimeout(writeJob);syncState('Saving…')
 writeJob=setTimeout(flush,320)
}
function flush(){if(writeJob&&user){clearTimeout(writeJob);writeJob=null;persist()}}
function resetExperience(){
 $("conflictBar")?.remove()
 flush();undoStack=[];redoStack=[];entrySession='';dirtyNote=false;saveLabel='Local only';clearTimeout(searchJob)
}
window.addEventListener('pagehide',flush)
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else{refreshHeader();paintDock()}})
function remember(r){
 if(!user)return
 const x=extras()
 x.recent=[r.id,...x.recent.filter(id=>id!==r.id)].slice(0,8)
 queueWrite()
}
function lastWork(n,uid='',id=work().selected){
 if(user)extras().last={n,id,uid}
}
function resumeWork(){
 const l=extras().last
 if(!l)return recent()
 if(!l.n)return detail(find(l.id))
 openTool(l.n,l.id)
 if(l.n===6&&l.uid){const i=work().reports.findIndex(x=>x.uid===l.uid);if(i>=0)tracker(i)}
}
function recent(){
 show('<h2>Recently viewed</h2>'+(extras().recent.filter(id=>find(id)).map(id=>'<button class="entry" data-open="'+id+'">'+logo(find(id))+find(id).name+'</button>').join('')||'<p>Open a program to start.</p>'))
}
function snapshot(){
 return structuredClone({entries:notes,history:profile.history,reports:work().reports,bin:extras().bin,forms:extras().forms,last:extras().last,notices:profile.notices})
}
function checkpoint(){
 if(!user)return
 undoStack.push(snapshot());if(undoStack.length>20)undoStack.shift()
 redoStack=[]
}
function entryChange(r){
 if(entrySession!==r.id){checkpoint();entrySession=r.id}
 lastWork(0,'',r.id);dirtyNote=true
}
dialog.addEventListener('close',()=>{
 entrySession=''
 if(dirtyNote){dirtyNote=false;flush();render()}
})
function undo(redo=false){
 const from=redo?redoStack:undoStack,to=redo?undoStack:redoStack
 if(!from.length)return toast('Nothing to change')
 to.push(snapshot())
 const s=from.pop()
 profile.entries=notes=s.entries;profile.history=s.history;work().reports=s.reports;profile.notices=s.notices
 Object.assign(extras(),{bin:s.bin,forms:s.forms,last:s.last})
 store();if(tool===6)tracker();toast(redo?'Redone':'Undone')
}
function bin(kind,data){extras().bin.unshift({kind,data:structuredClone(data),time:Date.now()});extras().bin.length=Math.min(30,extras().bin.length)}
function trashEntry(r){if(notes[r.id])bin('note',{id:r.id,entry:notes[r.id]})}
function trash(){
 const items=extras().bin
 show('<h2>Trash</h2><p>Last 30 deleted notes and reports</p>'+items.map(({kind,data,time},i)=>'<div class="task"><b>'+find(data.id).name+' · '+(kind==='note'?'Personal notes':'Report')+'</b><p translate="no">'+esc((kind==='note'?data.entry.note:data.title).slice(0,90))+'</p><small>'+dateText(time)+'</small><div class="quick">'+btn('Restore','back'+i)+btn('Delete permanently','purge'+i)+'</div></div>').join('')+(items.length?'':'<p>Trash is empty.</p>'))
 items.forEach(({kind,data},i)=>{
 $('back'+i).onclick=()=>{
 if(kind==='note'&&notes[data.id]&&!confirm(translateUI('Replace current entry?')))return
 checkpoint()
 if(kind==='note')notes[data.id]=data.entry
 else work().reports.unshift(data)
 items.splice(i,1);store();if(tool===6)tracker();trash()
 }
 $('purge'+i).onclick=()=>{if(confirm(translateUI('Delete permanently')+'?')){undoStack=[];redoStack=[];items.splice(i,1);store();trash()}}
 })
}
function arrange(){
 if(deskPage)return
 const board=$('dashboard').querySelector('.board')
 const {order,hidden}=extras().view
 Array.from(board.children).forEach((el,i)=>{el.style.order=order.indexOf(i);el.hidden=hidden.includes(i)})
 $('dashboard').querySelector('.deskTabs').insertAdjacentHTML('afterend','<div class="quick">'+btn('Customize','configure')+btn('Recently viewed','recents')+btn('Trash','trashBtn')+(extras().last?btn('Continue working','resume',true):'')+'</div>')
 $('configure').onclick=customize;$('recents').onclick=recent;$('trashBtn').onclick=trash
 if($('resume'))$('resume').onclick=resumeWork
}
function customize(){
 const v=extras().view
 show('<h2>Customize dashboard</h2><p>Choose and reorder widgets.</p>'+v.order.map((i,j)=>'<div class="widget"><label><input type="checkbox" id="widget'+i+'" '+(v.hidden.includes(i)?'':'checked')+'>'+views[i]+'</label><button aria-label="Move up" id="up'+j+'" '+(!j?'disabled':'')+'>↑</button><button aria-label="Move down" id="down'+j+'" '+(j===6?'disabled':'')+'>↓</button></div>').join('')+actions(btn('Reset layout','resetGrid')+btn('Done','doneGrid',true)))
 const paint=()=>{persist();render();customize()}
 v.order.forEach((i,j)=>{
 $('widget'+i).onchange=e=>{v.hidden=e.target.checked?v.hidden.filter(k=>k!==i):[...v.hidden,i];persist();render()}
 for(const [name,n] of [['up',-1],['down',1]])$(name+j).onclick=()=>{v.order.splice(j,1);v.order.splice(j+n,0,i);paint()}
 })
 $('resetGrid').onclick=()=>{v.order=viewDefault().order;v.hidden=[];paint()}
 $('doneGrid').onclick=()=>dialog.close()
}
const categories=['Programs','Workspace','Reports','Dashboard','Account']
const privateAction=fn=>()=>user?fn():login(fn)
const runTool=i=>()=>openTool(i)
const groups=[
 [['All Programs',runTool(0)],['Watchlist',privateAction(()=>dashboard(1))],['Compare programs',()=>explain(visible[0])],['Reward Changes',()=>go('Reward Changes')],['Recently Added',()=>go('Recently Added')],['Community Flags',()=>go('Community Flags')]],
 [['My Notes',()=>go('My Notes')],...[1,2,4,5].map(i=>[toolNames[i],runTool(i)]),['Recently viewed',privateAction(recent)]],
 [7,3,6].map(i=>[toolNames[i],runTool(i)]),
 deskNames.slice(0,5).map((name,i)=>[name,privateAction(()=>dashboard(i))]),
 [['My Dashboard',privateAction(()=>dashboard())],['Privacy Center',privateAction(()=>dashboard(5))],['Export My Data',privateAction(download)],['Trash',privateAction(trash)],['Settings',settings],['Quick tour',tour],['Sign in',()=>$('account').click()]]
]
function quickList(){
 return [['Continue working',privateAction(resumeWork)],['New note',privateAction(()=>{detail(selected());$('note').focus()})],['Add reminder',privateAction(()=>reminder())],['Report builder',runTool(7)],['Report tracker',runTool(6)],['Undo',privateAction(()=>undo())],['Redo',privateAction(()=>undo(true))],['Trash',privateAction(trash)]]
}
function launch(fn){if(dialog.open)dialog.close();fn()}
function choices(title,list){
 show('<h2>'+title+'</h2><div class="choices">'+list.map(([name],i)=>'<button id="action'+i+'">'+name+icon('right')+'</button>').join('')+'</div>')
 list.forEach(([,fn],i)=>$('action'+i).onclick=()=>launch(fn))
 dialog.className='menu chooser'
}
function palette(){
 const list=[...groups.flat(),...quickList(),...visible.map(r=>[r.name,()=>detail(r)])]
 show('<h2>Command palette</h2><input id="command" placeholder="Find tools or programs…" autocomplete="off"><div class="choices" id="matches"></div><p>Ctrl + K · ↑ ↓ · Enter · Esc</p>')
 let found=[],idx=0
 function filter(){
 const q=$('command').value.toLowerCase().trim()
 found=list.filter(([k])=>(k+' '+translateUI(k)).toLowerCase().includes(q))
 idx=0
 $('matches').innerHTML=found.map(([name],i)=>'<button data-index="'+i+'">'+name+icon('right')+'</button>').join('')||'<p>No matches. Try clearing the filters.</p>'
 Array.from($('matches').querySelectorAll('button')).forEach((b,i)=>b.onclick=()=>launch(found[i][1]))
 highlight()
 }
 function highlight(){Array.from($('matches').children).forEach((el,i)=>el.classList.toggle('chosen',i===idx));$('matches').children[idx]?.scrollIntoView({block:'nearest'})}
 $('command').oninput=filter
 $('command').onkeydown=e=>{
 if(!found.length)return
 if(e.key==='Enter')launch(found[idx][1])
 if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();idx=(idx+(e.key==='ArrowUp'?-1:1)+found.length)%found.length;highlight()}
 }
 filter();$('command').focus()
}
function settings(){
 const v=extras().view
 show('<h2>Settings</h2><p>'+ (user?users[user]:'Guest')+' · Local simulation</p>'+[['compact','Compact mode'],['reduce','Reduce motion']].map(([k,s])=>'<label class="pref"><input type="checkbox" id="'+k+'" '+(v[k]?'checked':'')+'>'+s+'</label>').join('')+pair('Ctrl / ⌘ + K','Command palette')+pair('/','Search programs')+pair('Alt + N','Quick actions')+pair('Ctrl + Z / Y','Undo / Redo')+actions(btn('Quick tour','tourBtn')+btn('Done','settingsDone',true)))
 for(const k of ['compact','reduce'])$(k).onchange=e=>{v[k]=e.target.checked;paintDock();if(user)persist();else try{localStorage.setItem('tt.guest.view',JSON.stringify(v))}catch{}}
 $('settingsDone').onclick=()=>dialog.close();$('tourBtn').onclick=tour
}
function tour(i=0){
 const steps=[['Programs','Open a program to compare policies or save a note.'],['Workspace','Use the command palette to jump between tools.'],['Reports','Write a draft, format it, then log a submitted report. Nothing is sent.'],['Dashboard','Sign in to track reminders and payments. Your progress saves only on this device for now.']]
 show('<div class="line">Timtamz · '+(i+1)+' / 4</div><h2>'+steps[i][0]+'</h2><p>'+steps[i][1]+'</p>'+actions(btn('Close','skipTour')+btn(i===3?'Done':'Next','advance',true)))
 $('skipTour').onclick=()=>dialog.close()
 $('advance').onclick=()=>i<3?tour(i+1):dialog.close()
}
function paintDock(){
 const v=extras().view
 const was=document.body.classList.contains('reduced')
 document.body.classList.toggle('compact',!!v.compact)
 document.body.classList.toggle('reduced',!!v.reduce)
 if(was!==!!v.reduce)character()
 const i=dash?3:[3,6,7].includes(tool)?2:tool||tab==='My Notes'?1:0
 $('groups').style.setProperty('--position',i)
 Array.from($('groups').children).forEach((el,j)=>el.setAttribute('aria-pressed',i===j))
 $('vbar').innerHTML='<span class="sync"><i></i><span id="syncLabel">'+(user?saveLabel:'Notebook')+'</span></span>'+(user&&extras().last?btn('Continue working','continueBtn'):'')+btn('Quick tour','guide')+'<span class="network">'+(navigator.onLine?'Offline ready':'Offline')+'</span>'
 if($('continueBtn'))$('continueBtn').onclick=resumeWork
 $('guide').onclick=()=>tour()
}
function motion(el,style){
 if(!el||document.body.classList.contains('reduced'))return
 el.classList.remove(style);requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.add(style)))
}
function loadGuestView(){
 try{const v=JSON.parse(localStorage.getItem('tt.guest.view'));if(v){extras().view.compact=!!v.compact;extras().view.reduce=!!v.reduce}}catch{}
}
function startV2(){
 if(!user)loadGuestView()
 $('groups').innerHTML=categories.map((s,i)=>'<button>'+icon(['grid','box','book','chart','save'][i],17)+s+'</button>').join('')
 Array.from($('groups').children).forEach((el,i)=>el.onclick=()=>choices(categories[i],groups[i].map(([n,f])=>[n==='Sign in'&&user?users[user]:n,f])))
 $('commands').innerHTML=icon('search')+'<kbd>Ctrl K</kbd>'
 $('prefsBtn').innerHTML=icon('layers')
 $('commands').onclick=palette;$('quickAdd').onclick=()=>choices('Quick actions',quickList());$('prefsBtn').onclick=settings
 paintDock()
 for(const evt of ['online','offline'])window.addEventListener(evt,paintDock)
 document.addEventListener('keydown',e=>{
 if(dialog.open)return
 if(e.target.closest('input,textarea,select,[contenteditable]')&&!((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'))return
 const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey
 if(ctrl&&k==='k'){e.preventDefault();palette()}
 else if(e.altKey&&k==='n'){e.preventDefault();$('quickAdd').click()}
 else if(user&&ctrl&&['z','y'].includes(k)){e.preventDefault();undo(k==='y'||e.shiftKey)}
 else if(k==='/'){e.preventDefault();go('All Programs');$('search').focus()}
 })
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!extras().view.reduce){
 const begin=performance.now()
 const nums=Array.from(document.querySelectorAll('.metric b')).map(b=>[b.lastChild,Number(b.lastChild.textContent)])
 function step(t){const p=Math.min(1,(t-begin)/430);for(const [el,n] of nums)el.textContent=Math.round(n*(1-(1-p)**3));if(p<1)requestAnimationFrame(step)}
 requestAnimationFrame(step)
 }
}
const labelsV2=`Dashboard|Dasbor
Discard draft|Buang draf
Another tab changed this profile. Export your edits before reloading.|Tab lain mengubah profil ini. Ekspor perubahan sebelum memuat ulang.
Reload|Muat ulang
Conflict|Konflik
Workspace|Ruang kerja
Account|Akun
Settings|Pengaturan
Search commands|Cari perintah
Command palette|Palet perintah
Find tools or programs…|Cari alat atau program…
Quick actions|Aksi cepat
New note|Catatan baru
Continue working|Lanjutkan pekerjaan
Recently viewed|Terakhir dilihat
Open a program to start.|Buka program untuk memulai.
Quick tour|Panduan singkat
Offline ready|Siap offline
Offline|Luring
Local only|Hanya lokal
Session only|Hanya sesi ini
Saving…|Menyimpan…
Draft restored|Draf dipulihkan
Autosave on|Simpan otomatis aktif
Compare programs|Bandingkan program
Undo|Urungkan
Redo|Ulangi
Undone|Diurungkan
Redone|Diulangi
Nothing to change|Tidak ada perubahan
Trash|Sampah
Trash is empty.|Sampah kosong.
Last 30 deleted notes and reports|30 catatan dan laporan terakhir yang dihapus
Restore|Pulihkan
Delete permanently|Hapus permanen
Replace current entry?|Ganti entri saat ini?
Customize|Sesuaikan
Customize dashboard|Sesuaikan dasbor
Choose and reorder widgets.|Pilih dan urutkan widget.
Reset layout|Atur ulang tata letak
Move up|Geser ke atas
Move down|Geser ke bawah
Compact mode|Mode ringkas
Reduce motion|Kurangi gerakan
Done|Selesai
Next|Berikutnya
Load more|Muat lagi
Open a program to compare policies or save a note.|Buka program untuk membandingkan kebijakan atau menyimpan catatan.
Use the command palette to jump between tools.|Gunakan palet perintah untuk berpindah alat.
Write a draft, format it, then log a submitted report. Nothing is sent.|Tulis draf, atur format, lalu catat laporan terkirim. Tidak ada yang terkirim.
Sign in to track reminders and payments. Your progress saves only on this device for now.|Masuk untuk memantau pengingat dan bayaran. Progresmu tersimpan di perangkat ini saja untuk saat ini.`.split('\n').map(x=>x.split('|'))
addEventListener('scroll',()=>$('dock').classList.toggle('stuck',scrollY>110),{passive:true})
document.fonts.ready.then(()=>document.body.classList.remove('loading'))
setTimeout(()=>document.body.classList.remove('loading'),1400)
let baseline=null,conflicted=false
function conflict(){
 conflicted=true;syncState('Conflict')
 if($('conflictBar'))return
 const message=document.createElement('div')
 message.id='conflictBar';message.className='alert'
 message.innerHTML='Another tab changed this profile. Export your edits before reloading.'+actions(btn('Export My Data','rescue')+btn('Reload','refreshProfile'))
 $('dock').after(message)
 $('rescue').onclick=download
 $('refreshProfile').onclick=()=>location.reload()
 toast('Another tab changed this profile. Export your edits before reloading.')
}
function writeLocal(){
 if(!user)return false
 if(conflicted||localStorage.getItem(storageKey())!==baseline){conflict();return false}
 const data=JSON.stringify(profile)
 if(data!==baseline)localStorage.setItem(storageKey(),data)
 baseline=data
 syncState('Saved locally')
 return true
}
function reconcile(){
 if(!user||conflicted)return
 try{
 const raw=localStorage.getItem(storageKey())
 if(raw===baseline)return
 if(writeJob||dialog.open||document.activeElement?.matches('textarea,input,select'))return conflict()
 if(!raw){delete memory[user];activate('');go('All Programs');return}
 const next=JSON.parse(raw)
 if(!validateProfile(next))return conflict()
 baseline=raw;profile=memory[user]=next;notes=profile.entries
 undoStack=[];redoStack=[]
 if(tool)openTool(tool);else render()
 syncState('Saved locally')
 }catch{syncState('Session only')}
}
addEventListener('storage',e=>{if(user&&e.key===storageKey())reconcile()})
addEventListener('focus',reconcile)
setInterval(()=>{if(user&&!document.hidden)reconcile()},30000)
const portrait=document.querySelector('.doodle img')
const sprite=portrait.src
let drawn=''
async function character(){
 const still=document.body.classList.contains('reduced')||matchMedia('(prefers-reduced-motion: reduce)').matches
 if(!drawn){
 try{
 const src=sprite.startsWith('data:')?atob(sprite.split(',')[1]):await (await fetch(sprite)).text()
 drawn=src.replace(/<animateTransform[^>]*\/>/g,'')
 }catch{return}
 }
 const blink='<g opacity="0"><animate attributeName="opacity" dur="5.3s" values="0;0;1;1;0;0" keyTimes="0;0.66;0.671;0.685;0.695;1" repeatCount="indefinite"/><g transform="rotate(-21 1377 265)"><ellipse cx="1377" cy="265" rx="12" ry="13" fill="#ebc9b5"/><path d="M1368 265q9 6 18 0" stroke="#292323" stroke-width="4" fill="none"/></g><g transform="rotate(-21 1448 238)"><ellipse cx="1448" cy="238" rx="12" ry="13" fill="#efd3c0"/><path d="M1439 238q9 6 18 0" stroke="#292323" stroke-width="4" fill="none"/></g></g>'
 const svg=still?drawn:drawn.replace('</svg>',blink+'</svg>')
 portrait.src='data:image/svg+xml;base64,'+btoa(svg)
}
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',character)
