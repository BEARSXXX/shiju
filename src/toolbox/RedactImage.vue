<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef } from 'vue'
import jsQR from 'jsqr'
import { api } from '@runtime'
import { downloadBlob, readImage } from './localFiles'
interface Point { x:number; y:number }
interface Box { x:number; y:number; width:number; height:number }
// 自动识别的一处结果。type 是类型代号（和后端 sensitive_text.KINDS 对应，二维码由前端识别）
interface Found { type:string; kind:string; preview:string; box:Box }
// 一处要涂黑的区域。label 画在框上，导出时不画
interface Mask extends Box { label:string; foundIndex:number|null }
// 撤销/重做保存的状态：手动框、开着的类型、被单独取消的自动结果
interface EditState { manual:Box[]; enabled:string[]; dismissed:number[] }

// 类型开关，按这个顺序显示。long_number 默认关闭：订单号这类通常不算隐私，需要时再打开
const TYPES=[
  {type:'phone',name:'电话号码'},{type:'id_card',name:'身份证号'},{type:'bank_card',name:'银行卡号'},
  {type:'address',name:'地址'},{type:'code',name:'验证码'},{type:'qrcode',name:'二维码'},
  {type:'account',name:'姓名与账号'},{type:'long_number',name:'订单号等长数字'}
]
const DEFAULT_ENABLED=TYPES.map(t=>t.type).filter(type=>type!=='long_number')

const original=shallowRef<HTMLImageElement|null>(null)
const board=ref<HTMLCanvasElement|null>(null)
const viewport=ref<HTMLElement|null>(null)
const picker=ref<HTMLInputElement|null>(null)
const label=ref(''), status=ref('')
const zoom=ref(1), fitScale=ref(1), saving=ref(false), loading=ref(false)
const found=ref<Found[]>([]), detected=ref(false), detecting=ref(false)
const manual=ref<Box[]>([]), enabled=ref<string[]>([...DEFAULT_ENABLED]), dismissed=ref<number[]>([])
const past=ref<EditState[]>([]), future=ref<EditState[]>([])
const start=ref<Point|null>(null), draft=ref<Box|null>(null)
let fileDataUrl=''
let observer:ResizeObserver|undefined
let loadId=0
let pointer:number|null=null

// 最终要涂黑的所有区域：开着的类型里、没被单独取消的自动结果 + 手动框
const masks=computed<Mask[]>(()=>{
  const auto=found.value
    .map((item,i)=>({...item.box,label:item.kind,foundIndex:i}))
    .filter(mask=>enabled.value.includes(found.value[mask.foundIndex].type) && !dismissed.value.includes(mask.foundIndex))
  const hand=manual.value.map(box=>({...box,label:'手动',foundIndex:null}))
  return [...auto,...hand]
})
const countOf=(type:string)=>found.value.filter(item=>item.type===type).length
const ready=computed(()=>!!original.value && masks.value.length>0 && !start.value && !saving.value && !loading.value)
const scale=computed(()=>fitScale.value*zoom.value)

function fit() {
  const photo=original.value
  if (photo && viewport.value) fitScale.value=Math.min(1,(viewport.value.clientWidth-2)/photo.naturalWidth,window.innerHeight*.65/photo.naturalHeight)
}
onMounted(()=>{ observer=new ResizeObserver(fit); if (viewport.value) observer.observe(viewport.value) })
onActivated(()=>{ void nextTick(fit) })
onDeactivated(cancel)
onBeforeUnmount(()=>{ loadId++; observer?.disconnect() })

// ---------- 撤销 / 重做 ----------
function snapshot():EditState { return {manual:manual.value.map(b=>({...b})),enabled:[...enabled.value],dismissed:[...dismissed.value]} }
function restore(state:EditState) { manual.value=state.manual; enabled.value=state.enabled; dismissed.value=state.dismissed; status.value=''; paint() }
// 所有改动都经过这里：先存一份旧状态，再改
function edit(apply:()=>void) { past.value.push(snapshot()); future.value=[]; apply(); status.value=''; paint() }
function undo() { const previous=past.value.pop(); if (previous) { future.value.push(snapshot()); restore(previous) } }
function redo() { const next=future.value.pop(); if (next) { past.value.push(snapshot()); restore(next) } }

function cancel() { pointer=null; start.value=null; draft.value=null; paint() }
function reset() {
  loadId++; cancel(); original.value=null; label.value=''; status.value=''; zoom.value=1; loading.value=false; saving.value=false
  found.value=[]; detected.value=false; detecting.value=false; fileDataUrl=''
  manual.value=[]; dismissed.value=[]; past.value=[]; future.value=[]
}
// 「换一张图」按钮：除了 reset，还要清掉选择框里的文件名（打开新图片时 reset 不能清，否则文件名刚选上就没了）
function resetAll() { reset(); if (picker.value) picker.value.value='' }

// ---------- 画布 ----------
function fillMasks(ctx:CanvasRenderingContext2D, list:Box[]) {
  ctx.fillStyle='#191e24'
  for (const box of list) ctx.fillRect(box.x,box.y,box.width,box.height)
}
function paint() {
  const canvas=board.value, photo=original.value
  const ctx=canvas?.getContext('2d')
  if (!canvas || !ctx || !photo) return
  ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(photo,0,0)
  fillMasks(ctx,[...masks.value,...(draft.value?[draft.value]:[])])
  // 编辑时在黑框上写类型名，方便核对；导出的副本里没有这些字
  ctx.fillStyle='#ffffff'; ctx.textBaseline='middle'
  for (const mask of masks.value) {
    const size=Math.max(10,Math.min(mask.height*.6,28))
    ctx.font=`${size}px sans-serif`
    if (ctx.measureText(mask.label).width<mask.width-4) ctx.fillText(mask.label,mask.x+4,mask.y+mask.height/2)
  }
}

// ---------- 读图 ----------
async function open(event:Event) {
  const file=(event.target as HTMLInputElement).files?.[0]
  if (file) await openFile(file)   // 不清空选择框，让它继续显示文件名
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
    fileDataUrl=await readAsDataUrl(file)
    await nextTick()
    if (current!==loadId) return
    fit(); paint()
    status.value=''
  } catch(e) {
    if (current!==loadId) return
    if (picker.value) picker.value.value=''   // 读取失败就清掉文件名，免得看起来像选好了
    status.value=e instanceof Error && e.name!=='EncodingError'?e.message:'图片无法读取。'
  }
  finally { if (current===loadId) loading.value=false }
}
function readAsDataUrl(file:File) {
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(new Error('图片读取失败，请重新选择。'))
    reader.readAsDataURL(file)
  })
}

// ---------- 自动识别 ----------
// 二维码在前端找：jsQR 返回码的四个角，取外接矩形再往外扩一点
function findQrCode(photo:HTMLImageElement):Found|null {
  const canvas=document.createElement('canvas')
  canvas.width=photo.naturalWidth; canvas.height=photo.naturalHeight
  const ctx=canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(photo,0,0)
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height)
  const code=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'})
  if (!code) return null
  const corners=[code.location.topLeftCorner,code.location.topRightCorner,code.location.bottomLeftCorner,code.location.bottomRightCorner]
  const xs=corners.map(p=>p.x), ys=corners.map(p=>p.y)
  const pad=(Math.max(...xs)-Math.min(...xs))*.08
  const x=Math.max(0,Math.floor(Math.min(...xs)-pad)), y=Math.max(0,Math.floor(Math.min(...ys)-pad))
  const right=Math.min(canvas.width,Math.ceil(Math.max(...xs)+pad)), bottom=Math.min(canvas.height,Math.ceil(Math.max(...ys)+pad))
  return {type:'qrcode',kind:'二维码',preview:'二维码',box:{x,y,width:right-x,height:bottom-y}}
}
async function detect() {
  const photo=original.value
  if (!fileDataUrl || !photo || detecting.value) return
  const current=loadId
  detecting.value=true; status.value='正在本机识别文字…'
  try {
    const qr=findQrCode(photo)
    const result=await api<{items:{type:string;kind:string;preview:string;box:number[]}[]}>('/tools/sensitive-text','POST',{image:fileDataUrl},60000)
    if (current!==loadId) return
    const items=result.items.map(item=>({type:item.type,kind:item.kind,preview:item.preview,box:{x:item.box[0],y:item.box[1],width:item.box[2],height:item.box[3]}}))
    found.value=qr?[...items,qr]:items
    dismissed.value=[]
    detected.value=true
    const shown=masks.value.filter(mask=>mask.foundIndex!==null).length
    status.value=found.value.length?`找到 ${found.value.length} 处，已遮挡 ${shown} 处。可用上面的开关按类型调整，点图上的黑框可单独取消。`:'没有找到手机号、证件号这类信息，可以手动框选。'
  } catch(e) {
    if (current===loadId) status.value=e instanceof Error?e.message:'识别没有完成，请手动框选。'
  } finally {
    if (current===loadId) { detecting.value=false; paint() }
  }
}
function toggleType(type:string) {
  edit(()=>{ enabled.value=enabled.value.includes(type)?enabled.value.filter(t=>t!==type):[...enabled.value,type] })
}
// 清除全部：去掉手动框，并把所有自动结果标为单独取消（类型开关不动，撤销一次可恢复）
function clearAll() {
  edit(()=>{ manual.value=[]; dismissed.value=found.value.map((_,i)=>i) })
}
function toggleFound(index:number) {
  edit(()=>{ dismissed.value=dismissed.value.includes(index)?dismissed.value.filter(i=>i!==index):[...dismissed.value,index] })
}

// ---------- 手动框选；点一下已有的黑框则取消它 ----------
function point(e:PointerEvent):Point {
  const c=board.value!, rect=c.getBoundingClientRect()
  return {x:Math.round(Math.max(0,Math.min(c.width,(e.clientX-rect.left)*c.width/rect.width))),y:Math.round(Math.max(0,Math.min(c.height,(e.clientY-rect.top)*c.height/rect.height)))}
}
function begin(e:PointerEvent) {
  if (pointer!==null || e.button!==0 || saving.value) return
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
function removeAt(p:Point) {
  // 从最上层（最后画的）往下找，点中哪个就取消哪个
  const hit=[...masks.value].reverse().find(m=>p.x>=m.x && p.x<=m.x+m.width && p.y>=m.y && p.y<=m.y+m.height)
  if (!hit) return
  if (hit.foundIndex!==null) toggleFound(hit.foundIndex)
  else edit(()=>{ manual.value=manual.value.filter(b=>!(b.x===hit.x && b.y===hit.y && b.width===hit.width && b.height===hit.height)) })
}
function finish(e:PointerEvent,commit:boolean) {
  if (pointer!==e.pointerId) return
  const from=start.value
  if (commit) update(e)
  const box=draft.value
  pointer=null; start.value=null; draft.value=null
  if (commit && box && box.width>=3 && box.height>=3) edit(()=>{ manual.value=[...manual.value,{...box}] })
  else if (commit && from) removeAt(from)   // 几乎没拖动，当作点击
  paint()
}

// ---------- 导出 ----------
function save() {
  if (!ready.value || !original.value) return
  const current=loadId
  saving.value=true; status.value='正在生成遮挡副本…'
  // 在原分辨率的新画布上重新画一遍再导出：不带框上的类型名，也不带原图的 EXIF 信息
  try {
    const canvas=document.createElement('canvas'), photo=original.value
    canvas.width=photo.naturalWidth; canvas.height=photo.naturalHeight
    const ctx=canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(photo,0,0)
    fillMasks(ctx,masks.value)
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
  <div class="tool-actions"><label>选择原图<input ref="picker" type="file" accept="image/png,image/jpeg,image/webp" @change="open"></label><button v-if="original" @click="resetAll">换一张图</button></div>
  <p v-if="!original" class="tool-sources">也可以拖入或粘贴图片。识别在本机进行，截图不会发出去。</p>

  <fieldset class="type-switches" :disabled="saving"><legend>要遮挡的信息</legend>
    <label v-for="t in TYPES" :key="t.type"><input type="checkbox" :checked="enabled.includes(t.type)" @change="toggleType(t.type)">{{t.name}}<small v-if="detected">{{countOf(t.type)}}</small></label>
  </fieldset>

  <template v-if="original">
    <div class="tool-actions"><button class="tool-primary" :disabled="detecting || loading || saving || detected" @click="detect">{{detecting?'识别中…':detected?'已识别':'自动识别'}}</button><span class="tool-sources">头像和没写标签的姓名识别不到，请在图上拖框补上</span></div>
  </template>

  <div ref="viewport" class="image-viewport" tabindex="0" aria-label="图片编辑区域，可滚动查看">
    <canvas v-if="original" class="mask-board" ref="board" :style="{width:original.naturalWidth*scale+'px',height:original.naturalHeight*scale+'px'}" :width="original.naturalWidth" :height="original.naturalHeight" :aria-label="'待遮挡图片 '+label" @pointerdown="begin" @pointermove="update" @pointerup="finish($event,true)" @pointercancel="finish($event,false)" @lostpointercapture="finish($event,false)"></canvas>
  </div>

  <template v-if="original">
    <div class="tool-actions"><button :disabled="!past.length || !!start || saving" @click="undo">撤销</button><button :disabled="!future.length || !!start || saving" @click="redo">重做</button><button :disabled="!masks.length || !!start || saving" @click="clearAll">清除全部遮挡</button><button class="tool-primary" :disabled="!ready" @click="save">导出遮挡副本</button><span>已遮挡 {{masks.length}} 处</span></div>
    <details v-if="found.length" class="mask-more"><summary>识别明细（{{found.length}} 处）</summary>
      <label v-for="(item,i) in found" :key="i"><input type="checkbox" :checked="enabled.includes(item.type) && !dismissed.includes(i)" :disabled="!enabled.includes(item.type) || saving" @change="toggleFound(i)">{{item.kind}}：{{item.preview}}</label>
    </details>
    <details class="mask-more"><summary>缩放</summary>
      <div class="tool-actions"><button :disabled="zoom<=.25 || !!start" @click="zoom=Math.max(.25,zoom/1.25)">缩小</button><span>{{Math.round(scale*100)}}%</span><button :disabled="zoom>=8 || !!start" @click="zoom=Math.min(8,zoom*1.25)">放大</button><button :disabled="!!start" @click="zoom=1; fit()">适应窗口</button></div>
    </details>
  </template>
  <p v-if="status" role="status">{{status}}</p>
</section></template>
<style scoped>
.image-viewport { overflow:auto; max-height:70vh; max-width:100%; margin:14px 0; padding:1px; }
.mask-board { max-width:none; max-height:none; margin:0; cursor:crosshair; }
.type-switches { border:0; padding:0; margin:12px 0; display:flex; flex-wrap:wrap; gap:8px; }
.type-switches legend { font-weight:600; margin-bottom:6px; }
.type-switches label { display:flex; align-items:center; gap:4px; font-weight:400; padding:4px 10px; border:1px solid #c8d2d8; border-radius:999px; }
.type-switches small { color:#526775; }
.mask-more { margin-top:10px; }
.mask-more summary { cursor:pointer; }
.mask-more > label { display:flex; align-items:center; font-weight:400; }
</style>
