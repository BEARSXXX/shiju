<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import {
  Camera, CheckCircle2, Columns2, Cpu, FileCheck2, FileText, Film, Grid2x2Check,
  Image as ImageIcon, ImageUp, Info, LockKeyhole, ShieldAlert, ShieldCheck,
  SlidersHorizontal, Sparkles, Trash2
} from 'lucide-vue-next'
import { api } from '@runtime'
import { readImage } from './localFiles'
import {
  amplify, analyzeEla, backgroundNoise, checkScreenSize, errorLevels, metadataClues, readPixels,
  FLAT_BLOCK, MIN_BACKGROUND_BLOCKS, NOISE_SUSPICIOUS,
  type ElaCheck, type MetadataClue, type NoiseResult, type SizeCheck
} from './imageForensics'
import {
  captureCurrentVideoFrame, extractVideoFrames, formatDuration, inspectPdfFile, inspectVideoFile,
  type ForensicFinding, type PdfReport, type VideoFrame, type VideoReport
} from './mediaForensics'

type MediaKind = 'image' | 'video' | 'pdf'
type View = 'original' | 'noise' | 'ela'

interface AiModelScore {
  id: string
  label: string
  ai_score: number
}
interface AiDetectResponse {
  model: string
  models?: AiModelScore[]
  verdict: 'likely_ai' | 'uncertain' | 'likely_real'
  ai_score: number
  real_score: number
  frame_count: number
  per_frame: { ai_score: number; real_score: number }[]
  headline: string
  detail: string
  latency_ms: number
}
interface RichFinding extends ForensicFinding {
  aiMeter?: {
    aiScore: number
    realScore: number
    latencyMs: number
    model: string
    models: AiModelScore[]
  }
}

const CAPABILITIES = [
  { icon: Cpu, title: '国标 AI 标识 + 本机双模型识图', desc: '先查 GB 45438-2025 / C2PA 隐式标识，再由本机离线双 ViT 模型识别「去元数据」后的 AI 人物与场景。' },
  { icon: Grid2x2Check, title: '图片噪点热区与 ELA 对比', desc: '检测纯色截图噪点、修图元数据、原生分辨率，并对 JPG 做误差放大与原图并排对比。' },
  { icon: Film, title: '视频容器溯源与逐帧核查', desc: '解析 MP4/MOV/WebM 编码器与剪辑痕迹，自动抽取 6 帧胶片条，联动本机 AI 模型与像素取证。' },
  { icon: FileText, title: 'PDF 电子凭证防伪核验', desc: '检查回执/合同的编辑软件、二次修订（%%EOF）次数、时间戳差异、贴图伪造与脚本外链。' },
]

const STATE_ORDER: Record<ForensicFinding['state'], number> = { warn: 0, ok: 1, info: 2 }

const picker = ref<HTMLInputElement | null>(null)
const board = ref<HTMLCanvasElement | null>(null)
const videoEl = ref<HTMLVideoElement | null>(null)

const mediaKind = ref<MediaKind | null>(null)
const fileMeta = ref<{ name: string; type: string; bytes: number } | null>(null)
const previewUrl = ref('')

// 图片 & 视频单帧共享的像素取证状态
const photo = shallowRef<HTMLImageElement | null>(null)
const frameCompareUrl = ref('')
const size = shallowRef<SizeCheck | null>(null)
const noise = shallowRef<NoiseResult | null>(null)
const clues = shallowRef<MetadataClue[]>([])
const diff = shallowRef<ImageData | null>(null)
const elaCheck = shallowRef<ElaCheck | null>(null)
const view = ref<View>('original')
const compare = ref(true)
const gain = ref(20)

// 视频状态
const videoReport = shallowRef<VideoReport | null>(null)
const videoFrames = ref<VideoFrame[]>([])
const selectedFrameIdx = ref<number>(-1)
const frameBusy = ref(false)

// PDF 状态
const pdfReport = shallowRef<PdfReport | null>(null)

// 本机离线 ONNX AI 画面识别状态（图片单图 / 视频多帧共用，零 API 费用）
const aiResult = shallowRef<AiDetectResponse | null>(null)
const aiLoading = ref(false)
const aiNote = ref('')

const dragging = ref(false)
const status = ref(''), statusError = ref(false)
const busy = ref(false)
let loadId = 0

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB'
  if (bytes >= 1024) return Math.round(bytes / 1024) + ' KB'
  return bytes + ' B'
}
function formatType(mime: string, name = '') {
  const lower = name.toLowerCase()
  if (mime === 'application/pdf' || lower.endsWith('.pdf')) return 'PDF'
  if (mime === 'video/mp4' || lower.endsWith('.mp4')) return 'MP4'
  if (mime === 'video/quicktime' || lower.endsWith('.mov')) return 'MOV'
  if (mime === 'video/webm' || lower.endsWith('.webm')) return 'WebM'
  return ({ 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WebP' } as Record<string, string>)[mime] || '文件'
}
function detectKind(file: File): MediaKind | null {
  const lower = file.name.toLowerCase()
  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf'
  if (file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(lower)) return 'video'
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower)) return 'image'
  return null
}

const hasLoaded = computed(() => Boolean(mediaKind.value && fileMeta.value))
const canNoise = computed(() => {
  const n = noise.value
  const img = photo.value
  if (!n || !img) return false
  const totalBlocks = Math.floor(img.naturalWidth / FLAT_BLOCK) * Math.floor(img.naturalHeight / FLAT_BLOCK)
  const minRequired = Math.max(MIN_BACKGROUND_BLOCKS, Math.floor(totalBlocks * 0.08))
  return n.background >= minRequired
})
const canEla = computed(() => Boolean(diff.value))
const activeOriginalUrl = computed(() => mediaKind.value === 'video' ? frameCompareUrl.value : previewUrl.value)
const showSplit = computed(() => compare.value && view.value !== 'original' && Boolean(activeOriginalUrl.value))

const pixelFindings = computed<ForensicFinding[]>(() => {
  const image = photo.value
  if (!image) return []
  const list: ForensicFinding[] = []
  if (mediaKind.value === 'image') {
    for (const item of clues.value) {
      list.push({ category: '元数据与 AI 标识', state: item.suspicious ? 'warn' : 'ok', title: item.title, detail: item.detail, location: item.location, raw: item.raw })
    }
  }
  const w = image.naturalWidth, h = image.naturalHeight
  const s = size.value
  const scopePrefix = mediaKind.value === 'video' ? '视频画面' : '截图'
  if (s?.kind === 'native') {
    list.push({ category: `${scopePrefix}分辨率`, state: 'ok', title: `${scopePrefix}尺寸正常`, detail: `${w}×${h} 与${s.screen}原生尺寸一致。` })
  } else if (s?.kind === 'scaled') {
    list.push({
      category: `${scopePrefix}分辨率`,
      state: 'warn',
      title: `${scopePrefix}被等比缩放过`,
      detail: `${w}×${h} 宽高比与${s.screens.map(x => `${x.name}（${x.width}×${x.height}）`).join('或')}一致（约 ${s.percent}%），常见于修图或二次导出。`,
    })
  } else if (s?.kind === 'unknown') {
    list.push({ category: `${scopePrefix}分辨率`, state: 'info', title: `非常见整屏尺寸（${w}×${h}）`, detail: mediaKind.value === 'video' ? '实拍视频或裁剪画面可忽略此项。' : '若声称是手机整屏原截图可能被裁剪；实拍照片或扫描件可忽略。' })
  }
  const n = noise.value
  if (n && !canNoise.value) {
    list.push({ category: '纯色背景噪点', state: 'info', title: '纯色背景较少，不适用', detail: '仅针对含大面积纯色底的 App 截图/录屏（占比需 ≥ 8%）；渐变壁纸或实拍照片不适用。' })
  } else if (n) {
    const percent = (n.ratio * 100).toFixed(1)
    list.push(n.ratio >= NOISE_SUSPICIOUS && n.noisy >= 40
      ? { category: '纯色背景噪点', state: 'warn', title: `纯色背景存在 ${percent}% 异常色差噪点`, detail: `本该纯色的界面里 ${percent}% 的 8×8 区域混杂色差（真截图通常 < 0.5%），左侧「噪点分布」红块即异常处。` }
      : { category: '纯色背景噪点', state: 'ok', title: `纯色背景干净（色差 ${percent}%）`, detail: `${n.background} 个背景块中仅 ${n.noisy} 块有轻微波动，符合真实系统截图特征。` })
  }
  if (mediaKind.value === 'image' && fileMeta.value && fileMeta.value.type !== 'image/jpeg') {
    list.push({ category: 'ELA 误差分析', state: 'info', title: `${formatType(fileMeta.value.type, fileMeta.value.name)} 无损格式`, detail: 'ELA 误差分析仅适用 JPG；PNG 主要看元数据、分辨率与背景噪点。' })
  } else if (mediaKind.value === 'video') {
    // 视频帧来自 H.264/HEVC 视频编码而非 JPEG，不做 JPEG ELA 以免把正常视频帧误报为二次重压缩
  } else if (elaCheck.value?.suspicious) {
    list.push({
      category: 'ELA 误差分析',
      state: 'warn',
      title: `检测到局部重压缩异常高亮区（${elaCheck.value.clusters} 组连片块）`,
      detail: `在平滑背景区域检出 ${elaCheck.value.hotBlocks} 处异常亮度误差块（峰值达基线 ${elaCheck.value.ratio.toFixed(1)} 倍），说明该局部区域与整图压缩历史不一致，疑似后期贴图或改字重存。请对照左侧「误差分析图」中的明显亮块。`,
    })
  } else if (diff.value) {
    list.push({ category: 'ELA 误差分析', state: 'ok', title: 'ELA 重压缩分布整体均匀', detail: '未检测到明显的连片局部误差突变；仍可手动切到「误差分析图」目测核对关键数字。' })
  }
  return list
})

const aiFinding = computed<RichFinding | null>(() => {
  if (mediaKind.value !== 'image' && mediaKind.value !== 'video') return null
  if (aiLoading.value) {
    return {
      category: '本机 AI 画面识别',
      state: 'info',
      title: mediaKind.value === 'video' ? '正在本机批量分析视频关键帧…' : '正在本机运行双 ViT 视觉模型推理…',
      detail: '完全在本机离线运行开源视觉检测模型，不上传云端，通常只需几十到两百毫秒。',
    }
  }
  if (aiResult.value) {
    const r = aiResult.value
    const state: ForensicFinding['state'] = r.verdict === 'likely_ai' ? 'warn' : r.verdict === 'uncertain' ? 'info' : 'ok'
    return {
      category: '本机 AI 画面识别',
      state,
      title: r.headline,
      detail: r.detail,
      aiMeter: {
        aiScore: r.ai_score,
        realScore: r.real_score,
        latencyMs: r.latency_ms,
        model: r.model,
        models: r.models ?? [],
      },
    }
  }
  if (aiNote.value) {
    return {
      category: '本机 AI 画面识别',
      state: 'info',
      title: '本机模型未启用',
      detail: aiNote.value,
    }
  }
  return null
})

// 疑点（warn）自动排在最前面，一眼看到核心问题
const findings = computed<RichFinding[]>(() => {
  const base: RichFinding[] = mediaKind.value === 'image'
    ? [...pixelFindings.value]
    : mediaKind.value === 'video'
      ? [...(videoReport.value?.findings ?? []), ...pixelFindings.value]
      : mediaKind.value === 'pdf'
        ? [...(pdfReport.value?.findings ?? [])]
        : []
  if (aiFinding.value) base.push(aiFinding.value)
  return base.sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state])
})
const suspiciousCount = computed(() => findings.value.filter(f => f.state === 'warn').length)

function paint() {
  const canvas = board.value, image = photo.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx || !image) return
  if (view.value === 'ela' && diff.value) {
    ctx.putImageData(amplify(diff.value, gain.value), 0, 0)
    return
  }
  ctx.drawImage(image, 0, 0)
  if (view.value === 'noise' && noise.value) {
    ctx.fillStyle = 'rgba(255,255,255,.58)'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'rgba(214,40,40,.86)'
    const { noisyBlocks, columns } = noise.value
    for (const index of noisyBlocks) {
      const bx = index % columns, by = Math.floor(index / columns)
      ctx.fillRect(bx * FLAT_BLOCK, by * FLAT_BLOCK, FLAT_BLOCK, FLAT_BLOCK)
    }
  }
}
watch([view, gain, compare], () => { void nextTick(paint) })

function revokePreview() {
  if (previewUrl.value) { URL.revokeObjectURL(previewUrl.value); previewUrl.value = '' }
}
onBeforeUnmount(() => { loadId++; revokePreview() })

function clear() {
  loadId++
  revokePreview()
  mediaKind.value = null; fileMeta.value = null
  photo.value = null; frameCompareUrl.value = ''; size.value = null; noise.value = null; diff.value = null; elaCheck.value = null; clues.value = []
  videoReport.value = null; videoFrames.value = []; selectedFrameIdx.value = -1; frameBusy.value = false
  pdfReport.value = null
  aiResult.value = null; aiLoading.value = false; aiNote.value = ''
  status.value = ''; statusError.value = false; busy.value = false; view.value = 'original'
  if (picker.value) picker.value.value = ''
}

function open(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) void openFile(file)
}
function drop(event: DragEvent) {
  dragging.value = false
  const file = event.dataTransfer?.files[0]
  if (file) void openFile(file)
}
function paste(event: ClipboardEvent) {
  const file = event.clipboardData?.files[0]
  if (file) { event.preventDefault(); void openFile(file) }
}

function loadImageFromDataUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('视频帧解码失败。'))
    img.src = url
  })
}

async function analyzeFrame(frame: VideoFrame, index: number, currentLoad: number) {
  frameBusy.value = true
  try {
    const img = await loadImageFromDataUrl(frame.dataUrl)
    if (currentLoad !== loadId) return
    const pixels = readPixels(img)
    size.value = checkScreenSize(img.naturalWidth, img.naturalHeight)
    noise.value = backgroundNoise(pixels)
    diff.value = null
    elaCheck.value = null
    if (currentLoad !== loadId) return
    frameCompareUrl.value = frame.dataUrl
    photo.value = img
    selectedFrameIdx.value = index
    // 若该帧命中背景噪点异常，自动切到噪点热区并并排对比
    if (canNoise.value && noise.value.ratio >= NOISE_SUSPICIOUS && noise.value.noisy >= 40) view.value = 'noise'
    else view.value = 'original'
    await nextTick()
    paint()
  } finally {
    if (currentLoad === loadId) frameBusy.value = false
  }
}

async function grabCurrentFrame() {
  const video = videoEl.value
  if (!video || frameBusy.value) return
  const grabbed = captureCurrentVideoFrame(video)
  if (!grabbed) return
  videoFrames.value = [...videoFrames.value.slice(0, 6), grabbed]
  await analyzeFrame(grabbed, videoFrames.value.length - 1, loadId)
}

function encodeForAiModel(image: HTMLImageElement, maxSide = 512): string {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight, 1))
  const w = Math.max(1, Math.round(image.naturalWidth * scale))
  const h = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.drawImage(image, 0, 0, w, h)
  return canvas.toDataURL('image/jpeg', 0.90)
}

async function runLocalAiDetect(images: string[], currentLoad: number) {
  const payload = images.filter(Boolean).slice(0, 6)
  if (!payload.length) return
  aiLoading.value = true
  aiResult.value = null
  aiNote.value = ''
  try {
    const res = await api<AiDetectResponse>('/tools/ai-detect', 'POST', { images: payload }, 25000)
    if (currentLoad !== loadId) return
    aiResult.value = res
  } catch (e) {
    if (currentLoad !== loadId) return
    aiNote.value = e instanceof Error && e.message
      ? `${e.message}（元数据、分辨率、噪点与 ELA 核查不受影响）`
      : '当前未连接本机推理服务（纯前端离线版仅运行元数据、噪点与 ELA 取证）。'
  } finally {
    if (currentLoad === loadId) aiLoading.value = false
  }
}

async function openFile(file: File) {
  const kind = detectKind(file)
  if (!kind) {
    statusError.value = true
    status.value = '暂不支持该格式。请上传 PNG/JPG/WebP 图片、MP4/MOV/WebM 视频或 PDF 文档。'
    if (picker.value) picker.value.value = ''
    return
  }
  loadId++
  const current = loadId
  revokePreview()
  mediaKind.value = null; fileMeta.value = null
  photo.value = null; frameCompareUrl.value = ''; size.value = null; noise.value = null; diff.value = null; elaCheck.value = null; clues.value = []
  videoReport.value = null; videoFrames.value = []; selectedFrameIdx.value = -1; pdfReport.value = null
  aiResult.value = null; aiLoading.value = false; aiNote.value = ''
  view.value = 'original'
  busy.value = true; statusError.value = false

  try {
    if (kind === 'image') {
      status.value = '正在本机解析图片元数据与像素特征…'
      const image = await readImage(file)
      if (current !== loadId) return
      clues.value = await metadataClues(file)
      if (current !== loadId) return
      const pixels = readPixels(image)
      size.value = checkScreenSize(image.naturalWidth, image.naturalHeight)
      noise.value = backgroundNoise(pixels)
      if (file.type === 'image/jpeg') {
        diff.value = await errorLevels(image)
        elaCheck.value = analyzeEla(pixels, diff.value)
      }
      if (current !== loadId) return
      previewUrl.value = URL.createObjectURL(file)
      fileMeta.value = { name: file.name, type: file.type, bytes: file.size }
      mediaKind.value = 'image'
      photo.value = image
      // 命中噪点或 ELA 局部异常时，自动切到对应取证图并并排对比原图
      if (canNoise.value && noise.value.ratio >= NOISE_SUSPICIOUS && noise.value.noisy >= 40) view.value = 'noise'
      else if (elaCheck.value?.suspicious) view.value = 'ela'
      else view.value = 'original'
      status.value = ''
      await nextTick()
      paint()
      // 异步触发本机免费 ONNX 双模型视觉推理（不阻塞元数据与噪点/ELA首屏展示）
      const encoded = encodeForAiModel(image)
      if (encoded) void runLocalAiDetect([encoded], current)
      return
    }

    if (kind === 'pdf') {
      if (file.size > 64 * 1024 * 1024) throw new Error('PDF 超过 64 MB 检查上限，请换一份文件。')
      status.value = '正在本机静态解析 PDF 元数据与修订结构…'
      const report = await inspectPdfFile(file)
      if (current !== loadId) return
      pdfReport.value = report
      fileMeta.value = { name: file.name, type: file.type || 'application/pdf', bytes: file.size }
      mediaKind.value = 'pdf'
      status.value = ''
      return
    }

    if (file.size > 200 * 1024 * 1024) throw new Error('视频超过 200 MB 本机检查上限，请截取关键片段后再试。')
    status.value = '正在本机解析视频容器元数据并抽取关键帧…'
    const url = URL.createObjectURL(file)
    previewUrl.value = url

    const probe = document.createElement('video')
    probe.muted = true
    probe.playsInline = true
    probe.preload = 'auto'
    probe.src = url
    await new Promise<void>((resolve, reject) => {
      const ok = () => { cleanup(); resolve() }
      const fail = () => { cleanup(); reject(new Error('浏览器无法解码这段视频，请确认是常见 MP4/MOV/WebM 编码。')) }
      const cleanup = () => { probe.removeEventListener('loadeddata', ok); probe.removeEventListener('error', fail) }
      probe.addEventListener('loadeddata', ok, { once: true })
      probe.addEventListener('error', fail, { once: true })
      setTimeout(() => { cleanup(); resolve() }, 6000)
    })
    if (current !== loadId) return

    const report = await inspectVideoFile(file, {
      width: probe.videoWidth,
      height: probe.videoHeight,
      duration: probe.duration,
    })
    if (current !== loadId) return

    const frames = await extractVideoFrames(probe, 6)
    if (current !== loadId) return

    videoReport.value = report
    videoFrames.value = frames
    fileMeta.value = { name: file.name, type: file.type, bytes: file.size }
    mediaKind.value = 'video'
    status.value = ''
    if (frames.length) {
      await analyzeFrame(frames[0], 0, current)
      // 批量送入本机离线 ONNX 模型，逐帧识别 AI 生成画面特征
      void runLocalAiDetect(frames.map(f => f.dataUrl), current)
    }
  } catch (e) {
    if (current !== loadId) return
    revokePreview()
    if (picker.value) picker.value.value = ''
    statusError.value = true
    status.value = e instanceof Error && e.name !== 'EncodingError' ? e.message : '文件无法读取或解析。'
  } finally {
    if (current === loadId) busy.value = false
  }
}
</script>

<template>
  <section
    class="tool-panel material-panel"
    @dragenter.prevent="dragging = true"
    @dragover.prevent="dragging = true"
    @dragleave.self="dragging = false"
    @drop.prevent="drop"
    @paste="paste"
  >
    <!-- 顶部栏：未传文件时展示完整副标题；载入后收紧为紧凑单行，把首屏空间留给图与结论 -->
    <header class="tool-head" :class="{ compact: hasLoaded }">
      <div>
        <h2>材料真实性核查</h2>
        <p v-if="!hasLoaded" class="tool-head-sub">核查对方发来的转账截图、录屏/实拍视频或 PDF 电子回执是否存在篡改、二次保存或 AI 生成痕迹。</p>
      </div>
      <div class="head-right">
        <span class="tool-privacy-pill"><LockKeyhole :size="14"/>本机离线取证 · 不上传云端</span>
        <template v-if="hasLoaded">
          <button class="head-btn" @click="picker?.click()">换文件</button>
          <button class="head-btn" @click="clear"><Trash2 :size="14" aria-hidden="true"/>清空</button>
        </template>
      </div>
    </header>

    <input
      ref="picker"
      class="sr-file-input"
      aria-label="选择要检查的图片"
      type="file"
      accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm,application/pdf,.pdf,.mp4,.mov,.webm"
      @change="open"
    >

    <!-- 空状态：统一多模态上传区 + 4 项取证能力卡 -->
    <div v-if="!hasLoaded" class="mat-empty">
      <label class="upload-zone" :class="{ dragging }" @click="picker?.click()">
        <span class="upload-icon"><ImageUp :size="26"/></span>
        <span class="upload-title">点击上传待核查材料，或直接拖入 / Ctrl+V 粘贴</span>
        <div class="fmt-row">
          <span><ImageIcon :size="14"/>图片（PNG / JPG / WebP）</span>
          <span><Film :size="14"/>视频（MP4 / MOV / WebM）</span>
          <span><FileText :size="14"/>电子凭证（PDF）</span>
        </div>
        <span class="upload-hint">图片与视频请尽量用<b>原图/原文件</b>（微信转发压缩会抹掉部分元数据）；PDF 只做静态结构解析，绝不执行脚本。</span>
        <span class="upload-cta">选择要检查的文件</span>
      </label>

      <div class="cap-grid">
        <article v-for="cap in CAPABILITIES" :key="cap.title" class="cap-card">
          <span class="cap-icon"><component :is="cap.icon" :size="19"/></span>
          <div>
            <h3>{{ cap.title }}</h3>
            <p>{{ cap.desc }}</p>
          </div>
        </article>
      </div>
    </div>

    <!-- ===== 载入后：左右同屏取证工作台（左视图 / 右结论，一屏看完不留大块空白） ===== -->
    <div v-else class="studio-layout" :class="'mode-' + mediaKind">
      <!-- 左侧主视窗 -->
      <div class="studio-main">
        <!-- PDF 左侧：结构化电子档案表 -->
        <div v-if="mediaKind === 'pdf' && pdfReport" class="pdf-dossier">
          <div class="dossier-line">
            <span class="fmt-badge fmt-pdf">PDF {{ pdfReport.meta.version }}</span>
            <strong class="dossier-name" :title="fileMeta?.name">{{ fileMeta?.name }}</strong>
            <span v-if="fileMeta" class="dossier-spec">{{ formatBytes(fileMeta.bytes) }}</span>
          </div>
          <h3><FileCheck2 :size="16"/>PDF 元数据与结构档案</h3>
          <dl class="pdf-meta-grid">
            <div><dt>制作软件（Creator）</dt><dd>{{ pdfReport.meta.creator || '未填写' }}</dd></div>
            <div><dt>导出引擎（Producer）</dt><dd>{{ pdfReport.meta.producer || '未填写' }}</dd></div>
            <div><dt>创建时间</dt><dd>{{ pdfReport.meta.creationDate || '未记录' }}</dd></div>
            <div><dt>最后修改时间</dt><dd>{{ pdfReport.meta.modDate || '未记录' }}</dd></div>
            <div><dt>保存写入次数（%%EOF）</dt><dd :class="{ 'text-warn': pdfReport.meta.revisions > 1 }">{{ pdfReport.meta.revisions }} 次{{ pdfReport.meta.revisions > 1 ? '（存在二次修订）' : '（单次生成）' }}</dd></div>
            <div><dt>页面构成</dt><dd>{{ pdfReport.meta.pages }} 页 · {{ pdfReport.meta.fontCount }} 个字体 · {{ pdfReport.meta.imageCount }} 张图</dd></div>
            <div><dt>电子签章结构</dt><dd>{{ pdfReport.meta.hasSignature ? '包含数字签名字段（/Sig）' : '无数字签名字段' }}</dd></div>
            <div><dt>内嵌外链</dt><dd>{{ pdfReport.meta.urls.length ? `${pdfReport.meta.urls.length} 条（已隔离展示）` : '无' }}</dd></div>
          </dl>
        </div>

        <!-- 视频左侧：紧凑播放器 + 胶片条 -->
        <div v-if="mediaKind === 'video'" class="video-deck">
          <div class="video-player-wrap">
            <video ref="videoEl" class="video-player" :src="previewUrl" controls playsinline></video>
            <div class="video-bar">
              <span class="video-tip">拖动停在可疑画面，可抓取当前帧做下方背景噪点核查</span>
              <button class="tool-primary" :disabled="frameBusy" @click="grabCurrentFrame"><Camera :size="15"/>抓取当前帧</button>
            </div>
          </div>
          <div v-if="videoFrames.length" class="filmstrip-box">
            <div class="filmstrip-head">
              <span>关键帧胶片条（点选单帧查看下方背景噪点）</span>
              <small>{{ videoFrames.length }} 帧</small>
            </div>
            <div class="filmstrip">
              <button
                v-for="(frame, idx) in videoFrames"
                :key="idx"
                class="frame-thumb"
                :class="{ active: selectedFrameIdx === idx }"
                @click="analyzeFrame(frame, idx, loadId)"
              >
                <img :src="frame.dataUrl" :alt="frame.label">
                <span>
                  {{ frame.label }}
                  <em
                    v-if="aiResult?.per_frame?.[idx]"
                    class="frame-ai-tag"
                    :class="{ high: aiResult.per_frame[idx].ai_score >= 0.65 }"
                  >AI {{ Math.round(aiResult.per_frame[idx].ai_score * 100) }}%</em>
                </span>
              </button>
            </div>
          </div>
        </div>

        <!-- 图片 & 视频单帧：紧凑控制栏 + 视窗 -->
        <div v-if="photo && (mediaKind === 'image' || mediaKind === 'video')" class="visual-box">
          <div class="view-bar">
            <div class="tool-seg" role="group" aria-label="取证视图切换">
              <button :aria-pressed="view === 'original'" @click="view = 'original'">{{ mediaKind === 'video' ? '选中帧' : '原图' }}</button>
              <button v-if="canNoise" :aria-pressed="view === 'noise'" @click="view = 'noise'">噪点分布</button>
              <button v-if="canEla" :aria-pressed="view === 'ela'" @click="view = 'ela'">误差分析图</button>
            </div>
            <button
              v-if="view !== 'original'"
              class="split-toggle"
              :class="{ active: compare }"
              :aria-pressed="compare"
              @click="compare = !compare"
            >
              <Columns2 :size="15"/>{{ compare ? '并排对比中' : '并排对比原图' }}
            </button>
          </div>

          <div v-if="view === 'ela'" class="gain-bar">
            <label class="gain-label"><SlidersHorizontal :size="14"/>放大 <b>{{ gain }}×</b><input type="range" min="5" max="60" step="1" v-model.number="gain"></label>
            <div class="gain-presets">
              <button v-for="v in [10, 20, 40]" :key="v" :class="{ active: gain === v }" @click="gain = v">{{ v }}×</button>
            </div>
          </div>

          <div class="stage-grid" :class="{ split: showSplit }">
            <figure v-if="showSplit" class="stage-pane">
              <figcaption>原图对照</figcaption>
              <div class="ela-frame">
                <img :src="activeOriginalUrl" class="ela-board" alt="原图对照">
              </div>
            </figure>
            <figure class="stage-pane">
              <figcaption v-if="showSplit">{{ view === 'noise' ? '纯色背景噪点热区' : `ELA 误差分析图（${gain}×）` }}</figcaption>
              <div class="ela-frame" :class="{ dark: view === 'ela' }">
                <canvas ref="board" class="ela-board" :width="photo.naturalWidth" :height="photo.naturalHeight" :aria-label="{ original: '原图', noise: '噪点分布图', ela: '误差分析图' }[view]"></canvas>
              </div>
            </figure>
          </div>

          <p v-if="view === 'noise'" class="legend-bar">
            <span class="swatch swatch-red"></span>
            <span>红块 = 本该纯色却出现色差的 8×8 区域。真截图几乎无红块；成片标红常见于 AI 涂改或修图重导。</span>
          </p>
          <p v-else-if="view === 'ela'" class="legend-bar">
            <span class="swatch swatch-ela"></span>
            <span>颜色越亮，表示这一块和原图其他地方的“新旧程度”差得越多。没改过的图整体明暗均匀；如果唯独金额、姓名或日期周围亮成一块补丁，就很可能是后期 P 过的。</span>
          </p>

          <details v-if="view === 'ela'" class="ela-help">
            <summary>怎么看懂这张「误差分析图」？（30 秒看明白）</summary>
            <ul class="ela-steps">
              <li><b>正常图长什么样：</b>整张图是一起保存的，所以同类地方（比如白底、同样大小的文字）明暗程度差不多，没有哪一小块特别扎眼。</li>
              <li><b>P 过的图长什么样：</b>如果有人把金额、收款人或日期单独擦掉重填，这一小块是“后来贴上去的”，工具再压一次时它的变化和周围不一样，画面上就会<b>单独亮成一块发光补丁</b>。</li>
              <li><b>注意别误判：</b>按钮边线、彩色字边缘本身就会微微发亮，这属于正常现象；重点是<b>拿同一种文字横向比</b>，看有没有哪几个数字明显亮得不一样。</li>
            </ul>
          </details>
        </div>
      </div>

      <!-- 右侧固定取证报告栏：档案 + 总评 + 分项卡片（疑点置顶） -->
      <aside class="studio-report" aria-live="polite">
        <div class="report-card">
          <div class="file-meta-bar">
            <span class="fmt-badge" :class="'fmt-' + mediaKind">{{ formatType(fileMeta?.type || '', fileMeta?.name || '') }}</span>
            <strong class="dossier-name" :title="fileMeta?.name">{{ fileMeta?.name }}</strong>
            <div class="meta-pills">
              <span v-if="mediaKind === 'image' && photo">{{ photo.naturalWidth }}×{{ photo.naturalHeight }}</span>
              <span v-else-if="mediaKind === 'video' && videoReport">{{ videoReport.meta.width }}×{{ videoReport.meta.height }} · {{ formatDuration(videoReport.meta.durationSec) }}</span>
              <span v-else-if="mediaKind === 'pdf' && pdfReport">{{ pdfReport.meta.pages }} 页 · {{ pdfReport.meta.revisions }} 次写入</span>
              <span v-if="fileMeta">{{ formatBytes(fileMeta.bytes) }}</span>
            </div>
          </div>

          <div class="compact-verdict" :class="suspiciousCount ? 'warn' : 'ok'">
            <ShieldAlert v-if="suspiciousCount" :size="22"/>
            <ShieldCheck v-else :size="22"/>
            <div>
              <strong>{{ suspiciousCount ? `发现 ${suspiciousCount} 处疑点` : '未发现明显篡改痕迹' }}</strong>
              <p>{{ suspiciousCount ? '疑点项已置顶，可对照左侧画面核查；涉及转账请在官方 App 查账。' : '压缩或重存可能抹去痕迹，涉及钱款仍请以官方 App 账单为准。' }}</p>
            </div>
          </div>

          <h3 class="section-label"><Sparkles :size="15"/>分项核查详情</h3>
          <div class="findings-stack">
            <article v-for="(item, i) in findings" :key="i" class="finding-card" :class="'state-' + item.state">
              <div class="finding-top">
                <span class="finding-cat">{{ item.category }}</span>
                <span class="finding-pill" :class="'pill-' + item.state">
                  <ShieldAlert v-if="item.state === 'warn'" :size="12"/>
                  <CheckCircle2 v-else-if="item.state === 'ok'" :size="12"/>
                  <Info v-else :size="12"/>
                  {{ item.state === 'warn' ? '疑点' : item.state === 'ok' ? '正常' : '说明' }}
                </span>
              </div>
              <h4>{{ item.title }}</h4>
              <p>{{ item.detail }}</p>
              <div v-if="item.aiMeter" class="ai-meter-box">
                <div class="ai-meter-head">
                  <span>AI 生成倾向 <b>{{ (item.aiMeter.aiScore * 100).toFixed(1) }}%</b></span>
                  <span>真实倾向 {{ (item.aiMeter.realScore * 100).toFixed(1) }}%</span>
                </div>
                <div class="ai-meter-track" role="img" :aria-label="`AI 生成倾向 ${(item.aiMeter.aiScore * 100).toFixed(1)}%`">
                  <div
                    class="ai-meter-fill"
                    :class="'fill-' + item.state"
                    :style="{ width: Math.max(4, Math.min(100, item.aiMeter.aiScore * 100)) + '%' }"
                  ></div>
                </div>
                <div class="ai-meter-meta">
                  <span v-for="m in item.aiMeter.models" :key="m.id">{{ m.label }}：{{ (m.ai_score * 100).toFixed(1) }}%</span>
                  <span class="ai-latency">本机离线推理 {{ item.aiMeter.latencyMs }} ms</span>
                </div>
              </div>
              <div v-if="item.raw || item.location" class="raw-evidence">
                <span v-if="item.location" class="raw-loc">存放位置：{{ item.location }}</span>
                <code v-if="item.raw">{{ item.raw }}</code>
              </div>
            </article>
          </div>
        </div>
      </aside>
    </div>

    <p v-if="status" role="status" class="tool-status-bar" :class="{ 'is-error': statusError }">{{ status }}</p>
  </section>
</template>

<style scoped>
.tool-head.compact { margin-bottom:14px; padding-bottom:12px; align-items:center; }
.head-right { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.head-btn { display:inline-flex; align-items:center; gap:5px; padding:6px 11px; font-size:15.5px; }

.mat-empty { display:grid; gap:16px; }
.fmt-row { display:flex; flex-wrap:wrap; justify-content:center; gap:8px; margin:2px 0; }
.fmt-row span { display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:999px; background:#fff; border:1px solid #cbd9de; font-size:15px; color:#2b4a57; font-weight:500; }
.cap-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.cap-card { display:flex; gap:12px; align-items:flex-start; padding:14px 16px; border-radius:12px; background:#f6f9f9; border:1px solid #dce5e8; }
.cap-icon { flex:none; width:36px; height:36px; border-radius:9px; display:grid; place-items:center; background:#e3eeec; color:#234c5c; }
.cap-card h3 { margin:0 0 4px; font-size:16.5px; color:#1d3b46; }
.cap-card p { margin:0; font-size:15.5px; line-height:1.55; color:#536a76; }

/* 核心：左右两栏单屏取证工作台 */
.studio-layout { display:grid; grid-template-columns:minmax(0,1.22fr) minmax(300px,0.78fr); gap:16px; align-items:start; }
.studio-layout.mode-pdf { grid-template-columns:minmax(0,1fr) minmax(320px,1fr); }
.studio-main { min-width:0; display:grid; gap:12px; }
.studio-report { position:sticky; top:12px; min-width:0; }
.report-card { display:grid; gap:11px; padding:14px; border-radius:12px; background:#f7fafa; border:1px solid #d5e0e3; max-height:78vh; overflow:auto; }

.file-meta-bar { display:grid; gap:6px; padding-bottom:10px; border-bottom:1px solid #e0e9ec; }
.file-meta-bar .fmt-badge { justify-self:start; }
.meta-pills { display:flex; flex-wrap:wrap; gap:6px; }
.meta-pills span { font-size:14px; color:#556d79; padding:2px 7px; border-radius:5px; background:#fff; border:1px solid #d8e3e6; font-family:ui-monospace,Consolas,monospace; }
.fmt-badge { padding:2px 8px; border-radius:5px; background:#244b5b; color:#fff; font-size:13px; font-weight:600; letter-spacing:.04em; }
.fmt-badge.fmt-video { background:#4b3d75; }
.fmt-badge.fmt-pdf { background:#9d3d2f; }
.dossier-name { font-size:16px; color:#1d3a45; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dossier-line { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.dossier-spec { font-size:14.5px; color:#58707c; padding:2px 8px; border-radius:5px; background:#fff; border:1px solid #dce5e7; font-family:ui-monospace,Consolas,monospace; }

.compact-verdict { display:flex; gap:10px; align-items:flex-start; padding:11px 13px; border-radius:10px; border:1px solid; }
.compact-verdict svg { flex:none; margin-top:1px; }
.compact-verdict strong { display:block; font-size:17.5px; line-height:1.3; margin-bottom:3px; }
.compact-verdict p { margin:0; font-size:15px; line-height:1.55; }
.compact-verdict.ok { background:#ecf6f0; border-color:#b8d7c5; color:#1f4e37; }
.compact-verdict.warn { background:#fbece6; border-color:#dfa994; color:#742e16; }

/* 左侧视觉分析区 */
.visual-box { display:grid; gap:10px; padding:12px; border-radius:12px; background:#f5f8f9; border:1px solid #d7e2e5; }
.view-bar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; }
.split-toggle { display:inline-flex; align-items:center; gap:5px; padding:6px 11px; font-size:15px; border-radius:8px; }
.split-toggle.active { background:#e4f1ec; border-color:#5a917c; color:#1c4c39; font-weight:500; }

.gain-bar { display:flex; flex-wrap:wrap; align-items:center; gap:10px; padding:8px 12px; border-radius:9px; background:#fff; border:1px solid #d8e2e5; }
.tool-panel label.gain-label { display:flex; align-items:center; gap:8px; margin:0; flex:1 1 200px; font-size:15px; font-weight:500; color:#2b4855; }
.gain-label b { min-width:34px; color:#1e3f4d; font-family:ui-monospace,Consolas,monospace; }
.gain-label input[type=range] { flex:1 1 auto; padding:0; border:0; background:none; accent-color:#285465; }
.gain-presets { display:flex; gap:4px; }
.gain-presets button { padding:3px 9px; font-size:14.5px; border-radius:6px; }
.gain-presets button.active { background:#285465; color:#fff; border-color:#285465; }

.stage-grid { display:grid; grid-template-columns:1fr; gap:10px; }
.stage-grid.split { grid-template-columns:repeat(2,minmax(0,1fr)); }
.stage-pane { margin:0; display:grid; gap:5px; align-content:start; }
.stage-pane figcaption { font-size:14.5px; font-weight:600; color:#48616e; text-align:center; }
.ela-frame { border:1px solid #cbd7dc; border-radius:10px; padding:8px; background:#e9eff1; display:grid; place-items:center; }
.ela-frame.dark { background:#10161a; border-color:#25333b; }
.ela-board { display:block; max-width:100%; max-height:60vh; margin:0 auto; border-radius:4px; }

.legend-bar { display:flex; align-items:flex-start; gap:8px; margin:0; padding:8px 11px; border-radius:8px; background:#fff; border:1px solid #dde6e8; font-size:14.5px; color:#49616d; line-height:1.55; }
.swatch { flex:none; width:12px; height:12px; border-radius:3px; margin-top:3px; }
.swatch-red { background:#d62828; }
.swatch-ela { background:linear-gradient(135deg,#111 20%,#7ad1ff 70%,#fff 100%); border:1px solid #8ea3ae; }

/* 视频播放与胶片条 */
.video-deck { display:grid; gap:10px; }
.video-player-wrap { padding:10px; border-radius:12px; background:#141d22; border:1px solid #2b3c45; display:grid; gap:8px; }
.video-player { display:block; width:100%; max-height:40vh; border-radius:7px; background:#000; }
.video-bar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; }
.video-tip { font-size:14.5px; color:#c8d6dc; }
.video-bar button { display:inline-flex; align-items:center; gap:5px; padding:6px 12px; font-size:15px; }
.filmstrip-box { padding:10px 12px; border-radius:11px; background:#f5f8f9; border:1px solid #d8e2e5; display:grid; gap:8px; }
.filmstrip-head { display:flex; align-items:center; justify-content:space-between; font-size:15px; font-weight:600; color:#2b4855; }
.filmstrip-head small { font-weight:400; color:#5c727e; }
.filmstrip { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:6px; }
.tool-panel button.frame-thumb { padding:3px; border-radius:7px; background:#fff; border:2px solid #d5e0e3; display:grid; gap:3px; text-align:center; overflow:hidden; }
.tool-panel button.frame-thumb.active { border-color:#244c5c; background:#e8f2f5; }
.frame-thumb img { width:100%; height:54px; object-fit:cover; border-radius:4px; display:block; }
.frame-thumb span { display:flex; align-items:center; justify-content:space-between; gap:3px; font-size:13px; color:#3b5461; font-family:ui-monospace,Consolas,monospace; }
.frame-ai-tag { font-style:normal; font-size:13px; padding:0 4px; border-radius:4px; background:#e7eff2; color:#3a5865; }
.frame-ai-tag.high { background:#f8dfd5; color:#9d3719; font-weight:700; }

/* PDF 电子档案表 */
.pdf-dossier { padding:14px 16px; border-radius:12px; background:#f7fafa; border:1px solid #d5e0e3; display:grid; gap:10px; }
.pdf-dossier h3 { margin:0; font-size:16.5px; display:flex; align-items:center; gap:6px; color:#1f3d48; }
.pdf-meta-grid { margin:0; display:grid; gap:8px; }
.pdf-meta-grid>div { padding:8px 11px; border-radius:8px; background:#fff; border:1px solid #e1eaec; }
.pdf-meta-grid dt { font-size:13px; color:#607682; margin-bottom:2px; }
.pdf-meta-grid dd { margin:0; font-size:15.5px; font-weight:500; color:#1d3a45; word-break:break-word; }
.pdf-meta-grid dd.text-warn { color:#a84122; font-weight:600; }

/* 右侧分项核查卡片（单列紧凑，疑点置顶） */
.section-label { display:flex; align-items:center; gap:6px; margin:2px 0 0; font-size:16px; color:#213e49; }
.findings-stack { display:grid; gap:9px; }
.finding-card { padding:11px 13px; border-radius:10px; border:1px solid #d5e0e3; background:#fff; display:grid; gap:4px; }
.finding-card.state-warn { background:#fef6f2; border-color:#e2b39f; border-left:4px solid #b55233; }
.finding-card.state-ok { background:#f8fcf9; border-color:#cde0d4; border-left:4px solid #3c7d5a; }
.finding-card.state-info { background:#fff; border-left:4px solid #8ea6b0; }
.finding-top { display:flex; align-items:center; justify-content:space-between; gap:6px; }
.finding-cat { font-size:13px; font-weight:600; color:#5a717d; }
.finding-pill { display:inline-flex; align-items:center; gap:3px; padding:1px 7px; border-radius:999px; font-size:13px; font-weight:600; }
.pill-warn { background:#b55233; color:#fff; }
.pill-ok { background:#e0f1e7; color:#1f583a; }
.pill-info { background:#e6eef1; color:#3c5866; }
.finding-card h4 { margin:0; font-size:16px; color:#1d3a45; line-height:1.35; }
.finding-card p { margin:0; font-size:14.5px; line-height:1.55; color:#4a626e; }
.raw-evidence { margin-top:4px; padding:7px 9px; border-radius:7px; background:#1c2a31; color:#e2eef2; display:grid; gap:4px; }
.raw-loc { font-size:13px; color:#9ec5cf; font-weight:600; }
.raw-evidence code { font-family:ui-monospace,Consolas,monospace; font-size:13px; line-height:1.5; color:#f4f9fa; word-break:break-all; white-space:pre-wrap; }

.ai-meter-box { margin-top:5px; padding:8px 10px; border-radius:8px; background:#f4f8f9; border:1px solid #d9e4e8; display:grid; gap:6px; }
.finding-card.state-warn .ai-meter-box { background:#fffaf7; border-color:#ecc6b6; }
.ai-meter-head { display:flex; justify-content:space-between; align-items:center; font-size:14px; color:#3b5663; }
.ai-meter-head b { font-family:ui-monospace,Consolas,monospace; color:#1c3b47; }
.ai-meter-track { height:8px; border-radius:999px; background:#dce6ea; overflow:hidden; }
.ai-meter-fill { height:100%; border-radius:999px; transition:width .25s ease; }
.ai-meter-fill.fill-warn { background:linear-gradient(90deg,#d97248,#b53b1f); }
.ai-meter-fill.fill-info { background:linear-gradient(90deg,#c59a38,#b37920); }
.ai-meter-fill.fill-ok { background:linear-gradient(90deg,#529972,#357753); }
.ai-meter-meta { display:flex; flex-wrap:wrap; gap:5px 10px; font-size:13px; color:#57707d; font-family:ui-monospace,Consolas,monospace; }
.ai-latency { color:#2d6552; font-weight:600; }

.ela-help { padding:9px 12px; border-radius:8px; background:#fff; border:1px solid #d8e2e5; font-size:15px; color:#445c68; }
.ela-help summary { cursor:pointer; font-weight:600; color:#21404c; }
.ela-steps { margin:8px 0 2px; padding-left:18px; display:grid; gap:6px; line-height:1.65; }
.ela-steps b { color:#1e3a46; }

@media(max-width:980px) {
  .studio-layout,.studio-layout.mode-pdf { grid-template-columns:1fr; }
  .studio-report { position:static; }
  .report-card { max-height:none; }
  .filmstrip { grid-template-columns:repeat(3,minmax(0,1fr)); }
}
@media(max-width:640px) {
  .cap-grid,.stage-grid.split { grid-template-columns:1fr; }
}
</style>
