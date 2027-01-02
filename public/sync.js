// One outstanding write per profile. Acknowledgements only cover the sent revision.
let loginProviders=null
let generation=0,revision=0,confirmed=0,flight=null,lastSync=null,blocked=false,expired=false,leaving=false
const pending=()=>revision!==confirmed||!!writeJob||!!flight
const bytes=()=>new Blob([JSON.stringify(profile)]).size
const privateHeaders=()=>({'X-Timtamz-Session':sessionBinding})
async function request(url,options={},ms=12000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms)
 try{return await fetch(url,{cache:'no-store',...options,signal:controller.signal})}
 finally{clearTimeout(timer)}
}
function dirty(){
 if(!user||syncSuppressed||blocked)return
 revision++
 syncState(syncPaused?'Conflict':expired?'Not saved':'Pending sync')
}
function persist(){
 clearTimeout(writeJob);writeJob=null
 dirty()
 return syncProfile()
}
function syncProfile(){
 if(flight)return flight
 if(!user||blocked||syncSuppressed||syncPaused||expired)return Promise.resolve(false)
 const owner=generation
 flight=(async()=>{
  while(confirmed<revision){
   const target=revision
   syncState('Saving…')
   try{
    if(bytes()>524288)throw Error()
    const res=await putProfile(profile,profileVersion)
    if(owner!==generation)return false
    if(res.status===409){
     conflictServer=await res.json()
     syncPaused=true;conflict();return false
    }
    if(res.status===401){expired=true;throw Error()}
    if(!res.ok)throw Error()
    const doc=await res.json()
    if(owner!==generation||doc.version!==profileVersion+1)throw Error()
    profileVersion=doc.version;confirmed=target;lastSync=doc.updatedAt||Date.now()
    if(confirmed===revision){clearTimeout(writeJob);writeJob=null}
   }catch{
    if(owner===generation){
     syncState('Not saved')
     toast(expired?'Session expired. Export your changes.':'Not saved')
     if(expired&&!leaving)recover()
    }
    return false
   }
  }
  syncState('Saved')
  return true
 })().finally(()=>{if(owner===generation)flight=null})
 return flight
}
async function drain(){
 clearTimeout(writeJob);writeJob=null
 if(blocked)return true
 if(expired&&!pending())return true
 if(!await syncProfile())return false
 return !pending()||drain()
}
function loadError(){
 show('<h2>Profile unavailable</h2><p>Saving disabled. Your existing data has not been replaced.</p>'+btn('Retry','retryRead')+btn('Sign Out','cancelSession'))
 $('retryRead').onclick=()=>location.reload()
 $('cancelSession').onclick=()=>signOut()
}
async function loadAccount(){
 const status=await request('/api/auth/me')
 if(!status.ok)throw Error()
 const me=await status.json()
 if(!me.user){loginProviders=Array.isArray(me.providers)?me.providers:null;return}
 if(!me.binding||!me.user.provider||!me.user.id)throw Error()
 sessionBinding=me.binding;sessionExpiresAt=me.expiresAt
 try{
  const res=await request('/api/profile',{headers:privateHeaders()})
  if(!res.ok)throw Error()
  const data=await res.json()
  if(!Number.isInteger(data.version)||data.version<0||
     !(data.profile===null||validateProfile(data.profile)))throw Error()
  lastSync=data.updatedAt
  activate(me.user,data.profile,data.version)
 }catch{
  blocked=true;loadError()
 }
}
async function retryEdits(all,logout){
 if(expired){
  const me=await (await request('/api/auth/me')).json()
  if(me.binding!==sessionBinding||!me.user||me.user.provider+':'+me.user.id!==user)return toast('Session expired. Export your changes.')
  expired=false
 }
 if(syncPaused&&!pending()){location.reload();return}
 if(syncPaused){
  const res=await request('/api/profile',{headers:privateHeaders()})
  if(!res.ok)return toast('Not saved')
  const latest=await res.json()
  if(latest.version!==conflictServer?.version){
   conflictServer=latest;toast('Server changed again. Export both copies first.');return
  }
  if(!Number.isInteger(latest.version)||!confirm('Replace the latest server copy with these edits? Export both copies first.'))return
  profileVersion=latest.version;syncPaused=false;conflictServer=null
  $('conflictBar')?.remove()
 }
 if(logout)return signOut(all)
 await drain();recover()
}
function recover(all=false,logout=false){
 const warning='Unsaved changes will be lost if you leave without saving.'
 show('<h2>Sync & Recovery Center</h2><p role="status">'+(expired?'Session expired. Export your changes.':syncPaused?'Conflict':saveLabel)+'</p>'+
 pair('Last successful sync',lastSync?new Date(lastSync).toLocaleString(prefs().lang):'—')+
 pair('Pending changes',Math.max(0,revision-confirmed))+pair('Profile capacity',Math.ceil(bytes()/1024)+' / 512 KiB')+
 (pending()||logout?'<p class="alert">'+warning+'</p>':'')+
 actions(btn('Retry','syncRetry')+btn('Export My Data','syncExport')+btn('Import backup','syncRestore')+
 (logout||expired?btn('Leave without saving','forceOut'):btn('Sign Out','syncOut'))+btn('Sign out all devices','allOut'))+
 '<h3>Active sessions</h3><div id="deviceList">…</div>')
 $('syncRetry').onclick=()=>retryEdits(all,logout).catch(()=>toast('Not saved'))
 $('syncExport').onclick=download
 $('syncRestore').onclick=()=>{if(pending()||expired||syncPaused)return toast('Export your edits before restoring.');restore()}
 $('allOut').onclick=revokeAllDevices
 if($('syncOut'))$('syncOut').onclick=()=>signOut()
 if($('forceOut'))$('forceOut').onclick=()=>{if(confirm(warning))signOut(all,true)}
 const node=$('deviceList')
 request('/api/auth/sessions',{headers:privateHeaders()}).then(async r=>{
  if(!r.ok)throw Error()
  const {sessions}=await r.json()
  node.textContent=sessions.map(x=>(x.current?'✓ ':'')+x.device+' · '+new Date(x.expiresAt).toLocaleString(prefs().lang)).join('\n')||'—'
 }).catch(()=>node.textContent=translateUI('Update unavailable'))
}
function revokeAllDevices(){if(confirm('Sign out on all devices?'))return signOut(true)}
async function signOut(all=false,discard=false){
 all=all===true
 if(leaving)return
 leaving=true
 if(dialog.open)dialog.close()
 show('<h2>Sign Out</h2><p>Saving…</p>')
 const lock=e=>e.preventDefault()
 dialog.addEventListener('cancel',lock)
 try{
  if(!discard&&!await drain()){recover(all,true);return}
  const res=await request(all?'/api/auth/sessions/revoke-all':'/api/auth/logout',{method:'POST',headers:privateHeaders()})
  if(!res.ok){
   if(res.status===401&&all){
    toast('Session expired. Sign in again to revoke other devices.')
    recover(false,true)
    return
   }
   if(res.status===401&&!all){confirmed=revision;clearTimeout(writeJob);writeJob=null;location.replace('/');return}
   throw Error()
  }
  generation++;clearTimeout(writeJob);writeJob=null;confirmed=revision
  location.replace('/')
 }catch{
  if(user)recover(all,true)
  else dialog.close()
  toast('Sign-out failed. Try again.')
 }finally{leaving=false;dialog.removeEventListener('cancel',lock)}
}
function checkExpiry(){
 if(user&&!expired&&sessionExpiresAt&&Date.now()>=sessionExpiresAt){
  expired=true;syncState('Not saved')
  if(pending())recover()
  else location.reload()
 }
}
setInterval(checkExpiry,30000)
addEventListener('pageshow',e=>{
 if(!e.persisted)return
 if(user&&pending()){recover();return}
 location.reload()
})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkExpiry()})
addEventListener('beforeunload',e=>{if(user&&pending()){e.preventDefault();e.returnValue=''}})

// Only re-read on foregrounding. Never replace unsaved edits with a remote copy.
let checking=false
async function checkRemote(){
 if(document.hidden||!user||expired||leaving||checking||blocked||syncPaused)return
 checking=true
 const owner=generation
 try{
  const res=await request('/api/profile',{headers:privateHeaders()})
  if(owner!==generation||leaving)return
  if(res.status===401){
   expired=true;syncState('Not saved')
   if(pending())recover()
   else location.reload()
   return
  }
  if(!res.ok)return
  const latest=await res.json()
  if(!Number.isInteger(latest.version)||latest.version<=profileVersion||flight||leaving)return
  if(!pending()&&!dialog.open){location.reload();return}
  conflictServer=latest;syncPaused=true;conflict()
 }catch{ /* A failed refresh is not a logout. Keep all local edits. */ }
 finally{checking=false}
}
document.addEventListener('visibilitychange',checkRemote)
