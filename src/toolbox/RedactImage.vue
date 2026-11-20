<script setup lang="ts">
import { computed, nextTick, ref, shallowRef } from 'vue'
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
let loadId=0
let pointer:number|null=null
const ready=computed(()=>original.value && boxes.value.length>0 && !start.value)
function paint() {
  const canvas=board.value, photo=original.value
  const ctx=canvas?.getContext('2d')
  if (!canvas || !ctx || !photo) return
  ctx.drawImage(photo,0,0)
  ctx.fillStyle='#191e24'
  for (const box of [...boxes.value,...(draft.value?[draft.value]:[])]) ctx.fillRect(box.x,box.y,box.width,box.height)
}
async function open(event:Event) {
  const picker=event.target as HTMLInputElement
  const file=picker.files?.[0]
  picker.value=''
  if (!file) return
  const current=++loadId
  original.value=null; boxes.value=[]; draft.value=null; start.value=null; pointer=null; status.value=''
  try {
    const img=await readImage(file)
    if (current!==loadId) return
    original.value=img
    label.value=file.name
    await nextTick()
    paint()
  } catch(e) { if (current===loadId) status.value=e instanceof Error && e.name!=='EncodingError'?e.message:'图片无法读取。' }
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
    <p>在图片上拖出方框，盖住要隐藏的文字或二维码。可连续遮挡多处。</p>
    <canvas class="mask-board" ref="board" :width="original.naturalWidth" :height="original.naturalHeight" :aria-label="'待遮挡图片 '+label" @pointerdown="begin" @pointermove="update" @pointerup="finish($event,true)" @pointercancel="finish($event,false)" @lostpointercapture="finish($event,false)"></canvas>
    <div class="tool-actions"><button :disabled="!boxes.length || !!start" @click="undo">撤销上次遮挡</button><button class="tool-primary" :disabled="!ready" @click="save">导出遮挡副本</button><span>已遮挡 {{boxes.length}} 处</span></div>
  </template><p v-if="status" role="status">{{status}}</p>
</section></template>
