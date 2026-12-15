<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef } from 'vue'
import { ArrowRight, Download, Eraser, Eye, EyeOff, ImageUp, LockKeyhole, Redo2, ScanText, ShieldCheck, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-vue-next'
import jsQR from 'jsqr'
import { api } from '@runtime'
import { downloadBlob, readImage } from './localFiles'
import { redactedShotHandoff } from './handoff'

interface Point { x: number; y: number }
interface Box { x: number; y: number; width: number; height: number }
// 自动识别的一处结果。type 是类型代号（和后端 sensitive_text.KINDS 对应，二维码由前端识别）
interface Found { type: string; kind: string; preview: string; box: Box }
// 一处要遮挡的区域。label 画在编辑态预览框上，开启最终预览与导出时不画
interface Mask extends Box { label: string; foundIndex: number | null }
// 撤销/重做保存的状态：识别结果、勾选的类型、类型里被单独取消的条目、手动框、是否已完成识别
interface EditState { found: Found[]; enabled: string[]; dismissed: number[]; manual: Box[]; detected: boolean }
type MaskStyle = 'solid' | 'mosaic' | 'blur'

const emit = defineEmits<{ 'send-to-message': [] }>()

// 识别明细按这个顺序分组
const TYPE_ORDER = ['phone', 'id_card', 'bank_card', 'passport', 'plate', 'address', 'code', 'qrcode', 'account', 'long_number']
// 这些类型识别出来后默认不勾：订单号这类通常不算隐私，需要时再勾上
const OFF_BY_DEFAULT = ['long_number']
const TYPE_NAMES: Record<string, string> = {
  phone: '电话号码',
  id_card: '身份证号',
  bank_card: '银行卡号',
  passport: '护照/通行证',
  plate: '车牌号',
  address: '地址',
  code: '验证码',
  qrcode: '二维码',
  account: '姓名与账号',
  long_number: '订单号等长数字',
}
const SUPPORTED_TAGS = ['手机号 / 固话', '身份证号', '银行卡号', '护照 / 通行证', '车牌号', '家庭住址', '短信验证码', '多二维码', '姓名 / 账单收付款人', '订单号']
const MASK_STYLES: { id: MaskStyle; label: string }[] = [
  { id: 'solid', label: '纯黑遮挡' },
  { id: 'mosaic', label: '马赛克' },
  { id: 'blur', label: '高斯模糊' },
]
const localOcr = location.protocol !== 'file:' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)

const original = shallowRef<HTMLImageElement | null>(null)
const board = ref<HTMLCanvasElement | null>(null)
const viewport = ref<HTMLElement | null>(null)
const stageWrap = ref<HTMLElement | null>(null)
const picker = ref<HTMLInputElement | null>(null)
const label = ref(''), status = ref(''), statusError = ref(false)
const dragging = ref(false)
const preview = ref(false)
const maskStyle = ref<MaskStyle>('solid')
const zoom = ref(1), fitScale = ref(1), saving = ref(false), loading = ref(false)
const found = ref<Found[]>([]), detected = ref(false), detecting = ref(false)
const manual = ref<Box[]>([])
const enabled = ref<string[]>(TYPE_ORDER.filter(t => !OFF_BY_DEFAULT.includes(t)))
const dismissed = ref<number[]>([])
const panel = ref<HTMLElement | null>(null)
const past = ref<EditState[]>([]), future = ref<EditState[]>([])
const start = ref<Point | null>(null), draft = ref<Box | null>(null)
let fileDataUrl = ''
let observer: ResizeObserver | undefined
let loadId = 0
let pointer: number | null = null

// 最终要遮挡的所有区域：勾选类型里没被单独取消的自动结果 + 手动框
const masks = computed<Mask[]>(() => {
  const auto = found.value
    .map((item, i) => ({ ...item.box, label: item.kind, foundIndex: i }))
    .filter(mask => enabled.value.includes(found.value[mask.foundIndex].type) && !dismissed.value.includes(mask.foundIndex))
  const hand = manual.value.map(box => ({ ...box, label: '手动', foundIndex: null }))
  return [...auto, ...hand]
})
// 识别明细：按类型分组，每组记下条目在 found 里的下标
const groups = computed(() => TYPE_ORDER
  .map(type => ({ type, items: found.value.map((item, i) => ({ ...item, index: i })).filter(item => item.type === type) }))
  .filter(group => group.items.length > 0))
const activeGroups = computed(() => groups.value.filter(group => enabled.value.includes(group.type)))
const ready = computed(() => !!original.value && masks.value.length > 0 && !start.value && !saving.value && !loading.value && !detecting.value)
const scale = computed(() => fitScale.value * zoom.value)

function fit() {
  const photo = original.value
  const host = stageWrap.value || panel.value
  // 用画布所在的网格列宽度算（该列为 minmax(0,1fr)，不随画布尺寸回弹）
  if (photo && host) fitScale.value = Math.min(1, Math.max(180, host.clientWidth - 36) / photo.naturalWidth, window.innerHeight * .62 / photo.naturalHeight)
}
onMounted(() => { observer = new ResizeObserver(fit); if (panel.value) observer.observe(panel.value) })
onActivated(() => { void nextTick(fit) })
onDeactivated(cancel)
onBeforeUnmount(() => { loadId++; observer?.disconnect() })

// ---------- 撤销 / 重做 ----------
function snapshot(): EditState {
  return {
    found: found.value,
    enabled: [...enabled.value],
    dismissed: [...dismissed.value],
    manual: manual.value.map(b => ({ ...b })),
    detected: detected.value,
  }
}
function restore(state: EditState) {
  found.value = state.found
  enabled.value = state.enabled
  dismissed.value = state.dismissed
  manual.value = state.manual
  detected.value = state.detected
  status.value = ''
  statusError.value = false
  paint()
}
// 所有改动都经过这里：先存一份旧状态，再改
function edit(apply: () => void) {
  past.value.push(snapshot())
  future.value = []
  apply()
  status.value = ''
  statusError.value = false
  paint()
}
function undo() { const previous = past.value.pop(); if (previous) { future.value.push(snapshot()); restore(previous) } }
function redo() { const next = future.value.pop(); if (next) { past.value.push(snapshot()); restore(next) } }

function cancel() { pointer = null; start.value = null; draft.value = null; paint() }
function reset() {
  loadId++; cancel(); original.value = null; label.value = ''; status.value = ''; statusError.value = false
  zoom.value = 1; loading.value = false; saving.value = false; preview.value = false
  found.value = []; detected.value = false; detecting.value = false; fileDataUrl = ''
  manual.value = []; enabled.value = TYPE_ORDER.filter(t => !OFF_BY_DEFAULT.includes(t)); dismissed.value = []
  past.value = []; future.value = []
}
// 「清空」按钮：除了 reset，还要清掉选择框里的文件名
function resetAll() { reset(); if (picker.value) picker.value.value = '' }
function setMaskStyle(style: MaskStyle) { maskStyle.value = style; paint() }
function togglePreview() { preview.value = !preview.value; paint() }

// ---------- 画布与三种脱敏样式 ----------
function applyMaskBox(ctx: CanvasRenderingContext2D, photo: HTMLImageElement, box: Box, style: MaskStyle) {
  const x = Math.max(0, Math.floor(box.x))
  const y = Math.max(0, Math.floor(box.y))
  const w = Math.min(photo.naturalWidth - x, Math.ceil(box.width))
  const h = Math.min(photo.naturalHeight - y, Math.ceil(box.height))
  if (w <= 0 || h <= 0) return

  if (style === 'solid') {
    ctx.fillStyle = '#191e24'
    ctx.fillRect(box.x, box.y, box.width, box.height)
    return
  }
  if (style === 'mosaic') {
    const block = Math.max(8, Math.min(28, Math.round(Math.min(w, h) * 0.3)))
    const cols = Math.max(1, Math.round(w / block))
    const rows = Math.max(1, Math.round(h / block))
    const tiny = document.createElement('canvas')
    tiny.width = cols; tiny.height = rows
    const tctx = tiny.getContext('2d')
    if (tctx) {
      tctx.imageSmoothingEnabled = true
      tctx.drawImage(photo, x, y, w, h, 0, 0, cols, rows)
      ctx.save()
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(tiny, 0, 0, cols, rows, x, y, w, h)
      ctx.restore()
      return
    }
  }
  if (style === 'blur') {
    const radius = Math.max(10, Math.min(24, Math.round(Math.min(w, h) * 0.35)))
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.filter = `blur(${radius}px)`
    ctx.drawImage(photo, 0, 0)
    ctx.filter = 'none'
    ctx.fillStyle = 'rgba(25, 34, 42, 0.22)'
    ctx.fillRect(x, y, w, h)
    ctx.restore()
    return
  }
  ctx.fillStyle = '#191e24'
  ctx.fillRect(box.x, box.y, box.width, box.height)
}

function applyMasks(ctx: CanvasRenderingContext2D, photo: HTMLImageElement, list: Box[], style: MaskStyle) {
  for (const box of list) applyMaskBox(ctx, photo, box, style)
}

function paint() {
  const canvas = board.value, photo = original.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx || !photo) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(photo, 0, 0)
  applyMasks(ctx, photo, [...masks.value, ...(draft.value ? [draft.value] : [])], maskStyle.value)
  // 编辑态画出柔和边框与类型标签，方便点击取消；开启「预览遮挡效果」与导出副本时不画这些辅助元素
  if (preview.value) return
  ctx.textBaseline = 'middle'
  for (const mask of masks.value) {
    if (maskStyle.value !== 'solid') {
      ctx.strokeStyle = 'rgba(25, 30, 36, 0.65)'
      ctx.lineWidth = Math.max(1, Math.min(2.5, photo.naturalWidth / 500))
      ctx.strokeRect(mask.x, mask.y, mask.width, mask.height)
    }
    const size = Math.max(10, Math.min(mask.height * .56, 24))
    ctx.font = `600 ${size}px sans-serif`
    const textWidth = ctx.measureText(mask.label).width
    if (textWidth < mask.width - 6) {
      if (maskStyle.value !== 'solid') {
        ctx.fillStyle = 'rgba(25, 30, 36, 0.72)'
        ctx.fillRect(mask.x + 2, mask.y + (mask.height - size - 4) / 2, textWidth + 8, size + 4)
      }
      ctx.fillStyle = '#ffffff'
      ctx.fillText(mask.label, mask.x + 6, mask.y + mask.height / 2)
    }
  }
}

// ---------- 读图 ----------
async function open(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) await openFile(file)
}
function drop(event: DragEvent) {
  dragging.value = false
  const file = event.dataTransfer?.files[0]
  if (file) void openFile(file)
}
function paste(event: ClipboardEvent) { const file = event.clipboardData?.files[0]; if (file) { event.preventDefault(); void openFile(file) } }
async function openFile(file: File) {
  reset()
  const current = loadId
  loading.value = true; status.value = '正在读取图片…'; statusError.value = false
  try {
    const img = await readImage(file)
    if (current !== loadId) return
    original.value = img
    label.value = file.name
    const dataUrl = await readAsDataUrl(file)
    if (current !== loadId) return
    fileDataUrl = dataUrl
    await nextTick()
    if (current !== loadId) return
    fit(); paint()
    status.value = ''
  } catch (e) {
    if (current !== loadId) return
    if (picker.value) picker.value.value = ''
    statusError.value = true
    status.value = e instanceof Error && e.name !== 'EncodingError' ? e.message : '图片无法读取。'
  } finally {
    if (current === loadId) loading.value = false
  }
}
function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败，请重新选择。'))
    reader.readAsDataURL(file)
  })
}

// ---------- 自动识别 ----------
// 循环定位图里的多个二维码：每找到一个就在离屏画布抹白，再继续扫下一张
function findQrCodes(photo: HTMLImageElement): Found[] {
  const canvas = document.createElement('canvas')
  canvas.width = photo.naturalWidth; canvas.height = photo.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return []
  ctx.drawImage(photo, 0, 0)
  const foundQrs: Found[] = []
  for (let round = 0; round < 6; round++) {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const code = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' })
    if (!code) break
    const corners = [code.location.topLeftCorner, code.location.topRightCorner, code.location.bottomLeftCorner, code.location.bottomRightCorner]
    const xs = corners.map(p => p.x), ys = corners.map(p => p.y)
    const spanW = Math.max(...xs) - Math.min(...xs), spanH = Math.max(...ys) - Math.min(...ys)
    if (spanW < 12 || spanH < 12) break
    const pad = Math.max(8, Math.max(spanW, spanH) * .08)
    const x = Math.max(0, Math.floor(Math.min(...xs) - pad)), y = Math.max(0, Math.floor(Math.min(...ys) - pad))
    const right = Math.min(canvas.width, Math.ceil(Math.max(...xs) + pad)), bottom = Math.min(canvas.height, Math.ceil(Math.max(...ys) + pad))
    const box = { x, y, width: right - x, height: bottom - y }
    foundQrs.push({ type: 'qrcode', kind: '二维码', preview: foundQrs.length ? `二维码 #${foundQrs.length + 1}` : '二维码', box })
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(box.x, box.y, box.width, box.height)
  }
  if (foundQrs.length > 1) foundQrs[0].preview = '二维码 #1'
  return foundQrs
}

async function detect() {
  const photo = original.value
  if (!fileDataUrl || !photo || detecting.value) return
  preview.value = false
  const current = loadId
  detecting.value = true; status.value = '正在本机识别敏感文字与二维码…'; statusError.value = false
  try {
    const qrs = findQrCodes(photo)
    let limitation = localOcr ? '' : '单文件或非本机页面不提供文字 OCR；仅检查二维码，请手动补充文字遮挡。'
    let result: { items: { type: string; kind: string; preview: string; box: number[] }[] } = { items: [] }
    if (localOcr) {
      try {
        result = await api<typeof result>('/tools/sensitive-text', 'POST', { image: fileDataUrl }, 60000)
      } catch (e) {
        limitation = (e instanceof Error ? e.message : '文字识别未完成。') + ' 已继续检查二维码并保留手动补框。'
      }
    }
    if (current !== loadId) return
    const items: Found[] = result.items.map(item => ({
      type: item.type,
      kind: item.kind,
      preview: item.preview,
      box: { x: item.box[0], y: item.box[1], width: item.box[2], height: item.box[3] }
    }))
    items.push(...qrs)
    items.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type))
    // 保留人工补框和类别勾选；OCR 失败或离线降级时也不清除已有的文字遮挡
    edit(() => {
      if (!limitation) {
        found.value = items
        dismissed.value = []
      } else if (qrs.length && !found.value.some(item => item.type === 'qrcode')) {
        found.value = [...found.value, ...qrs]
      }
      detected.value = true
    })
    const shown = masks.value.filter(mask => mask.foundIndex !== null).length
    statusError.value = Boolean(limitation && localOcr)
    status.value = limitation
      || (found.value.length
        ? `本机找到 ${found.value.length} 处敏感信息，已遮挡 ${shown} 处（手动补框与类别选择已保留）。`
        : '没有自动识别出手机号、证件号这类文本，不代表没有隐私，请在图上拖动人工复核。')
  } catch (e) {
    if (current === loadId) {
      statusError.value = true
      status.value = e instanceof Error ? e.message : '识别没有完成，请手动框选。'
    }
  } finally {
    if (current === loadId) { detecting.value = false; paint() }
  }
}

function clearAll() { edit(() => { manual.value = []; enabled.value = [] }) }
function toggleType(type: string) {
  edit(() => { enabled.value = enabled.value.includes(type) ? enabled.value.filter(t => t !== type) : [...enabled.value, type] })
}
function toggleFound(index: number) {
  edit(() => { dismissed.value = dismissed.value.includes(index) ? dismissed.value.filter(i => i !== index) : [...dismissed.value, index] })
}
function removeMask(mask: Mask) {
  if (mask.foundIndex !== null) toggleFound(mask.foundIndex)
  else edit(() => { manual.value = manual.value.filter(b => b.x !== mask.x || b.y !== mask.y || b.width !== mask.width || b.height !== mask.height) })
}

// ---------- 手动框选；点一下已有的遮挡框则取消它 ----------
function point(e: PointerEvent): Point {
  const c = board.value!, rect = c.getBoundingClientRect()
  return { x: Math.round(Math.max(0, Math.min(c.width, (e.clientX - rect.left) * c.width / rect.width))), y: Math.round(Math.max(0, Math.min(c.height, (e.clientY - rect.top) * c.height / rect.height))) }
}
function begin(e: PointerEvent) {
  if (pointer !== null || e.button !== 0 || saving.value || detecting.value || loading.value || preview.value) return
  board.value?.setPointerCapture(e.pointerId)
  pointer = e.pointerId
  start.value = point(e); status.value = ''; statusError.value = false
}
function update(e: PointerEvent) {
  if (!start.value || pointer !== e.pointerId) return
  const a = start.value, b = point(e)
  draft.value = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
  paint()
}
function removeAt(p: Point) {
  const hit = [...masks.value].reverse().find(m => p.x >= m.x && p.x <= m.x + m.width && p.y >= m.y && p.y <= m.y + m.height)
  if (!hit) return
  removeMask(hit)
}
function finish(e: PointerEvent, commit: boolean) {
  if (pointer !== e.pointerId) return
  const from = start.value
  if (commit) update(e)
  const box = draft.value
  pointer = null; start.value = null; draft.value = null
  if (commit && box && box.width >= 3 && box.height >= 3) edit(() => { manual.value = [...manual.value, { ...box }] })
  else if (commit && from) removeAt(from)
  paint()
}

// ---------- 生成无标签、无 EXIF 的干净脱敏画布 ----------
function renderCleanCanvas(): HTMLCanvasElement {
  const photo = original.value!
  const canvas = document.createElement('canvas')
  canvas.width = photo.naturalWidth; canvas.height = photo.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.drawImage(photo, 0, 0)
  applyMasks(ctx, photo, masks.value, maskStyle.value)
  return canvas
}

function save() {
  if (!ready.value || !original.value) return
  const current = loadId
  saving.value = true; status.value = '正在生成脱敏副本…'; statusError.value = false
  try {
    const canvas = renderCleanCanvas()
    canvas.toBlob(blob => {
      if (current !== loadId) return
      saving.value = false
      if (blob) { downloadBlob(blob, '已遮挡的截图.png'); status.value = '已生成脱敏副本（已清除原图 EXIF 元数据，公开分享用副本、报警取证保留原件）。' }
      else { statusError.value = true; status.value = '生成失败，请缩小图片再试。' }
    }, 'image/png')
  } catch { saving.value = false; statusError.value = true; status.value = '生成失败，请缩小图片再试。' }
}

function sendToMessageCheck() {
  if (!ready.value || !original.value) return
  try {
    const canvas = renderCleanCanvas()
    let dataUrl = canvas.toDataURL('image/png')
    // 超过后端 8MB 限制时自动转为高质量 JPEG，确保顺利送检
    if (dataUrl.length > 10_000_000) dataUrl = canvas.toDataURL('image/jpeg', 0.9)
    redactedShotHandoff.value = { dataUrl, name: label.value || '已脱敏截图.png', maskCount: masks.value.length }
    emit('send-to-message')
  } catch {
    statusError.value = true
    status.value = '生成脱敏图片失败，请缩小图片后再试。'
  }
}
</script>

<template>
  <section
    ref="panel"
    class="tool-panel redact-panel privacy-editor"
    @dragenter.prevent="dragging = true"
    @dragover.prevent="dragging = true"
    @dragleave.self="dragging = false"
    @drop.prevent="drop"
    @paste="paste"
  >
    <header class="tool-head">
      <div>
        <h2>截图隐私处理</h2>
        <p class="tool-head-sub">分享截图或发给 AI 分析前，先在本机一键遮住手机号、身份证、银行卡、地址与二维码。</p>
      </div>
      <span class="tool-privacy-pill"><LockKeyhole :size="14"/>全程本机处理 · 原图不上传</span>
    </header>

    <input ref="picker" class="sr-file-input" aria-label="选择原图" type="file" accept="image/png,image/jpeg,image/webp" @change="open">

    <!-- 空状态：拖拽/点击/粘贴上传卡 + 自动识别能力预览 -->
    <div v-if="!original" class="redact-empty">
      <label class="upload-zone" :class="{ dragging }" @click="picker?.click()">
        <span class="upload-icon"><ImageUp :size="26"/></span>
        <span class="upload-title">点击选择截图，或直接拖入 / Ctrl+V 粘贴</span>
        <span class="upload-hint">支持 PNG、JPG、WebP（16 MB 以内）。导出时色块直接写入像素并清除原图 EXIF，不会留下可还原图层。</span>
        <span class="upload-cta">选择原图</span>
      </label>
      <p v-if="!localOcr" class="mode-note">当前为离线单文件页面，支持浏览器内二维码定位与手动遮挡；文字 OCR 需在本机网页版中使用。</p>
      <div class="cap-strip">
        <span class="cap-label">支持本机自动识别：</span>
        <span v-for="tag in SUPPORTED_TAGS" :key="tag" class="cap-tag">{{ tag }}</span>
      </div>
    </div>

    <!-- 编辑工作台：左侧实时预览画布 + 右侧同屏控制与勾选面板 -->
    <div v-else class="editor">
      <div class="ws-bar">
        <div class="ws-left">
          <span class="file-chip" :title="label"><b>{{ label || '已载入截图' }}</b><small>{{ original.naturalWidth }}×{{ original.naturalHeight }}</small></span>
          <div class="tool-seg" role="group" aria-label="遮挡样式">
            <button v-for="item in MASK_STYLES" :key="item.id" :aria-pressed="maskStyle === item.id" :disabled="saving || detecting || !!start" @click="setMaskStyle(item.id)">{{ item.label }}</button>
          </div>
        </div>
        <div class="ws-right">
          <div class="zoom-group">
            <button aria-label="缩小" :disabled="zoom <= .25 || !!start" @click="zoom = Math.max(.25, zoom / 1.25)"><ZoomOut :size="15"/></button>
            <span class="zoom-value">{{ Math.round(scale * 100) }}%</span>
            <button aria-label="放大" :disabled="zoom >= 8 || !!start" @click="zoom = Math.min(8, zoom * 1.25)"><ZoomIn :size="15"/></button>
            <button :disabled="!!start" @click="zoom = 1; fit()">默认大小</button>
          </div>
          <button :disabled="detecting || saving" @click="picker?.click()">换图</button>
          <button :disabled="detecting || saving" @click="resetAll"><Trash2 :size="15" aria-hidden="true"/>清空</button>
        </div>
      </div>

      <div class="studio-grid">
        <div ref="stageWrap" class="stage-col">
          <div ref="viewport" class="image-viewport" tabindex="0" aria-label="图片编辑区域，可滚动查看">
            <canvas
              class="mask-board"
              :class="{ 'is-preview': preview }"
              ref="board"
              :style="{ width: original.naturalWidth * scale + 'px', height: original.naturalHeight * scale + 'px' }"
              :width="original.naturalWidth"
              :height="original.naturalHeight"
              :aria-label="'待遮挡图片 ' + label"
              @pointerdown="begin"
              @pointermove="update"
              @pointerup="finish($event, true)"
              @pointercancel="finish($event, false)"
              @lostpointercapture="finish($event, false)"
            ></canvas>
          </div>
          <p class="stage-hint">
            {{ preview ? '当前为最终导出效果预览（无类型标签），点击「返回编辑」可继续补框或取消。' : '在图上拖动可手动补框，点一下已有遮挡块可取消；勾选右侧类别时，左侧实时生效。' }}
          </p>
        </div>

        <aside class="inspector-col" aria-label="脱敏控制与识别结果">
          <div class="inspector-card">
            <div class="inspector-top image-tools">
              <strong class="mask-count">已遮挡 {{ masks.length }} 处</strong>
              <div class="history-btns">
                <button :disabled="!past.length || !!start || saving || detecting" @click="undo"><Undo2 :size="14"/>撤销</button>
                <button :disabled="!future.length || !!start || saving || detecting" @click="redo"><Redo2 :size="14"/>重做</button>
                <button :disabled="!masks.length || !!start || saving || detecting" @click="clearAll"><Eraser :size="14"/>清除全部遮挡</button>
              </div>
            </div>

            <button class="btn-detect btn-full" :disabled="detecting || loading || saving || !!start" @click="detect">
              <ScanText :size="16"/>{{ detecting ? '识别中…' : detected ? '重新识别' : '自动识别' }}
            </button>

            <div class="found-section privacy-types">
              <div class="found-card-head">
                <h3>{{ groups.length ? '本机识别结果' : '按类别预设遮挡范围' }}</h3>
                <span>{{ groups.length ? '点击开关整类，左侧实时可见' : '订单号默认不勾；识别后保留手动补框' }}</span>
              </div>
              <div class="type-chips">
                <label
                  v-for="type in (groups.length ? groups.map(g => g.type) : TYPE_ORDER)"
                  :key="type"
                  class="type-chip"
                  :class="{ active: enabled.includes(type) }"
                >
                  <input type="checkbox" :checked="enabled.includes(type)" :disabled="saving || detecting" @change="toggleType(type)">
                  <span>{{ TYPE_NAMES[type] || type }}</span>
                  <em v-if="detected">{{ found.filter(f => f.type === type).length }}</em>
                </label>
              </div>
              <div v-if="activeGroups.length" class="detail-rows">
                <div v-for="group in activeGroups" :key="group.type" class="detail-row">
                  <span class="detail-kind">{{ TYPE_NAMES[group.type] || group.items[0].kind }}</span>
                  <div class="detail-pills">
                    <label v-for="item in group.items" :key="item.index" class="item-pill" :class="{ off: dismissed.includes(item.index) }">
                      <input type="checkbox" :checked="!dismissed.includes(item.index)" :disabled="saving || detecting" @change="toggleFound(item.index)">
                      <span>{{ item.preview }}</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <details v-if="masks.length" class="mask-list">
              <summary>管理遮挡区域（{{ masks.length }} 处）</summary>
              <ol>
                <li v-for="(mask, i) in masks" :key="i">
                  <span>{{ mask.label }} · {{ mask.width }}×{{ mask.height }}</span>
                  <button type="button" :aria-label="'删除遮挡区域 ' + (i + 1)" :disabled="saving || detecting" @click="removeMask(mask)">删除</button>
                </li>
              </ol>
            </details>

            <div class="export-stack">
              <button class="btn-preview btn-full" :disabled="!masks.length || !!start || saving || detecting" @click="togglePreview">
                <EyeOff v-if="preview" :size="15"/><Eye v-else :size="15"/>{{ preview ? '返回编辑' : '预览遮挡效果' }}
              </button>
              <button class="tool-primary btn-full" :disabled="!ready" @click="save">
                <Download :size="16"/>导出遮挡副本
              </button>
              <button class="btn-handoff btn-full" :disabled="!ready" @click="sendToMessageCheck">
                <ShieldCheck :size="16"/>脱敏后去查消息疑点<ArrowRight :size="15"/>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>

    <p v-if="status" role="status" :aria-busy="loading || detecting" class="tool-status-bar" :class="{ 'is-error': statusError }">{{ status }}</p>
  </section>
</template>

<style scoped>
.redact-empty { display:grid; gap:14px; }
.mode-note { margin:0; padding:9px 12px; border-radius:9px; background:#fdf6e8; border:1px solid #e6d0a3; color:#6b4e18; font-size:15px; }
.cap-strip { display:flex; flex-wrap:wrap; align-items:center; gap:7px; padding:12px 14px; border-radius:10px; background:#f5f8f8; border:1px solid #dde6e8; font-size:15.5px; }
.cap-label { color:#4d6572; font-weight:600; margin-right:2px; }
.cap-tag { padding:3px 9px; border-radius:999px; background:#fff; border:1px solid #d0dde0; color:#2b4a57; font-size:14.5px; }

.editor { width:100%; display:grid; gap:12px; }
.ws-bar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border-radius:11px; background:#f4f7f8; border:1px solid #d8e2e5; }
.ws-left,.ws-right { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.file-chip { display:inline-flex; align-items:baseline; gap:7px; padding:4px 10px; border-radius:7px; background:#fff; border:1px solid #d4dfe2; max-width:240px; }
.file-chip b { font-size:15.5px; font-weight:600; color:#1e3a45; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.file-chip small { font-size:14px; color:#617783; white-space:nowrap; }
.zoom-group { display:inline-flex; align-items:center; gap:4px; padding:2px 4px; background:#fff; border:1px solid #cfdbe0; border-radius:8px; }
.ws-right button { display:inline-flex; align-items:center; gap:4px; padding:6px 10px; font-size:15.5px; }
.zoom-group button { border:0; background:transparent; padding:5px 7px; font-size:15px; }
.zoom-group button:hover:not(:disabled) { background:#eef4f5; }
.zoom-value { min-width:44px; text-align:center; font-size:15px; font-weight:600; color:#2b4855; }

.studio-grid { display:grid; grid-template-columns:minmax(0,1fr) 310px; gap:14px; align-items:start; }
.stage-col { min-width:0; display:grid; gap:8px; }
.image-viewport { overflow:auto; max-height:66vh; padding:14px; border:1px solid #cbd7dc; border-radius:12px; background-color:#e9eff1; background-image:linear-gradient(45deg,#dfe7ea 25%,transparent 25%),linear-gradient(-45deg,#dfe7ea 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#dfe7ea 75%),linear-gradient(-45deg,transparent 75%,#dfe7ea 75%); background-size:16px 16px; background-position:0 0,0 8px,8px -8px,-8px 0; }
.mask-board { display:block; max-width:none; max-height:none; margin:0 auto; cursor:crosshair; box-shadow:0 6px 24px #142a3424; outline:1px solid #9db1ba; }
.mask-board.is-preview { cursor:default; }
.stage-hint { margin:0; font-size:15px; color:#5a707c; }

.inspector-col { position:sticky; top:12px; min-width:0; }
.inspector-card { display:grid; gap:12px; padding:14px; border-radius:12px; background:#f8fbfb; border:1px solid #d5e0e3; max-height:74vh; overflow:auto; }
.inspector-top { display:grid; gap:8px; }
.mask-count { justify-self:start; padding:4px 11px; border-radius:999px; background:#234959; color:#fff; font-size:15px; font-weight:600; }
.history-btns { display:flex; flex-wrap:wrap; gap:6px; }
.history-btns button { display:inline-flex; align-items:center; gap:4px; padding:5px 9px; font-size:14.5px; }

.btn-full { width:100%; display:inline-flex; align-items:center; justify-content:center; gap:7px; padding:9px 14px; font-size:16px; font-weight:500; border-radius:9px; }
.btn-detect { background:#ebf3f5; color:#1f4859; border-color:#98b5c0; }
.btn-detect:hover:not(:disabled) { background:#deecf0; }
.btn-preview { background:#fff; color:#234655; border-color:#bdd0d7; font-size:15.5px; padding:7px 12px; }
.btn-preview:hover:not(:disabled) { background:#eef5f7; }
.btn-handoff { background:#ecf6f0; color:#1d5239; border-color:#9ac8b0; }
.btn-handoff:hover:not(:disabled) { background:#dff0e6; }
.export-stack { display:grid; gap:8px; padding-top:10px; border-top:1px solid #dde7ea; }

.found-section { display:grid; gap:10px; padding-top:10px; border-top:1px solid #dde7ea; }
.found-card-head { display:grid; gap:2px; }
.found-card-head h3 { margin:0; font-size:16.5px; }
.found-card-head span { font-size:14px; color:#5a707c; }
.type-chips { display:flex; flex-wrap:wrap; gap:6px; }
.tool-panel label.type-chip { display:inline-flex; align-items:center; gap:5px; margin:0; padding:5px 10px; border-radius:999px; border:1px solid #c6d5da; background:#fff; color:#3d5663; font-size:15px; font-weight:500; cursor:pointer; transition:all .15s; }
.tool-panel label.type-chip.active { background:#234a5a; border-color:#234a5a; color:#fff; }
.type-chip input { margin:0; accent-color:#fff; }
.type-chip em { font-style:normal; font-size:13px; padding:1px 6px; border-radius:999px; background:#ffffff2e; }
.type-chip:not(.active) em { background:#e6edf0; color:#455d69; }

.detail-rows { display:grid; gap:8px; padding-top:8px; border-top:1px solid #e4ecef; }
.detail-row { display:grid; gap:5px; }
.detail-kind { font-size:14px; font-weight:600; color:#4b6470; }
.detail-pills { display:flex; flex-wrap:wrap; gap:5px; }
.tool-panel label.item-pill { display:inline-flex; align-items:center; gap:5px; margin:0; padding:3px 8px; border-radius:6px; border:1px solid #d2dfe3; background:#fff; color:#233e4a; font-size:14.5px; font-weight:400; font-family:ui-monospace,Consolas,monospace; cursor:pointer; }
.tool-panel label.item-pill.off { opacity:.55; text-decoration:line-through; background:#f1f4f5; }

.mask-list { padding-top:8px; border-top:1px solid #dde7ea; font-size:15px; }
.mask-list summary { cursor:pointer; font-weight:600; color:#254958; }
.mask-list ol { margin:8px 0 0; padding-left:18px; display:grid; gap:5px; max-height:140px; overflow:auto; }
.mask-list li { display:flex; align-items:center; justify-content:space-between; gap:8px; color:#3d5866; }
.mask-list li button { padding:2px 8px; font-size:14px; border-radius:6px; }

@media(max-width:980px) {
  .studio-grid { grid-template-columns:1fr; }
  .inspector-col { position:static; }
  .inspector-card { max-height:none; }
}
</style>
