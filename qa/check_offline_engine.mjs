import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
await build({entryPoints:['src/offline/engine.ts'],bundle:true,platform:'node',format:'esm',outfile:'dist-offline/engine-test.mjs'})
const {OfflineRepository,catalogue}=await import('../dist-offline/engine-test.mjs')
const reference=JSON.parse(readFileSync('qa/offline-reference.json','utf8'))
function normalize(value){
  if(Array.isArray(value))return value.map(normalize)
  if(value && typeof value==='object')return Object.fromEntries(Object.keys(value).sort().filter(k=>!['at','created_at'].includes(k) && !(k==='id' && 'role' in value && 'text' in value)).map(k=>[k,normalize(value[k])]))
  return value
}
const digest=v=>createHash('sha256').update(JSON.stringify(normalize(v))).digest('hex')
const repo=new OfflineRepository(reference.cases,reference.limits)
assert.deepEqual(Object.values(reference.cases).map(catalogue),reference.catalogue)
for(const [i,trace] of reference.traces.entries()){
  let response=repo.create(trace.case_id),id=response.id
  assert.equal(digest({...response,id:'session'}),trace.initial,'initial '+i)
  for(const [j,step] of trace.steps.entries()){
    const request={action_id:step.action_id,text:step.text,expected_revision:response.revision,request_id:crypto.randomUUID()}
    response=repo.perform(id,request)
    if(digest({...response,id:'session'})!==step.expected){
      writeFileSync('qa/offline-parity-failure.json',JSON.stringify({i,j,path:trace.steps.slice(0,j+1),response},null,2))
      throw new Error('Engine mismatch at trace '+i+' step '+j+'; see qa/offline-parity-failure.json')
    }
    assert.deepEqual(repo.perform(id,request),response,'duplicate request must not advance state')
    assert.throws(()=>repo.perform(id,{...request,text:'changed'}),e=>e.status===409)
  }
  repo.discard(id);assert.throws(()=>repo.get(id),e=>e.status===404)
}
const report={trace_count:reference.trace_count,transitions:reference.transitions,coverage:reference.coverage,scores:reference.scores,
  comparison:'Every step compares dialogue, actions, tools, scene/day/clock, scores/reasons/consequences and clues; ignores random message IDs and creation timestamps only.',passed:true}
writeFileSync('qa/offline-parity-results.json',JSON.stringify(report,null,2))
console.log(JSON.stringify(report))
