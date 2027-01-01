import {mkdtemp,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const row=(company,currency,max,contact,status='active')=>({company,slug:company,url:'https://demo.example/security',status,currency,max_reward:max,contact,scope:'defined',public_scope:'Public policy section A',safe_harbour:'full',added:'2026-12-28',last_checked:'2026-12-31',notes:'PRIVATE_DATA'})
export const programs=[row('alpha','USD',5100,'support@demo.example'),row('beta','EUR',6900,'https://demo.example/form'),row('gamma','CAD',null,'https://demo.example/security'),row('delta','GBP',3000,'','paused'),{...row('hidden','USD',9000,'hidden@example.com'),hidden:true}]
const reward=(before,after,date)=>({slug:'alpha',type:'reward',date,before,after,currency:'USD'})
export const changes=[reward(4000,7000,'2026-12-29'),reward(7000,5100,'2026-12-30'),reward(7000,5100,'2026-12-30')]
export async function fixture(){
 const dir=await mkdtemp(join(tmpdir(),'tt-test-'))
 for(const [file,content] of Object.entries({programs,changes,manifest:{generated_at:'2027-01-01T00:00:00Z'},stats:{}}))await writeFile(join(dir,file+'.json'),JSON.stringify(content))
 return dir
}
