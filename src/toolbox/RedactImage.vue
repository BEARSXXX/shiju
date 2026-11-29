<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef } from 'vue'
import { downloadBlob, readImage } from './localFiles'
interface Point { x:number; y:number }
interface Box { x:number; y:number; width:number; height:number }
const original=shallowRef<HTMLImageElement|null>(null)
const board=ref<HTMLCanvasElement|null>(null)
const boxes=ref<Box[]>([])
const status=ref('')
const start=ref<Point|null>(null)
const draft=ref<Box|null>(null)
const label=ref('')
const viewport=ref<HTMLElement|null>(null)
const zoom=ref(1), fitScale=ref(1), previewing=ref(false), saving=ref(false), loading=ref(false)
const past=ref<Box[][]>([]), future=ref<Box[][]>([])
const checklist=['姓名、头像及个人账号','手机号码','身份证号码','银行卡和支付账户','家庭地址和工作地址','验证码','二维码及条形码','订单号和其他私人信息']
const checked=ref<string[]>([])
let observer:ResizeObserver|undefined
let loadId=0
let pointer:number|null=null
const ready=computed(()=>original.value && boxes.value.length>0 && !start.value && !saving.value && !loading.value)
const scale=computed(()=>fitScale.value*zoom.value)
function fit() {
  const photo=original.value
  if (photo && viewport.value) fitScale.value=Math.min(1,(viewport.value.clientWidth-2)/photo.naturalWidth,window.innerHeight*.65/photo.naturalHeight)
}
onMounted(()=>{ observer=new ResizeObserver(fit); if (viewport.value) observer.observe(viewport.value) })
onActivated(()=>{ void nextTick(fit) })
onDeactivated(cancel)
onBeforeUnmount(()=>{ loadId++; observer?.disconnect() })
function cancel() { pointer=null; start.value=null; draft.value=null; paint() }
function change(next:Box[]) { past.value.push(boxes.value.map(b=>({...b}))); boxes.value=next; future.value=[]; status.value=''; paint() }
function reset() {
  loadId++; cancel(); original.value=null; boxes.value=[]; past.value=[]; future.value=[]; label.value=''; status.value=''; zoom.value=1; previewing.value=false; checked.value=[]; loading.value=false; saving.value=false
}
function paint() {
  const canvas=board.value, photo=original.value
  const ctx=canvas?.getContext('2d')
  if (!canvas || !ctx || !photo) return
  ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(photo,0,0)
  ctx.fillStyle='#191e24'
  for (const box of [...boxes.value,...(draft.value?[draft.value]:[])]) ctx.fillRect(box.x,box.y,box.width,box.height)
}
async function open(event:Event) {
  const picker=event.target as HTMLInputElement
  const file=picker.files?.[0]
  picker.value=''
  if (!file) return
  await openFile(file)
}
function drop(event:DragEvent) { const file=event.dataTransfer?.files[0]; if (file) void openFile(file) }
function paste(event:ClipboardEvent) { const file=event.clipboardData?.files[0]; if (file) { event.preventDefault(); void openFile(file) } }
async function openFile(file:File) {
  reset()
  const current=loadId
  loading.value=true; status.value='正在读取图片…'
  try {
    const img=await readImage(file)
    if (current!==loadId) return
    original.value=img
    label.value=file.name
    await nextTick()
    if (current!==loadId) return
    fit()
    paint()
    status.value=''
  } catch(e) { if (current===loadId) status.value=e instanceof Error && e.name!=='EncodingError'?e.message:'图片无法读取。' }
  finally { if (current===loadId) loading.value=false }
}
function point(e:PointerEvent):Point {
  const c=board.value!, rect=c.getBoundingClientRect()
  return {x:Math.round(Math.max(0,Math.min(c.width,(e.clientX-rect.left)*c.width/rect.width))),y:Math.round(Math.max(0,Math.min(c.height,(e.clientY-rect.top)*c.height/rect.height)))}
}
function begin(e:PointerEvent) {
  if (pointer!==null || e.button!==0 || previewing.value || saving.value) return
  board.value?.setPointerCapture(e.pointerId)
  pointer=e.pointerId
  start.value=point(e); status.value=''
}
function update(e:PointerEvent) {
  if (!start.value || pointer!==e.pointerId) return
  const a=start.value,b=point(e)
  draft.value={x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)}
  paint()
}
function finish(e:PointerEvent,commit:boolean) {
  if (pointer!==e.pointerId) return
  if (commit) {
    update(e)
    if (draft.value && draft.value.width>=2 && draft.value.height>=2) change([...boxes.value,{...draft.value}])
  }
  pointer=null; start.value=null; draft.value=null
  paint()
}
function undo() { const previous=past.value.pop(); if (!previous) return; future.value.push(boxes.value); boxes.value=previous; status.value=''; paint() }
function redo() { const next=future.value.pop(); if (!next) return; past.value.push(boxes.value); boxes.value=next; status.value=''; paint() }
function save() {
  if (!ready.value || !original.value) return
  const current=loadId
  saving.value=true; status.value='正在生成遮挡副本…'
  // Flatten an immutable snapshot at original resolution; never export a CSS overlay.
  try {
    const canvas=document.createElement('canvas'), photo=original.value
    canvas.width=photo.naturalWidth; canvas.height=photo.naturalHeight
    const ctx=canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(photo,0,0); ctx.fillStyle='#191e24'
    for (const box of boxes.value) ctx.fillRect(box.x,box.y,box.width,box.height)
    canvas.toBlob(blob=>{
      if (current!==loadId) return
      saving.value=false
      if (blob) { downloadBlob(blob,'已遮挡的截图.png'); status.value='已生成遮挡副本。' }
      else status.value='生成失败，请缩小图片再试。'
    },'image/png')
  } catch { saving.value=false; status.value='生成失败，请缩小图片再试。' }
}
</script>
<template><section class="tool-panel" @dragover.prevent @drop.prevent="drop" @paste="paste"><h2>截图隐私处理</h2>
  <label>选择原图<input type="file" accept="image/png,image/jpeg,image/webp" @change="open"></label>
  <p>可拖入或粘贴图片。支持 PNG、JPG、WebP，上限 16 MB、2400 万像素。</p>
  <button :disabled="!original && !loading" @click="reset">重置图片</button>
  <template v-if="original">
    <p>在图片上拖出方框，盖住要隐藏的文字或二维码。可连续遮挡多处。</p>
    <div class="tool-actions"><button :disabled="zoom<=.25 || !!start" @click="zoom=Math.max(.25,zoom/1.25)">缩小</button><span>显示 {{Math.round(scale*100)}}%</span><button :disabled="zoom>=8 || !!start" @click="zoom=Math.min(8,zoom*1.25)">放大</button><button :disabled="!!start" @click="zoom=1; fit()">适应窗口</button><button :disabled="!boxes.length || !!start" :aria-pressed="previewing" @click="previewing=!previewing">{{previewing?'继续编辑':'查看最终遮挡效果'}}</button></div>
    <p v-if="previewing">最终效果预览，遮挡已写入画布。确认敏感区域均被完整覆盖后导出。</p>
  </template>
  <div ref="viewport" class="image-viewport" tabindex="0" aria-label="图片编辑区域，可滚动查看">
    <canvas v-if="original" class="mask-board" ref="board" :style="{width:original.naturalWidth*scale+'px',height:original.naturalHeight*scale+'px'}" :width="original.naturalWidth" :height="original.naturalHeight" :aria-label="'待遮挡图片 '+label" @pointerdown="begin" @pointermove="update" @pointerup="finish($event,true)" @pointercancel="finish($event,false)" @lostpointercapture="finish($event,false)"></canvas>
  </div>
  <template v-if="original">
    <div class="tool-actions"><button :disabled="!past.length || !!start || saving" @click="undo">撤销上次遮挡</button><button :disabled="!future.length || !!start || saving" @click="redo">重做遮挡</button><button :disabled="!boxes.length || !!start || saving" @click="change([])">清除全部遮挡</button><button class="tool-primary" :disabled="!ready" @click="save">导出遮挡副本</button><span>已遮挡 {{boxes.length}} 处</span></div>
    <ul class="region-list"><li v-for="(box,i) in boxes" :key="i">区域 {{i+1}}：{{box.x}}, {{box.y}} · {{box.width}} × {{box.height}} 像素 <button :disabled="!!start || saving" :aria-label="'删除遮挡区域 '+(i+1)" @click="change(boxes.filter((_,index)=>index!==i))">删除</button></li></ul>
    <h3>导出前人工检查</h3><p>这是辅助人工检查清单，不是自动识别结果。请逐项查看图片。</p>
    <div class="privacy-checks"><label v-for="item in checklist" :key="item"><input type="checkbox" v-model="checked" :value="item">{{item}}</label></div>
    <p>导出 PNG 副本保留原始分辨率，不覆盖原文件；副本中的遮挡不可移除。</p>
  </template><p v-if="status" role="status">{{status}}</p>
</section></template>
<style scoped>
.image-viewport { overflow:auto; max-height:70vh; max-width:100%; margin:14px 0; padding:1px; }
.mask-board { max-width:none; max-height:none; margin:0; }
.privacy-checks { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:4px 14px; }
.privacy-checks label { display:flex; align-items:center; font-weight:400; }
.region-list { padding-left:22px; max-height:220px; overflow:auto; }
@media(max-width:600px) { .privacy-checks { grid-template-columns:1fr; } }
</style>
