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
// 撤销/重做保存的状态：识别结果、勾选的类型、类型里被单独取消的条目、手动框
interface EditState { found:Found[]; enabled:string[]; dismissed:number[]; manual:Box[] }

// 识别明细按这个顺序分组
const TYPE_ORDER=['phone','id_card','bank_card','address','code','qrcode','account','long_number']
// 这些类型识别出来后默认不勾：订单号这类通常不算隐私，需要时再勾上
const OFF_BY_DEFAULT=['long_number']

const original=shallowRef<HTMLImageElement|null>(null)
const board=ref<HTMLCanvasElement|null>(null)
const viewport=ref<HTMLElement|null>(null)
const picker=ref<HTMLInputElement|null>(null)
const label=ref(''), status=ref('')
const zoom=ref(1), fitScale=ref(1), saving=ref(false), loading=ref(false)
const found=ref<Found[]>([]), detected=ref(false), detecting=ref(false)
const manual=ref<Box[]>([]), enabled=ref<string[]>([]), dismissed=ref<number[]>([])
const panel=ref<HTMLElement|null>(null)
const past=ref<EditState[]>([]), future=ref<EditState[]>([])
const start=ref<Point|null>(null), draft=ref<Box|null>(null)
let fileDataUrl=''
let observer:ResizeObserver|undefined
let loadId=0
let pointer:number|null=null

// 最终要涂黑的所有区域：勾选类型里没被单独取消的自动结果 + 手动框
const masks=computed<Mask[]>(()=>{
  const auto=found.value
    .map((item,i)=>({...item.box,label:item.kind,foundIndex:i}))
    .filter(mask=>enabled.value.includes(found.value[mask.foundIndex].type) && !dismissed.value.includes(mask.foundIndex))
  const hand=manual.value.map(box=>({...box,label:'手动',foundIndex:null}))
  return [...auto,...hand]
})
// 识别明细：按类型分组，每组记下条目在 found 里的下标
const groups=computed(()=>TYPE_ORDER
  .map(type=>({type,items:found.value.map((item,i)=>({...item,index:i})).filter(item=>item.type===type)}))
  .filter(group=>group.items.length>0))
// 编辑区的宽度：跟着图片显示宽度走，但不窄于按钮行需要的宽度。上下两行按钮以它的左右边为准对齐
const editorWidth=computed(()=>original.value?Math.max(original.value.naturalWidth*scale.value+4,560)+'px':'auto')
const ready=computed(()=>!!original.value && masks.value.length>0 && !start.value && !saving.value && !loading.value)
const scale=computed(()=>fitScale.value*zoom.value)

function fit() {
  const photo=original.value
  // 用整个面板的宽度算：编辑区宽度又取决于缩放比例，用它会互相影响
  if (photo && panel.value) fitScale.value=Math.min(1,(panel.value.clientWidth-40)/photo.naturalWidth,window.innerHeight*.65/photo.naturalHeight)
}
onMounted(()=>{ observer=new ResizeObserver(fit); if (panel.value) observer.observe(panel.value) })
onActivated(()=>{ void nextTick(fit) })
onDeactivated(cancel)
onBeforeUnmount(()=>{ loadId++; observer?.disconnect() })

// ---------- 撤销 / 重做 ----------
function snapshot():EditState { return {found:found.value,enabled:[...enabled.value],dismissed:[...dismissed.value],manual:manual.value.map(b=>({...b}))} }
function restore(state:EditState) { found.value=state.found; enabled.value=state.enabled; dismissed.value=state.dismissed; manual.value=state.manual; status.value=''; paint() }
// 所有改动都经过这里：先存一份旧状态，再改
function edit(apply:()=>void) { past.value.push(snapshot()); future.value=[]; apply(); status.value=''; paint() }
function undo() { const previous=past.value.pop(); if (previous) { future.value.push(snapshot()); restore(previous) } }
function redo() { const next=future.value.pop(); if (next) { past.value.push(snapshot()); restore(next) } }

function cancel() { pointer=null; start.value=null; draft.value=null; paint() }
function reset() {
  loadId++; cancel(); original.value=null; label.value=''; status.value=''; zoom.value=1; loading.value=false; saving.value=false
  found.value=[]; detected.value=false; detecting.value=false; fileDataUrl=''
  manual.value=[]; enabled.value=[]; dismissed.value=[]; past.value=[]; future.value=[]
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
    const items:Found[]=result.items.map(item=>({type:item.type,kind:item.kind,preview:item.preview,box:{x:item.box[0],y:item.box[1],width:item.box[2],height:item.box[3]}}))
    if (qr) items.push(qr)
    items.sort((a,b)=>TYPE_ORDER.indexOf(a.type)-TYPE_ORDER.indexOf(b.type))
    // 重新识别 = 清除全部遮挡（包括手动框）再识别一遍。整步放进撤销记录，撤销一次能回到识别前
    edit(()=>{
      found.value=items
      enabled.value=TYPE_ORDER.filter(type=>!OFF_BY_DEFAULT.includes(type))
      dismissed.value=[]
      manual.value=[]
    })
    detected.value=true
    const shown=masks.value.filter(mask=>mask.foundIndex!==null).length
    status.value=found.value.length?`找到 ${found.value.length} 处，已遮挡 ${shown} 处。可在下方按类型勾选，也可以点图上的黑框取消。`:'没有找到手机号、证件号这类信息，可以手动框选。'
  } catch(e) {
    if (current===loadId) status.value=e instanceof Error?e.message:'识别没有完成，请手动框选。'
  } finally {
    if (current===loadId) { detecting.value=false; paint() }
  }
}
// 清除全部：去掉手动框，关掉所有类型（撤销一次可恢复）
function clearAll() {
  edit(()=>{ manual.value=[]; enabled.value=[] })
}
// 类型总开关：关掉后这一类全部不遮，下面的分条也收起来
function toggleType(type:string) {
  edit(()=>{ enabled.value=enabled.value.includes(type)?enabled.value.filter(t=>t!==type):[...enabled.value,type] })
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
  if (hit.foundIndex!==null) toggleFound(hit.foundIndex)   // 只取消这一条，类型总开关不动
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
<template><section ref="panel" class="tool-panel" @dragover.prevent @drop.prevent="drop" @paste="paste"><h2>截图隐私处理</h2>
  <div class="editor" :style="{width:editorWidth}">
    <p class="file-caption">选择原图</p>
    <div class="edit-row">
      <input ref="picker" aria-label="选择原图" type="file" accept="image/png,image/jpeg,image/webp" @change="open">
      <button v-if="original" @click="resetAll">清空</button>
      <span class="row-gap"></span>
      <template v-if="original"><button aria-label="缩小" :disabled="zoom<=.25 || !!start" @click="zoom=Math.max(.25,zoom/1.25)">−</button><span class="zoom-value">{{Math.round(scale*100)}}%</span><button aria-label="放大" :disabled="zoom>=8 || !!start" @click="zoom=Math.min(8,zoom*1.25)">+</button><button :disabled="!!start" @click="zoom=1; fit()">默认大小</button></template>
    </div>
    <p v-if="!original" class="tool-sources">也可以拖入或粘贴图片。识别在本机进行，截图不会发出去。</p>

    <div ref="viewport" class="image-viewport" :class="{empty:!original}" tabindex="0" aria-label="图片编辑区域，可滚动查看">
      <canvas v-if="original" class="mask-board" ref="board" :style="{width:original.naturalWidth*scale+'px',height:original.naturalHeight*scale+'px'}" :width="original.naturalWidth" :height="original.naturalHeight" :aria-label="'待遮挡图片 '+label" @pointerdown="begin" @pointermove="update" @pointerup="finish($event,true)" @pointercancel="finish($event,false)" @lostpointercapture="finish($event,false)"></canvas>
    </div>

    <template v-if="original">
      <div class="edit-row">
        <span>已遮挡 {{masks.length}} 处</span>
        <span class="row-gap"></span>
        <button :disabled="!past.length || !!start || saving" @click="undo">撤销</button><button :disabled="!future.length || !!start || saving" @click="redo">重做</button><button :disabled="!masks.length || !!start || saving" @click="clearAll">清除全部遮挡</button><button class="tool-primary" :disabled="!ready" @click="save">导出遮挡副本</button><button class="tool-primary" :disabled="detecting || loading || saving || !!start" @click="detect">{{detecting?'识别中…':detected?'重新识别':'自动识别'}}</button>
      </div>
      <p class="tool-sources">在图上拖动可以补框，点一下黑框可以取消。头像和没写标签的姓名识别不到，请手动框上。</p>
      <div v-if="groups.length" class="found-groups"><h3>识别结果</h3>
        <div v-for="group in groups" :key="group.type" class="found-group">
          <label class="group-head"><input type="checkbox" :checked="enabled.includes(group.type)" :disabled="saving" @change="toggleType(group.type)">{{group.items[0].kind}}<small>{{group.items.length}} 处</small></label>
          <div v-if="enabled.includes(group.type)" class="group-items">
            <label v-for="item in group.items" :key="item.index"><input type="checkbox" :checked="!dismissed.includes(item.index)" :disabled="saving" @change="toggleFound(item.index)">{{item.preview}}</label>
          </div>
        </div>
      </div>
    </template>
  </div>
  <p v-if="status" role="status">{{status}}</p>
</section></template>
<style scoped>
/* 编辑区：上方文件行、图片框、下方操作行共用同一个宽度，左右边对齐 */
.editor { max-width:100%; }
.file-caption { margin:12px 0 5px; font-weight:600; }
.edit-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:8px 0; }
.edit-row input[type=file] { width:auto; flex:0 1 auto; }
.row-gap { flex:1 1 0; }
.zoom-value { min-width:44px; text-align:center; font-size:14px; }
.image-viewport { overflow:auto; max-height:70vh; border:1px solid #c8d2d8; border-radius:6px; }
.image-viewport.empty { display:none; }
.mask-board { display:block; max-width:none; max-height:none; margin:0 auto; cursor:crosshair; }
.found-groups h3 { margin:14px 0 6px; }
.found-group { margin:4px 0; }
.found-groups label { display:flex; align-items:center; gap:4px; margin:4px 0; font-weight:400; }
.found-groups .group-head { font-weight:600; }
.group-head small { color:#526775; font-weight:400; margin-left:4px; }
.group-items { padding-left:24px; display:grid; grid-template-columns:repeat(auto-fill,minmax(160px,1fr)); }
</style>
