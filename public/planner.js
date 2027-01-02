// Personal notebook extension. Program events come from the public change history.
let deskPage=0,focusDate=today(),year=Number(today().slice(0,4))
function resetPlanner(){deskPage=0;focusDate=today();year=Number(focusDate.slice(0,4))}
const planner=()=>profile.planner??={watch:[],tasks:[],alerts:true,mask:false}
const validDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
function validPlanner(p){
 const q=p.planner,known=id=>visible.some(r=>r.id===id)
 return (!p.work||Array.isArray(p.work.reports)&&p.work.reports.every(x=>x&&(!x.paidDate||validDay(x.paidDate))&&validDay(x.date)&&Number.isFinite(Number(x.amount))))&&
 (!q||Array.isArray(q.watch)&&q.watch.every(known)&&Array.isArray(q.tasks)&&q.tasks.every(t=>t&&known(t.id)&&validDay(t.date)&&typeof t.text==='string'&&typeof t.done==='boolean')&&typeof q.alerts==='boolean'&&typeof q.mask==='boolean')
}
const due=()=>user&&planner().alerts?[...planner().tasks,...automaticTasks()].filter(t=>!t.done&&t.date<=today()):[]
const deskNames=['Overview','Watchlist','Calendar','Earnings','Personal statistics','Privacy Center','Board']
const deskBtn=(i,s=deskNames[i])=>'<button data-desk="'+i+'">'+s+'</button>'
const money=n=>planner().mask?'••••':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n)
const reviewDate=r=>r.lastChecked||''
const age=r=>checkedAgeDays(reviewDate(r))??0
const freshness=r=>checkedAgeDays(reviewDate(r))===null?badge('Unknown','gray'):badge(checkedAgeLabel(reviewDate(r)),age(r)>7?'':'green')
function watchLabel(r){return user&&planner().watch.includes(r.id)?'Unwatch':'Watch changes'}
function programExtras(r){
 const host=$('inside').querySelector('.actions')
 host.insertAdjacentHTML('afterend','<div class="quick">'+btn(watchLabel(r),'watchOne')+btn('Add reminder','remindOne')+'</div><div class="fresh"><b>Data freshness</b>'+freshness(r)+'</div><details class="timeline"><summary>Reward history · Program changelog</summary>'+programHistory(r)+'</details>'+panel('Program data quality',pair('KYC',r.kyc==='Unknown'?'Unknown · Not verified':esc(r.kyc))+pair('Contact',r.contact?'Published':'Contact unavailable · Not verified')+pair('Last checked',esc((r.lastChecked||'—')+' · '+checkedAgeLabel(r.lastChecked)))+pair('Scope',esc(r.scopeDetail||r.scope))+pair('Reward',r.max?moneyFmt(r.max,r.currency):'Undisclosed · Not verified')))
 mountDetails(r)
 $('watchOne').onclick=()=>{
 const toggle=()=>{const a=planner().watch,i=a.indexOf(r.id);if(i<0)a.push(r.id);else a.splice(i,1);persist();if(dash)render()}
 if(!user){dialog.close();login(()=>{toggle();detail(r)});return}
 toggle();$('watchOne').textContent=watchLabel(r);toast('Watchlist updated')
 }
 $('remindOne').onclick=()=>{dialog.close();if(!user)login(()=>reminder(r.id));else reminder(r.id)}
}
function programHistory(r){
 const max=Math.max(r.old||0,r.max,1)
 const bar=(label,n)=>'<div class="rewardRow"><div>'+label+'</div><div class="track"><i style="width:'+100*n/max+'%"></i></div><b>'+moneyFmt(n,r.currency)+'</b></div>'
 const events=changeLog.filter(c=>c.slug===r.id)
 return '<p class="muted">Reward history · '+r.currency+'</p>'+(r.old!=null?bar('Previous',r.old):'<p>No earlier reward recorded.</p>')+(r.max?bar('Current',r.max):'<p>Undisclosed</p>')+
 (r.old!=null?pair('Change',(r.max>r.old?'+':'−')+moneyFmt(Math.abs(r.max-r.old),r.currency)):'')+
 '<div class="eventLog">'+(r.added?pair(esc(r.added),'Added'):'')+events.map(c=>pair(c.date,c.type==='reward'?esc(moneyFmt(c.before,c.currency)+' → '+moneyFmt(c.after,c.currency)):{new:'Added',paused:'Paused'}[c.type])).join('')+(reviewDate(r)?pair(esc(reviewDate(r)),'Policy reviewed'):'')+pair(sourceInfo.at?esc(String(sourceInfo.at).slice(0,10)):'',r.status)+'</div>'
}
function mountPlanner(){
 const d=$('dashboard')
 d.querySelector('.dashhead').insertAdjacentHTML('afterend','<div class="deskTabs">'+deskNames.map((s,i)=>deskBtn(i,s+(i===2&&due().length?' ('+due().length+')':''))).join('')+'</div><section id="planner"></section>')
 d.querySelectorAll('.deskTabs button')[deskPage].setAttribute('aria-pressed','true')
 d.querySelector('.summary').hidden=d.querySelector('.board').hidden=deskPage!==0
 if(!deskPage){
 const q=planner()
 $('planner').innerHTML='<div class="tiles">'+tile('Watching',q.watch.length,1)+tile('Open reminders',q.tasks.filter(x=>!x.done).length+automaticTasks().length,2)+tile('Paid total',money(sumPaid(work().reports)),3)+tile('Reports',work().reports.length,4)+'</div>'
 const updates=changeLog.filter(c=>c.type==='reward').slice(0,8)
 if(updates.length)$('planner').insertAdjacentHTML('beforeend',panel('Reward Changes',updates.map(c=>pair(esc(c.company+' · '+c.date),esc(moneyFmt(c.before,c.currency)+' → '+moneyFmt(c.after,c.currency)))).join('')))
 }else [null,watchPage,calendar,earnings,statistics,privacy,drawBoard][deskPage]()
}
function tile(label,value,i){if(i===deskPage)return '<div class="readTile"><span>'+label+'</span><b>'+value+'</b></div>';return '<button data-desk="'+i+'"><span>'+label+'</span><b>'+value+'</b></button>'}
function watchPage(){
 const w=planner().watch
 $('planner').innerHTML='<article><h3>Watchlist · '+w.length+'</h3><p class="muted">Watch a program in its details or add it here.</p><div class="quick"><select id="watchPick" aria-label="Program">'+programs(w[0])+'</select>'+btn('Watch changes','watchAdd',true)+'</div></article><div class="notecards">'+w.map(id=>{
 const r=find(id)
 return panel(companyText(r),'<div class="fresh">'+badge(r.status,'blue')+freshness(r)+'</div>'+programHistory(r)+policyRows(r)+actions('<button data-open="'+id+'">View program</button><button data-unwatch="'+id+'">Unwatch</button>'))
 }).join('')+'</div>'
 $('watchAdd').onclick=()=>{const id=$('watchPick').value;if(!w.includes(id))w.push(id);persist();watchPage()}
 document.querySelectorAll('[data-unwatch]').forEach(el=>el.onclick=()=>{w.splice(w.indexOf(el.dataset.unwatch),1);persist();watchPage()})
}
function reminder(id=selected().id,text='',idx=-1,date=today()){
 const current=planner().tasks[idx]
 show('<h2>'+(current?'Edit reminder':'Add reminder')+'</h2><form class="plannerForm" id="taskForm"><label>Program<select id="taskProgram">'+programs(current?.id||id)+'</select></label>'+input('taskDate','Due date',current?.date||date,'date')+input('taskText','Reminder',current?.text||text||'Follow-up')+'<button class="primary">Save reminder</button></form>')
 $('taskText').required=$('taskDate').required=true
 $('taskText').maxLength=240
 $('taskForm').onsubmit=e=>{
 e.preventDefault()
 if(!$('taskText').value.trim()||!validDay($('taskDate').value))return
 const task={date:$('taskDate').value,id:$('taskProgram').value,text:$('taskText').value.trim(),done:current?.done||false}
 if(current)planner().tasks[idx]=task;else planner().tasks.push(task)
 focusDate=task.date;dialog.close();store()
 }
}
function calendar(){
 const q=planner(),month=focusDate.slice(0,7),start=new Date(month+'-01T12:00:00')
 const offset=(start.getDay()+6)%7,last=new Date(start.getFullYear(),start.getMonth()+1,0).getDate()
 const events=work().reports.flatMap(r=>[{date:r.date,label:'Reported',r},...(r.outcome==='Paid'?[{date:r.paidDate||r.date,label:'Paid',r}]:[])])
 const cells=Array.from({length:last},(_,i)=>{
 const date=month+'-'+String(i+1).padStart(2,'0')
 return '<button data-day="'+date+'" aria-label="'+date+'" aria-pressed="'+(date===focusDate)+'" class="'+(date===today()?'today':'')+'">'+(i+1)+'<span>'+([...q.tasks,...automaticTasks()].some(t=>t.date===date&&!t.done)?'●':'')+(events.some(t=>t.date===date)?'◆':'')+'</span></button>'
 }).join('')
 const tasks=q.tasks.map((t,i)=>({...t,i})).concat(automaticTasks()).sort((a,b)=>a.date.localeCompare(b.date))
 const line=t=>t.auto?followLine(t):'<div class="task"><b translate="no">'+esc(t.text)+'</b><p>'+companyText(find(t.id))+' · '+t.date+' · '+(t.done?'Completed':t.date<today()?'Overdue':t.date===today()?'Today':'Upcoming')+'</p><div class="quick"><button data-done="'+t.i+'">'+(t.done?'Reopen':'Complete')+'</button><button data-edit-task="'+t.i+'">Edit</button><button data-drop="'+t.i+'">Delete</button></div></div>'
 const dayEvents=events.filter(x=>x.date===focusDate).map(x=>'<p>'+companyText(find(x.r.id))+' · '+x.label+' · <span translate="no">'+esc(x.r.title)+'</span></p>').join('')
 const dayTasks=tasks.filter(t=>t.date===focusDate).map(line).join('')
 $('planner').innerHTML='<div class="notecards">'+panel('Calendar','<div class="quick">'+btn('←','prev')+'<input type="month" aria-label="Month" id="month" value="'+month+'">'+btn('→','next')+btn('Today','today')+'</div><div class="monthGrid">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>'<b>'+x+'</b>').join('')+'<i style="display:contents">'+'</i>'+'<span></span>'.repeat(offset)+cells+'</div><p class="muted">● Reminder · ◆ Report activity</p>'+actions(btn('Add reminder','addTask',true)+jump(6,'Report tracker')))+panel(focusDate,dayEvents+dayTasks||'<p>No activity on this day.</p>')+'</div>'+panel('All reminders · '+tasks.length,'<p class="muted">Due reminders appear in the bell while this page is open. No background delivery.</p>'+ (tasks.map(line).join('')||'<p>No reminders yet.</p>'))
 function move(v){if(validDay(v)){focusDate=v;calendar()}}
 $('prev').onclick=()=>{start.setMonth(start.getMonth()-1);move(String(start.getFullYear()).padStart(4,'0')+'-'+String(start.getMonth()+1).padStart(2,'0')+'-01')}
 $('next').onclick=()=>{start.setMonth(start.getMonth()+1);move(String(start.getFullYear()).padStart(4,'0')+'-'+String(start.getMonth()+1).padStart(2,'0')+'-01')}
 $('month').onchange=e=>move(e.target.value+'-01')
 $('today').onclick=()=>move(today())
 $('addTask').onclick=()=>reminder(selected().id,'',-1,focusDate)
}
const sumPaid=reports=>reports.filter(r=>r.outcome==='Paid').reduce((s,r)=>s+Math.round(100*Number(r.amount)),0)/100
function earnings(){
 const reports=work().reports.filter(x=>x.outcome==='Paid')
 const paidOn=x=>x.paidDate||x.date
 const years=[...new Set([year,Number(today().slice(0,4)),...reports.map(x=>Number(paidOn(x).slice(0,4)))])].sort((a,b)=>b-a)
 const list=reports.filter(x=>Number(paidOn(x).slice(0,4))===year)
 const values=Array.from({length:12},(_,i)=>sumPaid(list.filter(x=>Number(paidOn(x).slice(5,7))===i+1)))
 const max=Math.max(1,...values)
 const chart=values.map((n,i)=>'<div class="rewardRow"><b>'+String(i+1).padStart(2,'0')+'</b><div class="track"><i style="width:'+100*n/max+'%"></i></div><b>'+money(n)+'</b></div>').join('')
 $('planner').innerHTML='<div class="quick"><select aria-label="Year" id="year">'+opts(years,year)+'</select>'+jump(6,'Report tracker')+'</div><div class="tiles">'+tile('Annual total',money(sumPaid(list)),3)+tile('Paid reports',list.length,3)+tile('All years',money(sumPaid(reports)),3)+'</div><div class="notecards">'+panel('Monthly payouts · USD',chart)+panel('Payment history',list.sort((a,b)=>paidOn(b).localeCompare(paidOn(a))).map(r=>pair(companyText(find(r.id))+' · '+paidOn(r),money(Number(r.amount)))).join('')||'<p>Mark a report Paid to see payouts here.</p>')+'</div>'
 $('year').onchange=e=>{year=Number(e.target.value);earnings()}
}
function statistics(){
 const a=work().reports,n=a.length,replied=a.filter(r=>r.reply!=='Awaiting reply').length
 const bars=keys=>keys.map(k=>{const size=a.filter(r=>r.reply===k||r.outcome===k).length;return '<div class="rewardRow"><span>'+k+'</span><div class="track"><i style="width:'+100*size/(n||1)+'%"></i></div><b>'+size+'</b></div>'}).join('')
 $('planner').innerHTML='<div class="tiles">'+tile('Reports',n,4)+tile('Reply rate',n?Math.round(100*replied/n)+'%':'—',4)+tile('Programs',new Set(a.map(x=>x.id)).size,4)+tile('Personal notes',Object.values(notes).filter(x=>x.note).length,4)+insightStats(a)+'</div><div class="notecards">'+panel('Reply status',bars(replies))+panel('Outcome',bars(outcomes))+'</div>'+actions(jump(6,'Report tracker'))
}
function privacy(){
 const q=planner()
 $('planner').innerHTML='<div class="notecards">'+panel('Privacy Center','<p>Your profile is stored on your Timtamz Bounty Tracker account and only opens with your sign-in. Never enter confidential data.</p><label class="pref"><input type="checkbox" id="alerts" '+(q.alerts?'checked':'')+'>Reminder badges</label><label class="pref"><input type="checkbox" id="mask" '+(q.mask?'checked':'')+'>Hide earnings on dashboard</label>')+panel('Data controls','<p>Backups contain plain text. Deleting your profile removes the copy stored on your account.</p>'+actions(btn('Export My Data','getBackup')+btn('Import backup','loadBackup')+btn('Delete profile','forget')))+'</div>'
 $('alerts').onchange=e=>{q.alerts=e.target.checked;persist();refreshHeader()}
 $('mask').onchange=e=>{q.mask=e.target.checked;persist()}
 $('getBackup').onclick=download;$('loadBackup').onclick=restore
 $('forget').onclick=async()=>{
 if(!confirm(translateUI('Delete profile')+' · '+displayName()+'?'))return
 try{await deleteProfileData()}catch{toast('Could not delete your profile data. Try again.')}
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-desk],[data-day],[data-done],[data-drop],[data-edit-task],[data-follow]')
 if(!b||!user)return
 const d=b.dataset
 if(d.desk!==undefined){if(dialog.open)dialog.close();dashboard(+d.desk);return}
 if(d.follow!==undefined){const r=work().reports[+d.follow];reminder(r.id,r.title);return}
 if(d.day){focusDate=d.day;calendar();return}
 if(d.editTask!==undefined)return reminder(undefined,'',+d.editTask)
 if(d.done!==undefined){const t=planner().tasks[+d.done];t.done=!t.done}
 if(d.drop!==undefined&&confirm(translateUI('Delete')+'?'))planner().tasks.splice(+d.drop,1)
 store()
})
setInterval(()=>{if(user&&!document.hidden)refreshHeader()},60000)
const plannerLabels=`Overview|Ringkasan
Watchlist|Pantauan
Calendar|Kalender
Earnings|Penghasilan
Personal statistics|Statistik pribadi
Privacy Center|Pusat privasi
Watching|Dipantau
Open reminders|Pengingat aktif
Reminders due|Pengingat jatuh tempo
Reports|Laporan
Watch changes|Pantau perubahan
Unwatch|Berhenti memantau
Watchlist updated|Pantauan diperbarui
Data freshness|Umur data
days at snapshot|hari saat snapshot
Reward history|Riwayat reward
Program changelog|Riwayat perubahan program
Reward history|Riwayat reward
Previous|Sebelumnya
Current|Sekarang
Change|Perubahan
No earlier reward recorded.|Belum ada reward sebelumnya.
Policy reviewed|Kebijakan ditinjau
Watch a program in its details or add it here.|Hanya perubahan contoh. Pantau program dari detailnya atau tambahkan di sini.
Edit reminder|Edit pengingat
Add reminder|Tambah pengingat
Reminder|Pengingat
Follow-up|Tindak lanjut
Due date|Tanggal pengingat
Save reminder|Simpan pengingat
Completed|Selesai
Overdue|Terlambat
Today|Hari ini
Upcoming|Mendatang
Reopen|Buka kembali
Complete|Selesaikan
Edit|Edit
Month|Bulan
Year|Tahun
Mon|Sen
Tue|Sel
Wed|Rab
Thu|Kam
Fri|Jum
Sat|Sab
Sun|Min
Report activity|Aktivitas laporan
No activity on this day.|Tidak ada aktivitas pada tanggal ini.
All reminders|Semua pengingat
Due reminders appear in the bell while this page is open. No background delivery.|Pengingat jatuh tempo muncul di lonceng selama halaman ini terbuka. Tidak ada pengiriman di latar belakang.
No reminders yet.|Belum ada pengingat.
Payment date|Tanggal pembayaran
Check payment date.|Periksa tanggal pembayaran.
Annual total|Total tahunan
Paid reports|Laporan dibayar
All years|Semua tahun
Monthly payouts|Bayaran bulanan
Payment history|Riwayat pembayaran
Mark a report Paid to see payouts here.|Tandai laporan sebagai Dibayar untuk melihat bayaran di sini.
Reply rate|Tingkat balasan
Your profile is stored on your Timtamz Bounty Tracker account and only opens with your sign-in. Never enter confidential data.|Profilmu tersimpan di akun Timtamz Bounty Tracker dan hanya terbuka dengan loginmu. Jangan masukkan data rahasia.
Reminder badges|Lencana pengingat
Hide earnings on dashboard|Sembunyikan penghasilan di dasbor
Backups contain plain text. Deleting your profile removes the copy stored on your account.|Cadangan berupa teks biasa. Menghapus profil akan menghapus salinan yang tersimpan di akunmu.
Delete profile|Hapus profil`.split('\n').map(x=>x.split('|'))
