<script setup lang="ts">
import { computed, nextTick, ref, shallowRef } from 'vue'
import { api } from '@runtime'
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
// 自动识别：后端本机 OCR 找到的敏感信息，勾选的会被涂黑
interface Found { kind:string; preview:string; box:number[]; on:boolean }
const found=ref<Found[]>([])
const detectStatus=ref('')
const detecting=ref(false)
let fileDataUrl=''
let loadId=0
let pointer:number|null=null
const ready=computed(()=>original.value && (boxes.value.length>0 || found.value.some(item=>item.on)) && !start.value)
function paint() {
  const canvas=board.value, photo=original.value
  const ctx=canvas?.getContext('2d')
  if (!canvas || !ctx || !photo) return
  ctx.drawImage(photo,0,0)
  ctx.fillStyle='#191e24'
  for (const box of [...boxes.value,...(draft.value?[draft.value]:[])]) ctx.fillRect(box.x,box.y,box.width,box.height)
  for (const item of found.value) if (item.on) ctx.fillRect(item.box[0],item.box[1],item.box[2],item.box[3])
}
async function open(event:Event) {
  const picker=event.target as HTMLInputElement
  const file=picker.files?.[0]
  if (!file) return
  const current=++loadId
  original.value=null; boxes.value=[]; draft.value=null; start.value=null; pointer=null; status.value=''
  found.value=[]; detectStatus.value=''; detecting.value=false; fileDataUrl=''
  try {
    const img=await readImage(file)
    if (current!==loadId) return
    original.value=img
    label.value=file.name
    fileDataUrl=await readAsDataUrl(file)
    await nextTick()
    paint()
  } catch(e) {
    if (current!==loadId) return
    picker.value=''   // 读取失败就清掉文件名，免得看起来像选好了
    status.value=e instanceof Error && e.name!=='EncodingError'?e.message:'图片无法读取。'
  }
}
function point(e:PointerEvent):Point {
  const c=board.value!, rect=c.getBoundingClientRect()
  return {x:Math.round(Math.max(0,Math.min(c.width,(e.clientX-rect.left)*c.width/rect.width))),y:Math.round(Math.max(0,Math.min(c.height,(e.clientY-rect.top)*c.height/rect.height)))}
}
function begin(e:PointerEvent) {
  if (pointer!==null || e.button!==0) return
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
    if (draft.value && draft.value.width>=2 && draft.value.height>=2) boxes.value.push(draft.value)
  }
  pointer=null; start.value=null; draft.value=null
  paint()
}
function readAsDataUrl(file:File) {
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(new Error('图片读取失败，请重新选择。'))
    reader.readAsDataURL(file)
  })
}
async function detect() {
  if (!fileDataUrl || detecting.value) return
  const current=loadId
  detecting.value=true
  detectStatus.value='正在本机识别文字…'
  try {
    const result=await api<{items:Omit<Found,'on'>[]}>('/tools/sensitive-text','POST',{image:fileDataUrl},60000)
    if (current!==loadId) return
    found.value=result.items.map(item=>({...item,on:true}))
    detectStatus.value=result.items.length?`找到 ${result.items.length} 处，已全部遮挡。取消勾选可以恢复显示。`:'没有找到手机号、证件号这类信息，可以手动框选。'
    paint()
  } catch(e) {
    if (current===loadId) detectStatus.value=e instanceof Error?e.message:'识别没有完成，请手动框选。'
  } finally {
    if (current===loadId) detecting.value=false
  }
}
function undo() { boxes.value.pop(); status.value=''; paint() }
function save() {
  if (!ready.value || !board.value) return
  board.value.toBlob(blob=>{
    if (blob) { downloadBlob(blob,'已遮挡的截图.png'); status.value='已生成遮挡副本。' }
    else status.value='生成失败，请缩小图片再试。'
  },'image/png')
}
</script>
<template><section class="tool-panel"><h2>截图隐私处理</h2>
  <label>选择原图<input type="file" accept="image/png,image/jpeg,image/webp" @change="open"></label>
  <template v-if="original">
    <p>可以先自动识别手机号、证件号等信息，再在图片上拖出方框，补上头像、二维码等没识别到的地方。</p>
    <canvas class="mask-board" ref="board" :width="original.naturalWidth" :height="original.naturalHeight" :aria-label="'待遮挡图片 '+label" @pointerdown="begin" @pointermove="update" @pointerup="finish($event,true)" @pointercancel="finish($event,false)" @lostpointercapture="finish($event,false)"></canvas>
    <div class="tool-actions"><button :disabled="detecting" @click="detect">{{ detecting ? '识别中…' : '自动识别敏感信息' }}</button><span class="tool-sources">在本机识别文字，截图不会发出去</span></div>
    <p v-if="detectStatus" aria-live="polite">{{detectStatus}}</p>
    <div v-if="found.length" class="check-grid"><label v-for="(item,i) in found" :key="i"><input type="checkbox" v-model="item.on" @change="paint">{{item.kind}}：{{item.preview}}</label></div>
    <div class="tool-actions"><button :disabled="!boxes.length || !!start" @click="undo">撤销上次遮挡</button><button class="tool-primary" :disabled="!ready" @click="save">导出遮挡副本</button><span>已遮挡 {{boxes.length + found.filter(item=>item.on).length}} 处</span></div>
  </template><p v-if="status" role="status">{{status}}</p>
</section></template>
