const {chromium}=require('playwright'),assert=require('node:assert/strict'),{spawn}=require('node:child_process')
;(async()=>{
 const dir=await (await import('./fixture.mjs')).fixture()
 const server=spawn(process.execPath,['scripts/dev-server.mjs'],{env:{PATH:process.env.PATH,BOUNTY_DATA_DIR:dir,PORT:'4241'}})
 let b
 try{
 await new Promise((ok,no)=>{server.stdout.once('data',ok);server.once('exit',()=>no(Error('port unavailable')))})
 b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']})
 const p=await b.newPage({baseURL:'http://127.0.0.1:4241',viewport:{width:390,height:844},reducedMotion:'reduce'})
 p.setDefaultTimeout(6000)
 const broken=r=>r.fulfill({status:503,json:{error:'down'}})
 await p.route('**/api/data?format=compact',broken)
 await p.goto('/')
 await p.locator('#retryData').waitFor()
 assert.equal(await p.innerText('#dataStatus'),'Update unavailable')
 await p.unroute('**/api/data?format=compact')
 await p.click('#retryData')
 await p.waitForFunction(()=>document.body.dataset.ready)
 const focus=p.locator('#language')
 await focus.focus();await p.keyboard.press('Enter')
 await p.locator('dialog[open]').waitFor()
 await p.keyboard.press('Tab')
 assert.ok(await p.evaluate(()=>!!document.activeElement.closest('dialog')))
 const box=await p.locator('dialog').boundingBox()
 assert.ok(box.x>=0 && box.width+box.x<=391 && box.y+box.height<=845)
 await p.keyboard.press('Escape')
 await p.waitForFunction(()=>document.activeElement.id==='language')
 console.log('PASS empty snapshot retry, mobile dialog and keyboard focus')
 const contrast=()=>p.evaluate(()=>{
  const css=getComputedStyle(document.documentElement)
  const lum=k=>css.getPropertyValue(k).trim().slice(1).match(/../g).reduce((sum,v,i)=>{
   const n=parseInt(v,16)/255
   return sum+[.2126,.7152,.0722][i]*(n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
  },0)
  return ['--ink','--muted','--blue'].map(k=>(Math.max(lum(k),lum('--paper'))+.05)/(Math.min(lum(k),lum('--paper'))+.05))
 })
 for(let n=0;n<2;n++){
  const values=await contrast();assert.ok(values.every(x=>x>=4.5),values.join(','))
  await p.click('#theme')
 }
 await p.setViewportSize({width:640,height:450})
 await p.evaluate(()=>document.documentElement.style.zoom='200%')
 const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 assert.ok(overflow<=1,'CSS zoom overflow '+overflow)
 console.log('PASS theme text tokens and CSS zoom 200%')
 }finally{await b?.close();server.kill();await require('node:fs/promises').rm(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
