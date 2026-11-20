<script setup lang="ts">
import { computed, ref } from 'vue'
import { strToU8, zipSync } from 'fflate'
import { downloadBlob } from './localFiles'
const situations = [
  {id:'message', name:'只收到消息或来电', step:'保留原消息和联系方式，从独立渠道核实对方身份。'},
  {id:'code', name:'透露过密码或验证码', step:'从相应平台的官方应用联系账户安全客服，核查登录记录和交易，并修改已泄露的密码。'},
  {id:'share', name:'开启过屏幕共享', step:'结束屏幕共享和远程会话，再通过可信设备检查相关账户。'},
  {id:'payment', name:'已经转账或发生扣款', step:'在中国大陆请立即拨打 110 报警，同时联系开户银行或支付平台的官方客服说明交易，申请紧急处置。保留转账回执和原始聊天记录。'}
]
const selected=ref<string[]>([])
const steps=computed(()=>situations.filter(s=>selected.value.includes(s.id)).reverse())
interface Entry { id:number; time:string; what:string; amount:number | ''; files:File[] }
let nextId=0
function blank():Entry { return {id:++nextId,time:'',what:'',amount:'',files:[]} }
const entries=ref<Entry[]>([blank()])
const status=ref(''), exporting=ref(false)
function addFiles(entry:Entry,event:Event) {
  const picker=event.target as HTMLInputElement
  const incoming=Array.from(picker.files||[]); picker.value=''
  const total=entries.value.flatMap(e=>e.files).concat(incoming).reduce((sum,f)=>sum+f.size,0)
  if (total>32*1024*1024) { status.value='附件合计上限为 32 MB，本次所选文件没有加入。'; return }
  entry.files.push(...incoming); status.value=''
}
const used=computed(()=>entries.value.filter(e=>e.what.trim()||e.time||e.amount!==''||e.files.length))
async function exportNotes() {
  if (exporting.value || !used.value.length) return
  exporting.value=true; status.value=''
  try {
    // Blank times follow dated events; ties keep entry order.
    const ordered=[...used.value].sort((a,b)=>{
      if (a.time === b.time) return a.id-b.id
      if (!a.time) return 1
      if (!b.time) return -1
      return a.time.localeCompare(b.time)
    })
    const lines=['事件经过（本人整理）','已选情况：'+(situations.filter(s=>selected.value.includes(s.id)).map(s=>s.name).join('、')||'未填写'),'']
    const files:Record<string,Uint8Array>={}
    for (const [i,e] of ordered.entries()) {
      lines.push((i+1)+'. '+(e.time.replace('T',' ')||'时间待补充'), e.what.trim()||'经过待补充')
      if (e.amount !== '') lines.push('涉及金额：'+e.amount.toFixed(2)+' 元')
      for (const [j,f] of e.files.entries()) {
        const name='凭证/'+(i+1)+'-'+(j+1)+'_'+f.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(-120)
        lines.push('附件：'+name)
        files[name]=new Uint8Array(await f.arrayBuffer())
      }
      lines.push('')
    }
    files['事件经过.txt']=strToU8('\uFEFF'+lines.join('\r\n'))
    const bytes=zipSync(files,{level:0})
    downloadBlob(new Blob([new Uint8Array(bytes).buffer],{type:'application/zip'}),'识局-事件材料.zip')
    status.value='已生成材料包，请保存到自己的设备。'
  } catch { status.value='导出失败，请确认附件仍可读取后重试。' }
  finally { exporting.value=false }
}
</script>
<template><section class="tool-panel"><h2>受骗应急与材料整理</h2>
  <p class="urgent"><strong>中国大陆已发生财产损失？</strong> 立即拨打 110，联系银行或支付平台官方客服。材料可以稍后整理。</p>
  <fieldset :disabled="exporting"><legend>已经发生了哪些事？可多选</legend><div class="check-grid"><label v-for="s in situations" :key="s.id"><input type="checkbox" :value="s.id" v-model="selected">{{s.name}}</label></div></fieldset>
  <ol v-if="steps.length" class="tool-result" aria-live="polite"><li v-for="s in steps" :key="s.id">{{s.step}}</li></ol>
  <p class="tool-sources">处置指引参考 <a href="https://gaj.ankang.gov.cn/Content-2705404.html" target="_blank" rel="noopener noreferrer">公安机关提醒 ↗</a> · <a href="https://www.ningguo.gov.cn/OpennessContent/show/3585626.html" target="_blank" rel="noopener noreferrer">应急处置说明 ↗</a></p>
  <h3>整理事件经过</h3><p>按事件添加时间和原始凭证。导出包包含原始附件，供本人留存或向警方提供。请勿填写密码、验证码。</p>
  <form @submit.prevent="exportNotes"><fieldset class="entry-fields" :disabled="exporting"><article v-for="(entry,i) in entries" :key="entry.id" class="record">
    <div class="record-head"><h4>事件 {{i+1}}</h4><button v-if="entries.length>1" type="button" @click="entries.splice(i,1)">移除这条</button></div>
    <div class="two-fields"><label>发生时间<input v-model="entry.time" type="datetime-local"></label><label>涉及金额（元，可选）<input v-model="entry.amount" inputmode="decimal" type="number" min="0" step="0.01"></label></div>
    <label>事情经过<textarea v-model="entry.what" rows="2" maxlength="4000" placeholder="例如，哪笔交易出现异常，你随后联系了谁。"></textarea></label>
    <label>添加凭证<input type="file" multiple @change="addFiles(entry,$event)"></label>
    <ul class="file-list" v-if="entry.files.length"><li v-for="(file,j) in entry.files" :key="j">{{file.name}} <button type="button" @click="entry.files.splice(j,1)" :aria-label="'移除附件 '+file.name">移除</button></li></ul>
  </article><div class="tool-actions"><button type="button" @click="entries.push(blank())">添加一条事件</button><button type="submit" class="tool-primary" :disabled="!used.length">导出材料包</button></div></fieldset></form>
  <p v-if="status" role="status">{{status}}</p>
</section></template>
