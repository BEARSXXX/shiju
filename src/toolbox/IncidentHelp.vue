<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { strToU8, zipSync } from 'fflate'
import { downloadBlob } from './localFiles'
import { situations, incidentTasks, incidentEvidence, amountCents, formatCents, safeAttachmentName } from './incidentRules'
import { incidentGuidance, incidentSources } from './incidentGuidance'
const stage=ref(1)
const selected=ref<string[]>([])
const steps=computed(()=>incidentTasks(selected.value))
const materials=computed(()=>incidentEvidence(selected.value))
const done=ref<Record<string,boolean>>({}), collected=ref<Record<string,boolean>>({})
watch([steps,materials],()=>{
  // Shared tasks retain state; tasks that disappear must be checked again if re-added.
  for (const id of Object.keys(done.value)) if (!steps.value.some(t=>t.id===id)) delete done.value[id]
  for (const id of Object.keys(collected.value)) if (!materials.value.some(t=>t.id===id)) delete collected.value[id]
},{flush:'sync'})
const completed=computed(()=>steps.value.filter(t=>done.value[t.id]).length)
interface Entry { id:number; time:string; what:string; amount:string; files:File[] }
let nextId=0
function blank():Entry { return {id:++nextId,time:'',what:'',amount:'',files:[]} }
const entries=ref<Entry[]>([blank()])
const status=ref(''), exporting=ref(false)
let alive=true
onBeforeUnmount(()=>{ alive=false })
function addFiles(entry:Entry,event:Event) {
  const picker=event.target as HTMLInputElement
  const incoming=Array.from(picker.files||[]); picker.value=''
  const total=entries.value.flatMap(e=>e.files).concat(incoming).reduce((sum,f)=>sum+f.size,0)
  if (total>32*1024*1024) { status.value='附件合计上限为 32 MB，本次所选文件没有加入。'; return }
  entry.files.push(...incoming); status.value=''
}
const used=computed(()=>entries.value.filter(e=>e.what.trim()||e.time||e.amount.trim()!==''||e.files.length))
const ordered=computed(()=>[...used.value].sort((a,b)=>a.time===b.time?a.id-b.id:!a.time?1:!b.time?-1:a.time.localeCompare(b.time)))
const invalidAmounts=computed(()=>used.value.some(e=>Number.isNaN(amountCents(e.amount))))
const total=computed(()=>used.value.reduce((sum,e)=>{ const n=amountCents(e.amount); return sum+(n!==null && Number.isFinite(n)?n:0) },0))
const invalidTotal=computed(()=>!Number.isSafeInteger(total.value))
const attachments=computed(()=>used.value.flatMap(e=>e.files))
const bytes=computed(()=>attachments.value.reduce((sum,f)=>sum+f.size,0))
const duplicates=computed(()=>{
  const seen=new Set<string>(), ids=new Set<number>()
  for (const e of used.value) {
    const key=JSON.stringify([e.time,e.what.trim(),amountCents(e.amount),e.files.map(f=>[f.name,f.size,f.lastModified])])
    if (seen.has(key)) ids.add(e.id)
    seen.add(key)
  }
  return ids
})
const canExport=computed(()=>!!(used.value.length || selected.value.length) && !invalidAmounts.value && !invalidTotal.value && !exporting.value)
async function exportNotes() {
  if (!canExport.value) return
  exporting.value=true; status.value=''
  try {
    const lines=['事件经过（本人整理）','已选情况：'+(situations.filter(s=>selected.value.includes(s.id)).map(s=>s.name).join('、')||'未填写'),'']
    const files:Record<string,Uint8Array>=Object.create(null)
    const taskLines=['应急处置记录（本人勾选，不代表处置已获确认）',lines[1],...steps.value.map(t=>`[${done.value[t.id]?'已完成':'待处理'}] ${t.phase}：${t.text}`)]
    const evidenceLines=['证据清单（本人整理）',...materials.value.map(t=>`[${collected.value[t.id]?'已收集':'待补充'}] ${t.text}`),'请勿在材料中填写密码或验证码。原始凭证可能包含敏感信息，请妥善保存。']
    for (const [i,e] of ordered.value.entries()) {
      lines.push((i+1)+'. '+(e.time.replace('T',' ')||'时间待补充'), e.what.trim()||'经过待补充')
      const cents=amountCents(e.amount)
      if (cents !== null) lines.push('涉及金额：'+formatCents(cents)+' 元')
      if (duplicates.value.has(e.id)) lines.push('提示：此条与其他事件疑似重复，请核实。')
      for (const [j,f] of e.files.entries()) {
        const name='凭证/'+(i+1)+'-'+(j+1)+'_'+safeAttachmentName(f.name)
        lines.push('附件：'+name)
        files[name]=new Uint8Array(await f.arrayBuffer())
      }
      lines.push('')
    }
    files['事件经过.txt']=strToU8('\uFEFF'+lines.join('\r\n'))
    files['应急处置记录.txt']=strToU8('\uFEFF'+taskLines.join('\r\n'))
    files['证据清单.txt']=strToU8('\uFEFF'+evidenceLines.join('\r\n'))
    if (!alive) return
    const bytes=zipSync(files,{level:0})
    downloadBlob(new Blob([new Uint8Array(bytes).buffer],{type:'application/zip'}),'识局-事件材料.zip')
    status.value='已生成材料包，可能包含敏感原始凭证，请妥善保存到自己的设备。'
  } catch { status.value='导出失败，请确认附件仍可读取后重试。' }
  finally { exporting.value=false }
}
</script>
<template><section class="tool-panel"><h2>受骗应急与材料整理</h2>
  <p class="urgent"><strong>中国大陆已发生财产损失？</strong> 立即拨打 110，联系银行或支付平台官方客服。材料可以稍后整理。</p>
  <nav class="incident-stages" aria-label="应急整理阶段"><button v-for="(name,i) in ['确认情况','应急处置','证据整理与导出']" :key="name" :aria-current="stage===i+1?'step':undefined" @click="stage=i+1">{{i+1}}. {{name}}</button></nav>
  <section v-show="stage===1" aria-label="确认情况">
    <fieldset :disabled="exporting"><legend>已经发生了哪些事？可多选</legend><div class="check-grid"><label v-for="s in situations" :key="s.id"><input type="checkbox" :value="s.id" v-model="selected">{{s.name}}</label></div></fieldset>
    <p class="hint">按实际发生的情况选择，可随时回来修改。无需完成全部任务才能整理证据。</p><button class="tool-primary" @click="stage=2">查看应急处置</button>
  </section>
  <section v-show="stage===2" aria-label="应急处置">
    <template v-if="steps.length"><p class="task-progress" aria-live="polite">处置任务：已完成 {{completed}} / {{steps.length}}</p><progress :value="completed" :max="steps.length" aria-label="应急任务完成进度"></progress>
      <ol class="tool-result"><li v-for="task in steps" :key="task.id" :data-task="task.id"><span class="phase">{{task.phase}}</span><label><input type="checkbox" v-model="done[task.id]" :aria-label="task.text" :disabled="exporting">{{incidentGuidance[task.id].title}}</label><p class="hint">{{incidentGuidance[task.id].reminder}}</p>
        <details><summary>怎么做<span class="sr-only">：{{incidentGuidance[task.id].title}}</span></summary><ol><li v-for="action in incidentGuidance[task.id].actions" :key="action">{{action}}</li></ol><p><strong>可信渠道：</strong>{{incidentGuidance[task.id].channel}}</p><p><strong>准备信息：</strong>{{incidentGuidance[task.id].prepare}}</p><p><strong>避免：</strong>{{incidentGuidance[task.id].avoid}}</p><p class="tool-sources">资料依据：<a v-for="source in incidentGuidance[task.id].sources" :key="source" :href="incidentSources[source].url" target="_blank" rel="noopener noreferrer">{{incidentSources[source].name}} ↗ </a></p></details>
      </li></ol><p class="hint">取消情况后，不再适用的任务会移除；重新选择时需重新确认。仍适用的任务保留完成状态。</p>
    </template><p v-else>选择已发生的情况，查看对应的处置任务与材料清单。</p>
    <button @click="stage=1">修改情况</button> <button class="tool-primary" @click="stage=3">整理证据与导出</button>
  </section>
  <section v-show="stage===3" aria-label="证据整理与导出">
  <h3>整理事件经过</h3><p>按事件添加时间和原始凭证。导出包包含原始附件，供本人留存或向警方提供。请勿填写密码、验证码。</p>
  <section v-if="materials.length" class="evidence"><h3>证据材料清单</h3><label v-for="item in materials" :key="item.id"><input type="checkbox" v-model="collected[item.id]" :disabled="exporting">{{item.text}}</label></section>
  <p class="incident-stats">事件 {{used.length}} 条 · 涉及金额合计 {{invalidTotal?'金额过大':formatCents(total)}} 元 · 附件 {{attachments.length}} 个（{{(bytes/1024/1024).toFixed(2)}} MB / 32 MB）</p>
  <p v-if="invalidAmounts || invalidTotal" role="alert">金额无效：请填写非负金额，最多两位小数、整数部分不超过 12 位；合计过大时请分包整理。无效金额未计入合计，修正后才能导出。</p>
  <p v-if="duplicates.size" role="alert">有 {{duplicates.size}} 条疑似重复事件，仍计入合计；请核实后移除多余记录。</p>
  <form @submit.prevent="exportNotes"><fieldset class="entry-fields" :disabled="exporting"><article v-for="(entry,i) in entries" :key="entry.id" class="record">
    <div class="record-head"><h4>事件 {{i+1}}</h4><button v-if="entries.length>1" type="button" @click="entries.splice(i,1)">移除这条</button></div>
    <div class="two-fields"><label>发生时间<input v-model="entry.time" type="datetime-local"></label><label>涉及金额（元，可选）<input v-model="entry.amount" inputmode="decimal" type="text" maxlength="32" :aria-invalid="Number.isNaN(amountCents(entry.amount))"></label></div>
    <label>事情经过<textarea v-model="entry.what" rows="2" maxlength="4000" placeholder="例如，哪笔交易出现异常，你随后联系了谁。"></textarea></label>
    <label>添加凭证<input type="file" multiple @change="addFiles(entry,$event)"></label>
    <p v-if="used.some(e=>e.id===entry.id) && (!entry.time || !entry.what.trim())" class="hint">待补充：{{!entry.time?'发生时间 ':''}}{{!entry.what.trim()?'事情经过':''}}。不影响先报警或导出已有材料。</p>
    <p v-if="duplicates.has(entry.id)" class="hint">此条疑似重复，请核实。</p>
    <ul class="file-list" v-if="entry.files.length"><li v-for="(file,j) in entry.files" :key="j">{{file.name}} <button type="button" @click="entry.files.splice(j,1)" :aria-label="'移除附件 '+file.name">移除</button></li></ul>
  </article><div class="tool-actions"><button type="button" @click="entries.push(blank())">添加一条事件</button><button type="submit" class="tool-primary" :disabled="!canExport">导出材料包</button></div></fieldset></form>
  <section v-if="ordered.length" class="timeline"><h3>事件时间线预览</h3><ol><li v-for="entry in ordered" :key="entry.id"><strong>{{entry.time.replace('T',' ') || '时间待补充'}}</strong><p>{{entry.what.trim() || '经过待补充'}}</p></li></ol></section>
  <p>材料包含未经修改的原始附件，可能包含敏感凭证，请妥善保存并仅向可信接收方提供。公开求助另用脱敏副本，报警取证保留原件。</p>
  </section>
  <p v-if="status" role="status">{{status}}</p>
</section></template>
<style scoped>
.incident-stages { display:flex; gap:8px; margin:20px 0; }
.incident-stages button { flex:1; padding:10px 6px; }
.incident-stages [aria-current] { background:#285465; color:white; }
.tool-result>li { padding:14px 0; border-bottom:1px solid #c5d2d6; }
.tool-result>li:last-child { border-bottom:0; }
.tool-result details { font-size:16px; }
.tool-result summary { cursor:pointer; font-weight:600; color:#285465; }
.tool-result details ol { padding-left:24px; }
.sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
@media(max-width:480px) { .incident-stages { gap:5px; } .incident-stages button { font-size:15px; } }

.tool-result label,.evidence label { display:flex; align-items:flex-start; gap:9px; font-weight:400; }
input[type=checkbox] { flex:none; margin-top:7px; }
.phase { font-size:14px; color:#68472d; font-weight:600; }
.hint { font-size:15px; color:#526775; }
.evidence,.incident-stats,.timeline { margin:20px 0; padding:14px; background:#f3f7f6; border-radius:8px; }
progress { width:100%; accent-color:#285465; }
.timeline p { white-space:pre-wrap; }
</style>
