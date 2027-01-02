// Workspace. Program data comes from /api/data; drafts and reports sync to the signed-in account. No emails or reports are sent.
const toolNames=['Programs','Contact Checker','Lookup','Markdown to Gmail','Policy Search','Toolbox','Report tracker','Report builder']
let tool=0
const esc=v=>escapeText(String(v??'')).replaceAll('"','&quot;').replaceAll("'","&#39;")
const sections=['Title','Summary','Affected component','Steps to reproduce','Expected behavior','Observed behavior','Impact','Suggested fix','Additional notes']
const replies=['Awaiting reply','Acknowledged','Needs information','Resolved','Closed']
const outcomes=['Pending','Accepted','Duplicate','Informative','Declined','Paid']
const initialWork=()=>({selected:visible[0]?.id||'',byId:{},queries:[],reports:[],scratch:''})
const work=()=>profile.work??=initialWork()
const selected=()=>find(work().selected)||{id:'',name:'No program loaded',scope:'Unknown',safe:'Unknown',status:'—',contact:'',url:'',max:0,currency:'USD',tiers:[],rewards:[],score:null,added:'',lastChecked:''}
const draft=()=>work().byId[work().selected]??={fields:[],mail:'',contact:find(work().selected)?.contact||''}
const policyFields=['Any policy','Full safe harbour','Published rewards' ]
function validWork(w){
 const known=id=>!id||visible.some(r=>r.id===id)
 const str=x=>typeof x==='string'
 return known(w.selected)&&str(w.scratch)&&w.byId&&Object.entries(w.byId).every(([id,d])=>known(id)&&d&&Array.isArray(d.fields)&&d.fields.length<=9&&d.fields.every(v=>v===null||str(v))&&str(d.mail)&&str(d.contact))&&
 Array.isArray(w.queries)&&w.queries.every(q=>q&&str(q.term)&&policyFields.includes(q.policy))&&
 Array.isArray(w.reports)&&w.reports.every(r=>r&&known(r.id)&&str(r.title)&&str(r.date)&&/^\d{4}-\d\d-\d\d$/.test(r.date)&&replies.includes(r.reply)&&outcomes.includes(r.outcome)&&str(r.amount)&&(!r.amount||Number(r.amount)>=0)&&str(r.memo))
}
const marks=['grid','mail','search','send','globe','box','chart','book']
paths.mail='M2 5h20v14H2zM2 6l10 8L22 6'
paths.send='M22 2 2 9l9 4 4 9zM11 13 22 2'
$('switcher').onclick=()=>{
 const on=$('toolsNav').classList.toggle('expanded')
 $('switcher').setAttribute('aria-expanded',on)
}
function syncTabs(){
 $('toolsNav').classList.remove('expanded')
 $('switcher').setAttribute('aria-expanded','false')
 $('switcher').innerHTML=icon(marks[tool])+(dash?'My Dashboard':toolNames[tool])+'<span>Tools</span>'+icon('down')

 $('toolsNav').innerHTML=toolNames.map((n,i)=>'<button data-tool="'+i+'" aria-pressed="'+(!dash&&tool===i)+'">'+icon(marks[i],16)+n+'</button>').join('')
 $('workspace').hidden=!tool
 if(!tool)$('workspace').replaceChildren()
}
const btn=(label,id,primary=false)=>'<button type="button" id="'+id+'" class="'+(primary?'primary':'')+'">'+label+'</button>'
const jump=(n,label,id='',blue=false)=>'<button class="'+(blue?'primary':'')+'" data-tool="'+n+'" data-program="'+id+'">'+label+'</button>'
const opts=(a,v)=>a.map(x=>'<option '+(x===v?'selected':'')+'>'+esc(x)+'</option>').join('')
const programs=id=>visible.map(r=>'<option value="'+r.id+'" '+(r.id===id?'selected':'')+'>'+r.name+(r.status==='Paused'?' · paused':'')+'</option>').join('')
const input=(id,label,v='',type='text')=>'<label>'+label+'<input id="'+id+'" type="'+type+'" value="'+esc(v)+'"></label>'
const area=(id,label,v='',n=5)=>'<label>'+label+'<textarea id="'+id+'" rows="'+n+'">'+esc(v)+'</textarea></label>'
const panel=(title,body)=>'<article><h3>'+title+'</h3>'+body+'</article>'
const actions=s=>'<div class="actions">'+s+'</div>'
const two=(a,b)=>'<div class="columns">'+a+b+'</div>'
function workSummary(){
 const w=work()
 const drafts=visible.filter(r=>w.byId[r.id]?.fields.some(Boolean)||w.byId[r.id]?.mail)
 return panel('Report workspace',pair('Logged reports',w.reports.length)+pair('Policy favorites',w.queries.length)+actions(jump(6,'Report tracker')+jump(7,'Report builder'))+'<h3>Drafts by program</h3>'+(drafts.map(r=>actions((w.byId[r.id].fields.some(Boolean)?jump(7,r.name+' · Report',r.id):'')+(w.byId[r.id].mail?jump(3,r.name+' · Email',r.id):''))).join('')||'No drafts yet.'))
}
function openTool(n,id){
 if(n===0)return go('All Programs')
 navigate(toolsPaths[n])
 leavePage()
 motion($('workspace'),'appear')
 if(dialog.open)dialog.close()
 dash=false;tool=n
 if(id&&visible.some(r=>r.id===id)){work().selected=id;persist()}
 render()
 window.scrollTo(0,0)
 if(!n)return
 const help=['','Check the listed contact, then save the review or start a report.','Find a program and open its details or contact.','Review the draft and copy it into Gmail. Only log a report after sending it yourself.','Filter the snapshot and save a reusable search.','Clean text or check dates and fees. Only the scratchpad is stored.','Log a report you already submitted. Paid entries appear in Earnings.','Choose the program, write the report, then export Markdown or format it for Gmail.']
 const personalOnly=[3,6,7].includes(n)
 const picker=[1,3,6,7].includes(n)
 $('workspace').innerHTML='<div class="dashhead"><div><div class="line">Notebook / 0'+(n+1)+' · Workspace</div><h1>'+toolNames[n]+'</h1></div>'+(picker?'<label>Program<select id="program">'+programs(work().selected)+'</select></label>':'')+'</div><div class="strip"><span id="autosave">'+(user?saveLabel+' · '+escapeText(displayName()):'Guest · Sign in for personal data')+'</span><span>Keep sensitive details out of drafts. Nothing is sent automatically.</span></div><p class="stepHelp">'+help[n]+'</p><div id="surface"></div>'
 if(picker)$('program').onchange=e=>openTool(n,e.target.value)
 if(personalOnly&&!user){
 $('surface').innerHTML=panel('Your personal workspace','<p>Sign in to use this tool. Drafts and reports sync to your account.</p>'+actions(btn('Sign in to continue','enter',true)))
 $('enter').onclick=()=>{const id=work().selected;login(()=>openTool(n,id))}
 return
 }
 ;[null,emailTool,()=>lookup(false),gmail,()=>lookup(true),toolbox,tracker,builder][n]()
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-tool]')
 if(el)openTool(Number(el.dataset.tool),el.dataset.program)
})
function emailTool(){
 const r=selected(),d=draft()
 $('surface').innerHTML=two(panel('Program contact',input('email','Email or reporting URL',d.contact||r.contact||'')+'<p>Local syntax and domain comparison only. No DNS, mailbox or delivery check.</p>'+actions(btn('Check contact','verify',true)+btn('Reset contact','defaultContact'))),panel('Contact review','<div id="checks" aria-live="polite"></div>'+actions(btn('Save to My Notes','saveCheck')+jump(7,'Build report →',r.id,true))))
 function check(){
 const address=$('email').value.trim(),[local,domain='']=address.toLowerCase().split('@')
 const ok=/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+$/i.test(address)&&!local.startsWith('.')&&!local.endsWith('.')&&!local.includes('..')&&local.length<=64&&address.length<=254&&domain.includes('.')&&domain.split('.').every(v=>/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(v))&&/\.[a-z]{2,}$/i.test(domain)
 const generic=['hello','info','contact','support','admin','help','sales','noreply','no-reply'].includes(local)
 const officialDomain=(()=>{try{return new URL(r.url).hostname.replace(/^www\./,'')}catch{return ''}})()
 let link
 try{const u=new URL(address);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)link=u}catch{}
 const host=link?.hostname.replace(/^www\./,'')||domain
 const same=!!officialDomain&&(host===officialDomain||host.endsWith('.'+officialDomain))
 const listed=address===r.contact
 const type=!address?'Contact unavailable':link?(!same?'Third-party contact':!listed?'Unlisted URL':
 /form|submit|report[-_/]?bug/i.test(link.pathname)?'Official reporting form (likely)':/security|policy|bounty|disclosure/i.test(link.pathname)?'Security policy page (likely)':'Reporting URL'):
 !ok?'Invalid format':generic?'Generic mailbox':'Email address'
 const checks=[['Contact type',type],['Program domain',!(ok||link)||!officialDomain?'Cannot compare':same?'Matches policy host':'Different host · review'],['Listed contact',address&&listed?'Yes':'No'],['Mailbox','Not verified']]
 $('checks').innerHTML=checks.map(([k,v])=>pair(k,v)).join('')
 if(d.contact!==address){d.contact=address;queueWrite()}
 return address+' — '+checks.map(x=>x.map(translateUI).join(': ')).join(' · ')
 }
 $('email').oninput=check;$('verify').onclick=()=>{check();toast('Contact reviewed locally')}
 $('defaultContact').onclick=()=>{$('email').value=r.contact||'';check()}
 $('saveCheck').onclick=()=>{
 const line=check()
 const add=()=>{const s=[notes[r.id]?.note,line].filter(Boolean).join('\n');if(s.length>10000)return toast('Note is full.');update(r,personal(r),s,!!notes[r.id]?.saved)}
 if(user)add();else login(()=>{openTool(1,r.id);add()})
 }
 check()
}
function lookup(policies){
 $('surface').innerHTML=two(panel(policies?'Policy query builder':'Company or domain',input('term',policies?'Company, scope or policy keyword':'Company or domain',policies?'':'')+(policies?'<label>Policy filter<select id="policy">'+opts(policyFields)+'</select></label><p id="queryPreview"></p><p>Searches the loaded public catalog only. No external search.</p>'+actions(btn('Save favorite','saveQuery',true))+'<div id="queries"></div>':'<p>Try a company name or domain. Hidden entries are excluded.</p>')),'<div id="results"></div>')
 function run(){
 const term=$('term').value.trim().toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0]
 const k=policies?$('policy').selectedIndex:0
 if(policies)$('queryPreview').textContent='Self-hosted · '+(term||'All companies')+' · '+policyFields[k]
 const hits=visible.filter(r=>(!term||[r.name,r.id,r.url,...(policies?[r.scope,r.safe,'self-hosted','bug bounty']:[])].some(s=>s.toLowerCase().includes(term)))&&(!k||[true,r.safe==='Full',r.max>0][k]))
 $('results').innerHTML=hits.map(r=>panel(r.name+' · '+r.status,pair('Contact',r.contact||'—')+pair('Scope',esc(r.scopeDetail||r.scope))+pair('Safe harbour',r.safe)+pair('Last checked',esc(r.lastChecked||'—'))+(r.url?'<a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Official policy</a>':'')+actions('<button data-open="'+r.id+'">Details</button>'+jump(1,'Check contact',r.id,true)))).join('')||panel('No matching programs','Try another company or clear the policy filter.')
 }
 $('term').oninput=run;run()
 if(!policies)return
 $('policy').onchange=run
 function favorites(){
 $('queries').innerHTML=work().queries.map((q,i)=>actions(btn((q.term?'<span translate="no">'+esc(q.term)+'</span>':'All')+' · '+q.policy,'q'+i)+btn('Remove','del'+i))).join('')
 work().queries.forEach((q,i)=>{
 $('q'+i).onclick=()=>{$('term').value=q.term;$('policy').value=q.policy;run()}
 $('del'+i).onclick=()=>{work().queries.splice(i,1);persist();favorites()}
 })
 }
 $('saveQuery').onclick=()=>{
 const q={term:$('term').value.trim(),policy:$('policy').value}
 const save=()=>{if(!work().queries.some(x=>x.term===q.term&&x.policy===q.policy))work().queries.push(q);persist();lookup(true);$('term').value=q.term;$('policy').value=q.policy;$('term').dispatchEvent(new Event('input'))}
 if(user)save();else login(save)
 }
 favorites()
}
function markdown(){
 const f=draft().fields
 return sections.map((s,i)=>f[i]?.trim()?(i?'## '+translateUI(s)+'\n\n':'# ')+f[i].trim():'').filter(Boolean).join('\n\n')
}
function formatted(md){
 let code=false,html=''
 const inline=s=>esc(s).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*([^*]+)\*/g,'<em>$1</em>')
 for(const line of md.split('\n')){
 if(line.startsWith('```')){html+=code?'</pre>':'<pre style="background:#f1f4f9;padding:12px;white-space:pre-wrap">';code=!code;continue}
 if(code){html+=esc(line)+'\n';continue}
 const title=line.match(/^(#{1,3}) (.*)$/)
 if(title)html+='<div style="margin:14px 0 6px;font-weight:bold;font-size:'+(title[1].length===1?20:16)+'px">'+inline(title[2])+'</div>'
 else if(/^[-*] /.test(line))html+='<div style="padding-left:12px">• '+inline(line.slice(2))+'</div>'
 else if(line.startsWith('> '))html+='<blockquote>'+inline(line.slice(2))+'</blockquote>'
 else html+=line?'<div>'+inline(line)+'</div>':'<div style="height:7px"></div>'
 }
 return '<div style="font:14px/1.55 Arial,sans-serif;color:#202124">'+html+(code?'</pre>':'')+'</div>'
}
function downloadText(filename,text){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function builder(){
 const d=draft()
 $('surface').innerHTML=two(panel('01 / Write your report',sections.map((s,i)=>i?area('field'+i,s,d.fields[i],i===3?4:2):input('field0',s,d.fields[0])).join('')),panel('02 / Review draft',actions(btn('Example','example')+btn('Export .md','md')+btn('Format for Gmail →','forward',true))+'<div class="mail" id="review"></div>'))
 function preview(){$('review').classList.toggle('emptyPreview',!markdown());$('review').innerHTML=formatted(markdown()||'Your report preview will appear here.')}
 sections.forEach((s,i)=>$('field'+i).oninput=e=>{d.fields[i]=e.target.value;lastWork(7);queueWrite();preview()})
 $('example').onclick=()=>{
 if(markdown()&&!confirm('Replace this program draft with an example?'))return
 d.fields=prefs().lang==='id'?['Konfirmasi tidak muncul pada formulir contoh','Formulir contoh tidak menampilkan konfirmasi.','Formulir kontak contoh','1. Buka formulir contoh.\n2. Simpan entri contoh.','Bukti simpan muncul.','Tampilan tidak berubah.','Pengguna bisa mengirim formulir yang sama dua kali.','Tampilkan konfirmasi setelah menyimpan.','Contoh fiktif.']:['Missing confirmation in sample form','The sample form does not display a confirmation.','Sample contact form','1. Open the sample form.\n2. Save a sample entry.','A receipt appears.','The page stays unchanged.','A user may submit the same form twice.','Show a confirmation after saving.','Fictional example only.'];persist();builder()
 }
 $('md').onclick=()=>markdown()?downloadText(selected().id+'-report.md',markdown()):toast('Write a report first.')
 $('forward').onclick=()=>{
 if(!markdown())return toast('Write a report first.')
 if(d.mail&&d.mail!==markdown()&&!confirm('Replace the Gmail draft for this program?'))return
 d.mail=markdown();persist();openTool(3)
 }
 preview()
}
function gmail(){
 const d=draft()
 $('surface').innerHTML=two(panel('Markdown draft',area('markdown','Paste or edit Markdown',d.mail,14)+actions(jump(7,'Report builder')+btn('Example','example'))),panel('Gmail preview',pair('To',d.contact.includes('@')&&!d.contact.includes('://')?esc(d.contact):'No address')+'<div class="mail" id="messageBody"></div>'+actions(btn('Copy formatted','copyRich',true)+btn('Copy HTML','copyHtml')+jump(6,'Log report →'))+'<p id="copyStatus" role="status"></p>'))
 function preview(){$('messageBody').innerHTML=formatted(d.mail)}
 $('markdown').oninput=e=>{d.mail=e.target.value;lastWork(3);queueWrite();preview()}
 $('example').onclick=()=>{if(!d.mail||confirm('Replace this mail draft?')){d.mail=prefs().lang==='id'?'# Contoh laporan\nHalo tim,\n\n**Ringkasan**\n- Pesan konfirmasi tidak muncul.\n- Lihat contoh terlampir.\n\nTerima kasih.':'# Sample report\nHello team,\n\n**Summary**\n- A confirmation message is missing.\n- See the attached example.\n\nThank you.';persist();gmail()}}
 async function copy(rich){
 if(!d.mail.trim())return toast('Add a draft first.')
 const el=$('messageBody'),html=el.innerHTML,plain=el.innerText
 try{
 if(rich)await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})})])
 else await navigator.clipboard.writeText(html)
 }catch{
 const t=document.createElement('textarea')
 if(rich){const range=document.createRange();range.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(range)}
 else{t.value=html;el.after(t);t.select()}
 if(!document.execCommand('copy')){$('copyStatus').textContent='Copy blocked. Copy the selected text manually.';return}
 t.remove()
 }
 $('copyStatus').textContent=rich?'Formatted message copied. Paste into Gmail.':'HTML source copied.'
 }
 $('copyRich').onclick=()=>copy(true);$('copyHtml').onclick=()=>copy(false);preview()
}
function formatScratchJSON(value, indent = 2) {
  // Preserve numeric literals, key order and escaped string content.
  JSON.parse(value)
  const gap = ' '.repeat(indent),
    tokens = value.match(/"(?:\\.|[^"\\])*"|[^\s\[\]{}:,"]+|[\[\]{}:,]/g)
  let depth = 0,
    out = ''
  const newline = () => '\n' + gap.repeat(depth)
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token === '{' || token === '[') {
      out += token
      if (tokens[i + 1] === (token === '{' ? '}' : ']')) out += tokens[++i]
      else {
        depth++
        out += newline()
      }
    } else if (token === '}' || token === ']') {
      depth--
      out += newline() + token
    } else if (token === ',') out += ',' + newline()
    else if (token === ':') out += ': '
    else out += token
  }
  return out
}

function toolbox(){
 $('surface').innerHTML=two(panel('Text workbench',area('scratch','Working text',work().scratch,9)+'<p id="counts"></p>'+actions(btn('Remove duplicates','dedup')+btn('Trim lines','trimLines')+btn('Pretty JSON','json')+btn('Clear','clearText'))),panel('Date & payout helpers',input('dateA','Start date',today(),'date')+input('dateB','End date',today(),'date')+'<p id="days"></p>'+input('gross','Reward in USD','100','number')+input('fee','Fee (%)','0','number')+'<p id="net"></p>'))
 const s=$('scratch')
 function count(){work().scratch=s.value;$('counts').textContent=s.value.length+' characters · '+(s.value.match(/\S+/g)||[]).length+' words · '+(s.value?s.value.split('\n').length:0)+' lines';queueWrite()}
 s.oninput=count;count()
 $('dedup').onclick=()=>{s.value=[...new Set(s.value.split('\n'))].join('\n');count()}
 $('trimLines').onclick=()=>{s.value=s.value.split('\n').map(x=>x.trim()).join('\n');count()}
 $('json').onclick=()=>{try{s.value=formatScratchJSON(s.value);count()}catch{toast('Invalid JSON. Text unchanged.')}}
 $('clearText').onclick=()=>{s.value='';count()}
 function calc(){
 const diff=($('dateB').valueAsNumber-$('dateA').valueAsNumber)/86400000
 $('days').textContent=Number.isFinite(diff)?diff<0?'Check date order':diff+(diff===1?' day':' days'):'Choose both dates'
 const g=$('gross').valueAsNumber,f=$('fee').valueAsNumber
 $('net').textContent=g>=0&&f>=0&&f<=100?'Net USD '+(g*(1-f/100)).toFixed(2):'Check amount and fee'
 }
 for(const name of ['dateA','dateB','gross','fee'])$(name).oninput=calc
 calc()
}
function today(){const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function tracker(index=-1){
 const reports=work().reports
 const cache=extras().forms
 const draftKey=index<0?selected().id:'edit-'+ensureKey(reports[index])
 const r=cache[draftKey]||reports[index]||{id:selected().id,title:draft().fields[0]||draft().mail.split('\n')[0].replace(/^#+\s*/,''),date:today(),reply:replies[0],outcome:outcomes[0],amount:'',memo:''}
 const total=reports.filter(x=>x.outcome==='Paid').reduce((a,x)=>a+Number(x.amount),0)
 $('surface').innerHTML=two(panel(index<0?'Log a submitted report':'Edit report','<form id="reportForm">'+input('reportTitle','Report title',r.title)+input('sent','Date submitted',r.date,'date')+'<label>Reply status<select id="reply">'+opts(replies,r.reply)+'</select></label><label>Outcome<select id="outcome">'+opts(outcomes,r.outcome)+'</select></label>'+input('amount','Payout (USD)',r.amount,'number')+area('memo','Follow-up notes',r.memo,3)+actions('<button class="primary" type="submit">Save report</button>'+(index>=0?btn('Cancel','cancel')+btn('Delete','deleteReport'):''))+'</form>'),panel('Report log · '+reports.length,'<p>Paid total · USD '+total.toFixed(2)+'</p>'+(reports.map((x,i)=>'<button class="entry" data-edit="'+i+'">'+logo(find(x.id))+'<span><b translate="no">'+esc(x.title)+'</b><small>'+find(x.id).name+' · '+x.date+' · '+x.reply+' · '+x.outcome+' · '+(x.amount?'USD '+esc(x.amount):'—')+'</small></span>'+icon('right')+'</button>').join('')||'<p>No reports logged yet. Nothing is submitted automatically.</p>')))
 $('amount').parentElement.insertAdjacentHTML('afterend',input('paidDate','Payment date',r.paidDate||today(),'date'))
 $('paidDate').max=today()
 function paidInput(){ $('paidDate').disabled=$('paidDate').parentElement.hidden=$('outcome').value!=='Paid' }
 $('outcome').onchange=paidInput;paidInput()
 $('surface').insertAdjacentHTML('afterbegin','<div class="quick">'+deskBtn(2,'Calendar')+deskBtn(3,'Earnings')+deskBtn(4,'Personal statistics')+'</div>')
 $('amount').min=0;$('amount').step='0.01';$('sent').required=true;$('sent').max=today();$('reportTitle').required=true
 const form=$('reportForm')
 form.insertAdjacentHTML('beforeend','<small id="draftHint">'+(cache[draftKey]?'Draft restored':'Autosave on')+'</small>')
 form.oninput=form.onchange=()=>{
 cache[draftKey]={id:selected().id,title:$('reportTitle').value,date:$('sent').value,reply:$('reply').value,outcome:$('outcome').value,amount:$('amount').value,memo:$('memo').value,paidDate:$('paidDate').value}
 lastWork(6,index<0?'':ensureKey(reports[index]));queueWrite()
 }
 const discard=document.createElement('button')
 discard.type='button';discard.textContent='Discard draft';discard.hidden=!cache[draftKey]
 form.querySelector('.actions').append(discard)
 form.addEventListener('input',()=>discard.hidden=false)
 discard.onclick=()=>{if(confirm(translateUI('Discard draft')+'?')){checkpoint();delete cache[draftKey];extras().last=null;persist();tracker(index)}}
 $('reportForm').onsubmit=e=>{
 e.preventDefault()
 if(!$('reportTitle').value.trim())return toast('Enter a report title.')
 if($('outcome').value==='Paid'&&!($('amount').valueAsNumber>0))return toast('Enter the amount paid.')
 if($('outcome').value==='Paid'&&(!$('paidDate').value||$('paidDate').value<$('sent').value))return toast('Check payment date.')
 const x={paidDate:$('outcome').value==='Paid'?$('paidDate').value:null,id:selected().id,title:$('reportTitle').value.trim(),date:$('sent').value,reply:$('reply').value,outcome:$('outcome').value,amount:$('amount').value,memo:$('memo').value}
 checkpoint()
 if(index>=0)x.uid=ensureKey(reports[index])
 ensureKey(x);delete cache[draftKey];extras().last=null
 const previous=index<0?null:reports[index]
 x.timeline=previous?.timeline?.slice(-99)||[]
 const changed=!previous||previous.amount!==x.amount||previous.paidDate!==x.paidDate||reports[index].outcome!==x.outcome||reports[index].reply!==x.reply
 if(changed)x.timeline.unshift({at:Date.now(),reply:x.reply,outcome:x.outcome,amount:x.amount,paidDate:x.paidDate})
 if(index<0)reports.unshift(x);else reports[index]=x
 if(changed)notifyReport(x)
 const status=reports.some(t=>t.id===x.id&&t.outcome==='Paid')?'Paid':'Reported'
 update(selected(),status,notes[x.id]?.note||'',!!notes[x.id]?.saved);tracker()
 }
 document.querySelectorAll('[data-edit]').forEach(b=>b.insertAdjacentHTML('afterend','<button class="follow" data-follow="'+b.dataset.edit+'">'+icon('clock',15)+' Add reminder</button>'))
 document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.edit);work().selected=reports[i].id;$('program').value=work().selected;persist();tracker(i);window.scrollTo(0,0)})
 if(index>=0){
 form.insertAdjacentHTML('afterend',panel('Status & payment history',(reports[index].timeline||[]).map(x=>pair(new Date(x.at).toLocaleDateString(),esc([x.reply,x.outcome,x.amount?'USD '+x.amount:'',x.paidDate].filter(Boolean).join(' · ')))).join('')||'—'))
 $('cancel').onclick=()=>tracker()
 $('deleteReport').onclick=()=>{if(confirm('Remove log entry? Personal status and history will stay unchanged.')){checkpoint();bin('report',reports[index]);delete cache[draftKey];reports.splice(index,1);persist();tracker()}}
 }
}
