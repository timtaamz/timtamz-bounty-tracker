// Only known destinations enter history. Never serialize filters, notes, form values or account identifiers.
const toolsPaths=['/','/workspace/contact','/workspace/lookup','/reports/markdown','/workspace/policy','/workspace/toolbox','/reports/tracker','/reports/builder']
const deskPaths=['/dashboard','/dashboard/watchlist','/dashboard/calendar','/dashboard/earnings','/dashboard/statistics','/account/privacy','/dashboard/board']
const tabPaths={'My Notes':'/workspace/notes','Saved Programs':'/workspace/saved','Recently Added':'/#new','Reward Changes':'/#rewards','Paused':'/#paused','Community Flags':'/#flags'}
const validPaths=new Set([...toolsPaths,...deskPaths,...Object.values(tabPaths),'/account','/workspace','/reports','/account/recovery',...['new','reward','full','paused'].map(k=>'/#list-'+k)])
let navigating=false
function navigate(path){
 if(!navigating&&validPaths.has(path)&&location.pathname+location.search+location.hash!==path)history.pushState(null,'',path)
 $('robots').content=path.startsWith('/#')||path==='/'?'index,follow':'noindex,nofollow'
}
function rememberRoute(){
 const path=location.pathname+location.hash
 try{
  if(validPaths.has(path))sessionStorage.setItem('timtamz.return',path)
  // Keep only the public program identifier across the sign-in redirect.
  if([1,3,6,7].includes(tool)&&selected().id)sessionStorage.setItem('tt.returnProgram',selected().id)
  else sessionStorage.removeItem('tt.returnProgram')
 }catch{}
}
function bootRoutes(){
 if(new URLSearchParams(location.search).get('auth')==='failed')toast('Sign-in failed. Please try again.')
 try{
  const next=sessionStorage.getItem('timtamz.return')
  sessionStorage.removeItem('timtamz.return')
  const id=sessionStorage.getItem('tt.returnProgram')
  sessionStorage.removeItem('tt.returnProgram')
  if(new URLSearchParams(location.search).get('auth')==='ok'){
   if(user&&[1,3,6,7].includes(toolsPaths.indexOf(next))&&visible.some(r=>r.id===id))work().selected=id
   history.replaceState(null,'',validPaths.has(next)?next:'/')
  }
 }catch{}
 resolveRoute()
 addEventListener('popstate',resolveRoute)
}
function resolveRoute(){
 if(leaving)return
 if(dialog.open)dialog.close()
 if(location.hash.startsWith('#/'))return route()
 const path=location.pathname.replace(/\/$/,'')+location.hash
 const dest=path.startsWith('#')?'/'+path:path||'/'
 navigating=true
 try{
  leavePage()
  navigate(dest)
  const index=deskPaths.indexOf(dest),tabKey=Object.keys(tabPaths).find(k=>tabPaths[k]===dest)
  if(dest.startsWith('/#list-')&&validPaths.has(dest)){tool=0;dash=false;choice='';preset(dest.slice(7));return}
  if(tabKey)return go(tabKey)
  if(index>=0||dest==='/account'||dest==='/account/recovery'){
   if(!user){go('All Programs');return login()}
   dashboard(index>=0?index:5)
   if(dest==='/account/recovery')recover()
   return
  }
  if(dest==='/workspace')return openTool(2)
  if(dest==='/reports')return openTool(6)
  if(toolsPaths.indexOf(dest)>0)return openTool(toolsPaths.indexOf(dest))
  if(dest!=='/')history.replaceState(null,'','/')
  go('All Programs');window.scrollTo(0,0)
 }finally{navigating=false}
}
function openRecovery(){navigate('/account/recovery');if(!user)return login();dashboard(5,true);recover()}
function dataLabel(){
 if(dataState.demo)return 'Demo · fictional data'
 return !navigator.onLine?'Offline':!visible.length?'Update unavailable':dataState.stale||dataState.fallback?'Cached data':'Live data'
}
function paintData(){
 $('dataStatus').textContent=dataLabel()
 $('retryData').hidden=dataState.demo||dataLabel()==='Live data'
}
