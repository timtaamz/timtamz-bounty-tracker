import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeProgram,normalizeKyc,normalizeSafeHarbour} from '../lib/data.js'
import {listNew,programPage} from '../lib/handler.js'
test('KYC and safe harbour stay unknown when ambiguous',()=>{
 assert.equal(normalizeKyc({kyc:'not documented'}),'Unknown')
 assert.equal(normalizeKyc({kyc:'yes',identity_verification:'no'}),'Unknown')
 assert.equal(normalizeKyc({kyc:'not_required'}),'Not required')
 assert.equal(normalizeSafeHarbour('not full'),'Unknown')
})
test('Contact, calendar dates, missing URLs and paused scores',()=>{
 const row=normalizeProgram({company:'Sample',url:'ftp://example.org',email:'mailto:desk@example.org?subject=Hello',last_checked:'2026-02-30',score:80,status:'paused'})
 assert.equal(row.contact,'desk@example.org')
 assert.equal(row.last_checked,null)
 assert.equal(row.official_url,null)
 assert.equal(row.score,null)
})
test('Amounts preserve decimals and reject ranges',()=>{
 for(const [max,expect] of [['USD 1,000.50',1000.5],['-10',null],['20-50',null],['1.2.3',null]]){
  assert.equal(normalizeProgram({company:'Sample',max}).max_reward,expect)
 }
})
test('Seven snapshot calendar days exclude future and day eight',()=>{
 const programs=['2027-01-03','2027-01-02','2026-12-27','2026-12-26'].map(added=>({added,status:'Active'}))
 assert.deepEqual(listNew({programs,snapshot:'2027-01-02T00:01:00Z'},7),programs.slice(1,3))
})
test('Program page uses the detail scope and marks future checks unknown',()=>{
 const p=normalizeProgram({company:'Sample',scope:'defined',public_scope:'Sample section',last_checked:'2999-03-01'})
 const html=programPage({changes:[],snapshot:'2027-01-01'},p,'https://example.org')
 assert.match(html,/Scope<\/span><b>Sample section/)
 assert.match(html,/2999-03-01 · Unknown/)
})
