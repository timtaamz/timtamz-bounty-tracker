let choice='',activePage=''
const pageLink=(path,name)=>'<a href="'+(path.startsWith('/program/')?'':'/#')+path+'" class="routeLink"'+(path.startsWith('/program/')&&name!=='Program page'?' translate="no"':'')+'>'+esc(name)+'</a>'
const endpoints=[['/changes','Changes'],['/changes.xml','RSS'],['/api','API'],['/api/mcp','MCP'],['/llms.txt','llms.txt']]
const homeTitle='Timtamz • Bounty Tracker'
function paintChoices(){
 if($('choiceNote'))$('choiceNote').textContent=''
 const labels=['Highest reward','New · 7 days','Full safe harbour · '+sourceInfo.full,'Paused']
 const ids=['reward','new','full','paused']
 $('collections').innerHTML='<div class="choiceBar">'+labels.map((label,i)=>'<button data-choice="'+ids[i]+'" aria-pressed="'+(choice===ids[i])+'">'+label+'</button>').join('')+'</div><div class="resourceBar">'+endpoints.map(([p,n])=>pageLink(p,n)).join('')+'</div>'
}
function preset(k){
 clearCriteria()
 const selected=choice===k?'':k
 tab=selected==='paused'?'Paused':selected==='new'?'Recently Added':'All Programs'
 choice=selected;$('currency').value='';navigate(choice?'/#list-'+choice:'/')
 filters.forEach(x=>x.selectedIndex=0);$('search').value=''
 $('sort').selectedIndex=choice==='reward'?2:choice==='new'?1:0
 if(choice==='full')filters[0].value='Full'
 if(choice)filters[4].value=choice==='paused'?'Paused':'Active'
 render()
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-choice]')
 if(el)preset(el.dataset.choice)
 const link=e.target.closest('.routeLink')
 if(link&&dialog.open)dialog.close()
 if(link&&link.hash&&location.hash===link.hash)route()
})
function leavePage(){
 if(!activePage)return
 activePage='';$('reader').hidden=true;$('reader').replaceChildren()
 document.title=homeTitle

}
function bootReader(){
 document.querySelector('.stathead>span').textContent=sourceInfo.total+' total records'
 $('choiceNote')?.remove()
 

 for(const [p,n] of endpoints)groups[0].push([n,()=>{location.href='/#'+p}])
 groups[0].push(['Program pages',()=>{location.href='/#/program'}])
 $('collections').insertAdjacentHTML('afterend','<div id="choiceNote"></div>')
 $('filters').addEventListener('change',()=>{if(choice){choice='';drawList()}})
 $('sort').addEventListener('change',()=>{if(choice==='reward'){choice='';drawList()}})
 $('reader').addEventListener('click',e=>{if(e.target.closest('#home'))go('All Programs')})
 addEventListener('hashchange',()=>{if(location.hash.startsWith('#/'))route()})
}
function refreshLanguage(){
 if(activePage==='/llms.txt'||activePage==='/changes.xml')fileView(activePage)
}
function route(){
 if(leaving)return
 const path=location.hash.slice(1)
 $('robots').content='noindex,follow'
 if(path.startsWith('/program/')&&/^\/program\/[a-z0-9-]+$/.test(path))return location.replace(path)
 if(dialog.open)dialog.close()
 if(!path){leavePage();openTool(0);return}
 if(!/^\/(program(\/[a-z0-9-]+)?|api(\/mcp)?|changes(\.xml)?|llms\.txt)$/.test(path)){location.hash='';return}
 activePage=path;tool=0;dash=false
 $('dashboard').hidden=$('workspace').hidden=$('public').hidden=true
 $('reader').hidden=false
 $('reader').innerHTML='<div class="readnav"><button id="home">'+icon('grid')+' All Programs</button>'+pageLink('/program','Program pages')+endpoints.map(([p,n])=>pageLink(p,n)).join('')+'</div><div class="strip"><strong>'+dataLabel()+'</strong><code translate="no">'+hubBase+path+'</code></div><div id="sheet"></div>'
 document.querySelectorAll('.readnav a').forEach(a=>a.classList.toggle('chosen',a.hash===location.hash))
 if(path==='/program')$('sheet').innerHTML=panel('Program pages',catalog.map(p=>'<div class="pair">'+pageLink('/program/'+p.slug,p.company)+badge(p.status,'blue')+'</div>').join(''))

 else if(path==='/changes')changes()
 else if(path==='/api'||path==='/api/mcp')consolePage(path.endsWith('mcp'))
 else fileView(path)
 document.title=($('sheet').querySelector('h2,h3')?.textContent||path)+' · '+homeTitle
 $('reader').insertAdjacentHTML('beforeend','<p class="credit">Credit: Timtamz Bounty Tracker</p>')
 motion($('reader'),'appear');window.scrollTo(0,0)
}
function fileView(path){
 const feed=path==='/changes.xml',name=path.slice(1),data=feed?rss(prefs().lang):llms(prefs().lang)
 $('sheet').innerHTML=panel(name,'<p>Generated from the latest data snapshot. Live endpoint: <code>'+path+'</code></p>'+actions(btn('Download','fileDownload',true))+'<pre translate="no">'+esc(data)+'</pre>')
 $('fileDownload').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:feed?'application/rss+xml':'text/plain'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}
}
function changes(){
 $('sheet').innerHTML=panel('Changes','<div class="quick"><select id="eventKind" aria-label="Changes">'+options(['All','New program','Reward Changes','Paused'])+'</select>'+pageLink('/changes.xml','RSS')+'</div><div id="events"></div>')
 function showEvents(){
 const kind=['','new','reward','paused'][$('eventKind').selectedIndex]
 $('events').innerHTML=changeLog.filter(x=>!kind||x.type===kind).map(x=>'<div class="changeRow"><time>'+x.date+'</time>'+pageLink('/program/'+x.slug,x.company)+badge({new:'New program',paused:'Paused',reward:'Reward updated'}[x.type],x.type==='new'?'green':'blue')+'<b>'+(x.type==='reward'?moneyFmt(x.before,x.currency)+' → '+moneyFmt(x.after,x.currency):'')+'</b></div>').join('')||'<p>No changes recorded yet.</p>'
 }
 $('eventKind').onchange=showEvents;showEvents();mountPolicyFeed()
}
function consolePage(mcp){
 const names=mcp?['search_programs','get_program','list_new']:['GET /api/data','GET /api/program/<slug>','GET /api/changes']
 const methods=['search_programs','get_program',mcp?'list_new':'changes']
 $('sheet').innerHTML=two(panel(mcp?'MCP':'API · Documentation','<p>'+(mcp?'Read-only MCP server at /api/mcp. Rate limit 60 calls per minute per IP.':'Select an endpoint to try a live request against this site.')+'</p><label>'+(mcp?'Tool':'Endpoint')+'<select translate="no" id="method">'+names.map(n=>'<option>'+esc(n)+'</option>').join('')+'</select></label><form id="requestForm"><div id="params"></div><button class="primary">Run example</button></form><p>Credit required</p><small translate="no">'+attribution+'</small>'),panel('Example response','<code translate="no" id="requestLine"></code><pre translate="no" id="result"></pre>'))
 $('requestForm').insertAdjacentHTML('afterend','<details><summary>Parameters</summary><div class="spec" translate="no">'+(mcp?'search_programs(query, min_reward)\nget_program(slug)\nlist_new(days=7)':'GET /api/data\nGET /api/program/&lt;slug&gt;\nGET /api/changes?days=7&amp;type=reward')+'</div><p>Use lowercase slugs. Minimum reward filters USD only. Dates use UTC. Hidden records are excluded.</p><p>400 · Invalid input · 404 · Program unavailable</p></details>')
 const index=()=>$('method').selectedIndex
 function params(){
 $('params').innerHTML=[input('query','query','')+input('minimum','min_reward · USD','0','number')+'<p>Optional text and minimum published maximum in USD.</p>','<label>slug<select id="slug">'+catalog.map(p=>'<option>'+p.slug+'</option>').join('')+'</select></label><p>Required program identifier.</p>',input('days','days · 1–365','7','number')+(mcp?'':'<label>type<select id="kind" translate="no"><option value="">*</option>'+options(['new','reward','paused'])+'</select></label>')+'<p>Days before the snapshot. Default 7.</p>'][index()]
 if($('days')){$('days').min=1;$('days').max=365;$('days').required=true}
 if($('minimum')){$('minimum').min=0;$('minimum').step='0.01';$('query').maxLength=100}
 run(true)
 }
 async function run(example){
 const i=index(),name=methods[i],args=i===0?{query:$('query').value,min_reward:Number($('minimum').value)}:i===1?{slug:$('slug').value}:{days:Number($('days').value)}
 if($('kind')?.value)args.type=$('kind').value
 const call={jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}

 const path=mcp?'/api/mcp':i===1?'/api/program/'+encodeURIComponent(args.slug):i===0?'/api/data?format=compact&'+new URLSearchParams(args):'/api/changes?'+new URLSearchParams(args)
 const node=$('result'),id=crypto.randomUUID()
 node.dataset.call=id
 $('requestLine').textContent=mcp?JSON.stringify(call,null,2):'GET '+path
 $('http').textContent='';node.textContent=''
 $('copyUrl').onclick=()=>copyResult(location.origin+path)
 $('copyJson').disabled=true
 if(example)return
 const start=performance.now()
 try{
  const res=await request(path,mcp?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(call)}:{})
  if(!node.isConnected||node.dataset.call!==id)return
  $('http').textContent='HTTP '+res.status+' · '+Math.round(performance.now()-start)+' ms'
  const json=await res.json()
  if(!node.isConnected||node.dataset.call!==id)return
  node.textContent=JSON.stringify(json,null,2)
  $('copyJson').disabled=false;$('copyJson').onclick=()=>copyResult(node.textContent)
 }catch{if(node.dataset.call===id)node.textContent=translateUI('Update unavailable')}
 }
 async function copyResult(value){try{await navigator.clipboard.writeText(value);toast('Copied')}catch{prompt(translateUI('Copy'),value)}}
 $('result').insertAdjacentHTML('beforebegin','<p role="status" id="http"></p>'+actions(btn('Copy URL','copyUrl')+btn('Copy JSON','copyJson')))
 $('params').oninput=()=>run(true)
 $('method').onchange=params
 $('requestForm').onsubmit=e=>{e.preventDefault();run(false)}
 params()
}
const readerLabels=`Changes|Perubahan
Program pages|Halaman program
Program page|Halaman program
Last 7 days at snapshot|7 hari terakhir saat snapshot
New · 7 days|Baru · 7 hari
Live data|Data langsung
Fallback snapshot|Snapshot cadangan
Stale snapshot|Snapshot lama
Credit required|Wajib mencantumkan sumber
Program unavailable|Program tidak tersedia
Check the official program policy before acting.|Cek kebijakan resmi program sebelum bertindak.
Copy program URL|Salin URL program
Program URL copied.|URL program disalin.
Generated from the latest data snapshot. Live endpoint:|Dibuat dari snapshot data terbaru. Endpoint aktif:
Download|Unduh
Documentation|Dokumentasi
Read-only MCP server at /api/mcp. Rate limit 60 calls per minute per IP.|Server MCP hanya-baca di /api/mcp. Batas 60 panggilan per menit per IP.
Select an endpoint to try a live request against this site.|Pilih endpoint untuk mencoba permintaan langsung ke situs ini.
Tool|Alat
Run example|Jalankan contoh
Example response|Contoh respons
Optional text and minimum published maximum in USD.|Kata kunci opsional dan batas bawah reward maksimum dalam USD.
Required program identifier.|Identitas program wajib diisi.
Days before the snapshot. Default 7.|Jumlah hari sebelum snapshot. Standar 7.
Rate limit reached. Try again in one minute.|Batas tercapai. Coba lagi dalam satu menit.
Parameters|Parameter
Use lowercase slugs. Minimum reward filters USD only. Dates use UTC. Hidden records are excluded.|Slug memakai huruf kecil. Batas minimum hanya untuk USD. Tanggal memakai UTC. Data tersembunyi dikecualikan.
Invalid input|Masukan tidak valid
Network unavailable · local snapshot result|Jaringan tidak tersedia · hasil snapshot lokal`.split('\n').map(x=>x.split('|'))
