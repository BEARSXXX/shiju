<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ArrowRight, Building2, Check, Copy, ExternalLink, Eye, Globe, ImageUp, Link2, LockKeyhole,
  Maximize2, QrCode, Radar, ShieldAlert, ShieldCheck, Trash2, X
} from 'lucide-vue-next'
import jsQR from 'jsqr'
import { api } from '@runtime'
import { readImage } from './localFiles'
import { classifyQrPayload, inspectUrl } from './urlRules'
import { siteHandoff, urlPreviewHandoff } from './handoff'
import { syncThreatBookQuotas, threatbookState, type ThreatBookQuotas } from './threatbookState'

interface DetectedQr {
  data: string
  box: { x: number; y: number; w: number; h: number }
}

interface SafeWebPreview {
  blocked_download: boolean
  render_mode?: 'headless' | 'static' | 'blocked'
  screenshot_data_url?: string
  status_code: number
  final_url: string
  final_host: string
  content_type: string
  download_filename: string
  redirects: { url: string; status: number }[]
  title: string
  text_preview: string
  sanitized_html: string
  links: { text: string; href: string; host: string }[]
  sensitive_fields: string[]
  stats: { scripts_stripped: number; iframes_stripped: number; forms_disabled: number }
  meta_refresh: string
  truncated?: boolean
}

interface HostThreatIntel {
  kind: 'ip' | 'domain'
  api_name: string
  resource: string
  cached: boolean
  is_malicious: boolean
  severity: string
  severity_cn: string
  confidence: string
  confidence_cn: string
  judgments: string[]
  tags: string[]
  location: string
  carrier: string
  asn: string
  update_time: string
  permalink: string
  quotas?: ThreatBookQuotas
}

const props = withDefaults(defineProps<{ mode?: 'qr' | 'url'; embedded?: boolean }>(), { mode: 'qr' })
const emit = defineEmits<{ 'open-tool': [id: string] }>()

const input = ref('')
const content = ref('')
const status = ref('')
const dragging = ref(false)
const fileName = ref('')
const qrCodes = ref<DetectedQr[]>([])
const activeQrIndex = ref(0)
const previewCanvas = ref<HTMLCanvasElement | null>(null)
const copiedHotline = ref('')

// 主动触发的隔离区网页内容预览状态（默认零请求，用户主动点击才由本地后端隔离抓取与渲染）
const webBusy = ref(false)
const webError = ref('')
const webPreview = ref<SafeWebPreview | null>(null)
const webTab = ref<'shot' | 'text' | 'links' | 'html'>('shot')
const zoomShot = ref(false)
const canProxyPreview = location.protocol !== 'file:' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)

// 按需触发的微步域名失陷 / IP 信誉查询（严格手动点击才调用，保护每月 20 次免费额度）
const hostIntelBusy = ref(false)
const hostIntelError = ref('')
const hostIntel = ref<HostThreatIntel | null>(null)
let hostIntelReqId = 0

let request = 0
let webReqId = 0
let lastImage: HTMLImageElement | null = null
let lastScale = 1
let lastDrawRatio = 1

function resetWebPreview() {
  webReqId++
  webBusy.value = false
  webError.value = ''
  webPreview.value = null
  webTab.value = 'shot'
  zoomShot.value = false
  hostIntelReqId++
  hostIntelBusy.value = false
  hostIntelError.value = ''
  hostIntel.value = null
}

function reset() {
  request++
  content.value = ''
  status.value = ''
  fileName.value = ''
  qrCodes.value = []
  activeQrIndex.value = 0
  lastImage = null
  resetWebPreview()
}
function clear() {
  input.value = ''
  reset()
}
function consumeUrlHandoff() {
  if (props.mode !== 'url' || !urlPreviewHandoff.value) return
  const target = urlPreviewHandoff.value
  urlPreviewHandoff.value = ''
  reset()
  input.value = target
  content.value = target
}
onMounted(consumeUrlHandoff)
onActivated(consumeUrlHandoff)
onBeforeUnmount(clear)

function preview() {
  reset()
  content.value = input.value.trim()
}

function inspectChildLink(href: string) {
  resetWebPreview()
  if (props.mode === 'url') input.value = href
  content.value = href
}

async function scan(event: Event) {
  const picker = event.target as HTMLInputElement
  const file = picker.files?.[0]
  picker.value = ''
  if (!file) return
  await scanFile(file)
}
function drop(event: DragEvent) {
  dragging.value = false
  const file = event.dataTransfer?.files[0]
  if (file) void scanFile(file)
}
function paste(event: ClipboardEvent) {
  const file = event.clipboardData?.files[0]
  if (file) {
    event.preventDefault()
    void scanFile(file)
  }
}

function drawPreviewCanvas() {
  const canvas = previewCanvas.value
  const img = lastImage
  if (!canvas || !img) return
  const maxW = 540
  const maxH = 380
  const drawScale = Math.min(1, maxW / img.width, maxH / img.height)
  canvas.width = Math.max(1, Math.round(img.width * drawScale))
  canvas.height = Math.max(1, Math.round(img.height * drawScale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  const ratio = drawScale / lastScale
  lastDrawRatio = ratio
  for (const [i, item] of qrCodes.value.entries()) {
    const isSel = i === activeQrIndex.value
    const x = item.box.x * ratio
    const y = item.box.y * ratio
    const w = item.box.w * ratio
    const h = item.box.h * ratio
    ctx.strokeStyle = isSel ? '#c24124' : '#2b6476'
    ctx.lineWidth = isSel ? 3 : 2
    ctx.strokeRect(x, y, w, h)
    ctx.fillStyle = isSel ? 'rgba(194, 65, 36, 0.14)' : 'rgba(43, 100, 118, 0.10)'
    ctx.fillRect(x, y, w, h)
    if (qrCodes.value.length > 1) {
      ctx.fillStyle = isSel ? '#c24124' : '#2b6476'
      ctx.fillRect(x, Math.max(0, y - 22), 48, 22)
      ctx.fillStyle = '#fff'
      ctx.font = 'bold 12px sans-serif'
      ctx.fillText(`码 #${i + 1}`, x + 6, Math.max(15, y - 7))
    }
  }
}

function onCanvasClick(event: MouseEvent) {
  if (qrCodes.value.length <= 1 || !previewCanvas.value) return
  const rect = previewCanvas.value.getBoundingClientRect()
  const cx = (event.clientX - rect.left) * (previewCanvas.value.width / rect.width)
  const cy = (event.clientY - rect.top) * (previewCanvas.value.height / rect.height)
  for (const [i, item] of qrCodes.value.entries()) {
    const x = item.box.x * lastDrawRatio
    const y = item.box.y * lastDrawRatio
    const w = item.box.w * lastDrawRatio
    const h = item.box.h * lastDrawRatio
    if (cx >= x && cx <= x + w && cy >= y && cy <= y + h) {
      selectQr(i)
      return
    }
  }
}

function selectQr(index: number) {
  activeQrIndex.value = index
  content.value = qrCodes.value[index]?.data || ''
  resetWebPreview()
  drawPreviewCanvas()
}

async function scanFile(file: File) {
  input.value = ''
  reset()
  const current = request
  status.value = '正在隔离内存解码二维码…'
  try {
    const image = await readImage(file)
    if (current !== request) return
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1800 / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('此浏览器无法读取图片。')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)

    // 单图支持识别最多 4 个二维码
    const found: DetectedQr[] = []
    for (let round = 0; round < 4; round++) {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const code = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' })
      if (!code?.data) break
      const pts = [
        code.location.topLeftCorner,
        code.location.topRightCorner,
        code.location.bottomLeftCorner,
        code.location.bottomRightCorner,
      ]
      const xs = pts.map(p => p.x)
      const ys = pts.map(p => p.y)
      const x = Math.max(0, Math.floor(Math.min(...xs) - 4))
      const y = Math.max(0, Math.floor(Math.min(...ys) - 4))
      const w = Math.min(canvas.width - x, Math.ceil(Math.max(...xs) - Math.min(...xs) + 8))
      const h = Math.min(canvas.height - y, Math.ceil(Math.max(...ys) - Math.min(...ys) + 8))
      found.push({ data: code.data, box: { x, y, w, h } })
      ctx.fillStyle = '#fff'
      ctx.fillRect(x, y, w, h)
    }

    if (!found.length) throw new Error('没有读到二维码。可裁剪到单个清晰的码，四周保留白边，再试一次。')
    fileName.value = file.name
    lastImage = image
    lastScale = scale
    qrCodes.value = found
    activeQrIndex.value = 0
    content.value = found[0].data
    status.value = ''
    await nextTick()
    if (current === request) drawPreviewCanvas()
  } catch (e) {
    if (current === request) {
      status.value = e instanceof Error && e.name !== 'EncodingError' ? e.message : '图片无法读取，请换一张。'
    }
  }
}

const parsed = computed(() => inspectUrl(content.value))
const payloadInfo = computed(() => content.value ? classifyQrPayload(content.value, parsed.value) : null)
const officialCard = computed(() => parsed.value?.spoofedOrg ?? parsed.value?.officialOrg ?? null)
const targetHostIsIp = computed(() => {
  const h = (webPreview.value?.final_host || parsed.value?.host || '').replace(/^\[|\]$/g, '')
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(h) || h.includes(':')
})
const hostQuotaLeft = computed(() =>
  targetHostIsIp.value ? threatbookState.quotas.ip_reputation : threatbookState.quotas.dns
)

const safeDisplayContent = computed(() => {
  const raw = content.value
  if (!raw) return ''
  const p = parsed.value
  if (!p) return raw
  if (!p.web) {
    return `${p.scheme}//…（非网页指令已折叠，如需核对请展开下方「原始内容」）`
  }
  const qStr = p.query.length
    ? '?' + p.query.map(q => `${q.key}=${q.sensitive ? '***已隐藏***' : q.value}`).join('&')
    : ''
  const hashStr = p.fragment ? '#***已隐藏***' : ''
  const portStr = p.port && !p.port.includes('默认') && p.port !== '未指定' ? `:${p.port}` : ''
  return `${p.scheme}//${p.host}${portStr}${p.path}${qStr}${hashStr}`
})

async function fetchIsolatedPage() {
  if (!parsed.value?.web || webBusy.value) return
  if (!canProxyPreview) {
    webError.value = '当前为单文件离线版，仅支持静态域名与规则检查；隔离区网页实景预览需在本地网页服务中运行。'
    return
  }
  const current = ++webReqId
  webBusy.value = true
  webError.value = ''
  webPreview.value = null
  try {
    const res = await api<SafeWebPreview>('/tools/safe-preview', 'POST', { url: content.value }, 25000)
    if (current !== webReqId) return
    webPreview.value = res
    webTab.value = res.blocked_download ? 'text' : res.screenshot_data_url ? 'shot' : 'html'
  } catch (e) {
    if (current === webReqId) {
      webError.value = e instanceof Error ? e.message : '未能获取该网页的隔离预览。'
    }
  } finally {
    if (current === webReqId) webBusy.value = false
  }
}

async function copyText(num: string) {
  try {
    await navigator.clipboard.writeText(num)
    copiedHotline.value = num
    window.setTimeout(() => { if (copiedHotline.value === num) copiedHotline.value = '' }, 1800)
  } catch { /* ignore */ }
}

function openExternal(url: string) {
  if (!url) return
  window.open(url, '_blank', 'noopener,noreferrer')
}

async function queryHostThreatIntel() {
  const target = webPreview.value?.final_host || parsed.value?.host || ''
  if (!target || hostIntelBusy.value) return
  if (!canProxyPreview) {
    hostIntelError.value = '当前为单文件离线版，微步威胁情报查询需在本机网页服务中运行。'
    return
  }
  const current = ++hostIntelReqId
  hostIntelBusy.value = true
  hostIntelError.value = ''
  try {
    const res = await api<HostThreatIntel>('/tools/threatbook/host', 'POST', { target }, 20000)
    if (current !== hostIntelReqId) return
    hostIntel.value = res
    syncThreatBookQuotas(res.quotas)
  } catch (e) {
    if (current === hostIntelReqId) {
      hostIntelError.value = e instanceof Error ? e.message : '微步威胁情报查询失败，请稍后重试。'
    }
  } finally {
    if (current === hostIntelReqId) hostIntelBusy.value = false
  }
}

function sendToChannelCheck() {
  if (!content.value) return
  siteHandoff.value = webPreview.value?.final_url || content.value
  emit('open-tool', 'channel')
}
</script>

<template>
  <section
    class="qr-preview"
    :class="{ 'tool-panel': !props.embedded }"
    @dragenter.prevent="props.mode === 'qr' && (dragging = true)"
    @dragover.prevent="props.mode === 'qr' && (dragging = true)"
    @dragleave.self="dragging = false"
    @drop.prevent="props.mode === 'qr' && drop($event)"
    @paste="props.mode === 'qr' && paste($event)"
  >
    <h2 v-if="!props.embedded">二维码与链接预览</h2>

    <div class="qr-workspace">
      <!-- 顶部输入 / 预览控制区（通栏排布，不再挤占下半部分报告宽度） -->
      <template v-if="props.mode === 'qr'">
        <!-- 未载入二维码：居中大气拖放上传区 -->
        <label v-if="!qrCodes.length" class="drop-card hero-drop" :class="{ dragging }">
          <span class="drop-icon"><ImageUp :size="26"/></span>
          <span class="drop-title">点击选择二维码图片，或直接拖入 / Ctrl+V 粘贴</span>
          <span class="drop-sub">支持单图识别多个二维码截图（PNG / JPG / WebP，16 MB 以内）</span>
          <span class="drop-pill"><LockKeyhole :size="13"/>只解码内容，绝不自动跳转</span>
          <input type="file" class="sr-file" aria-label="二维码图片" accept="image/png,image/jpeg,image/webp" @change="scan">
        </label>

        <!-- 已载入二维码：顶部横向双栏预览卡片（左图红框 + 右侧控制与双码切换），下方全宽报告 -->
        <header v-else class="qr-stage-bar" :class="{ dragging }">
          <div class="canvas-wrap">
            <canvas
              ref="previewCanvas"
              class="qr-canvas"
              :class="{ clickable: qrCodes.length > 1 }"
              @click="onCanvasClick"
            ></canvas>
          </div>
          <div class="qr-meta-col">
            <div class="qr-meta-top">
              <div class="qr-file-line">
                <span class="stage-badge">识别到 {{ qrCodes.length }} 个二维码</span>
                <span class="stage-file" :title="fileName">{{ fileName || '已解码图片' }}</span>
              </div>
              <div class="qr-top-btns">
                <label class="swap-btn">
                  <ImageUp :size="14"/><span>更换图片</span>
                  <input type="file" class="sr-file" aria-label="二维码图片" accept="image/png,image/jpeg,image/webp" @change="scan">
                </label>
                <button type="button" class="stage-clear" @click="clear"><Trash2 :size="14"/>清空</button>
              </div>
            </div>

            <div v-if="qrCodes.length > 1" class="qr-switcher">
              <span class="sw-label">点击切换查看每个二维码的隔离解析结果（也可直接点击左侧图上红框）：</span>
              <div class="qr-seg">
                <button
                  v-for="(_, idx) in qrCodes"
                  :key="idx"
                  type="button"
                  :class="{ active: idx === activeQrIndex }"
                  @click="selectQr(idx)"
                >二维码 #{{ idx + 1 }}</button>
              </div>
            </div>
            <p v-else class="sw-single-tip">已在本机离屏画布中完成解码，未向目标网址发起任何访问请求；下方展示完整隔离解析结果。</p>
          </div>
        </header>

        <div v-if="!qrCodes.length && (content || status)" class="qr-footer-bar">
          <button class="clear-btn" @click="clear"><Trash2 :size="14"/>清空输入和结果</button>
        </div>
      </template>

      <template v-else>
        <!-- 网址链接模式：顶部全宽单行输入条 -->
        <div class="url-bar">
          <label class="url-head-label" for="shiju-url-input">
            <Link2 :size="15"/><span>粘贴可疑网址或短链（本机先做规则拆解，不自动访问）</span>
          </label>
          <div class="url-row">
            <input
              id="shiju-url-input"
              v-model="input"
              type="text"
              aria-label="或粘贴链接"
              maxlength="8192"
              placeholder="把短信或聊天里的陌生链接粘进来（如 https://mumuany.com 或 https://www.sf-express.com/cn/sc/）"
              @input="reset"
              @keydown.enter="input.trim() && preview()"
            >
            <button class="tool-primary url-go-btn" :disabled="!input.trim()" @click="preview">预览内容</button>
            <button class="clear-btn" :disabled="!input && !content" @click="clear"><Trash2 :size="14"/>清空</button>
          </div>
          <div class="cap-pills">
            <span>隔离能力：</span>
            <em>真实主域名</em>
            <em>260 家官网高仿比对</em>
            <em>隔离实景网页截图</em>
            <em>微步域名失陷 / IP 信誉</em>
            <em>APK/EXE 强制下载拦截</em>
          </div>
        </div>
      </template>

      <p v-if="status" role="status" class="status-line">{{ status }}</p>

      <!-- 未解析时的三栏能力亮点卡（与「陌生文件」统一风格） -->
      <div v-if="!content" class="empty-grid" aria-live="polite">
        <div class="empty-card">
          <QrCode v-if="props.mode === 'qr'" :size="18"/>
          <Link2 v-else :size="18"/>
          <strong>一步看清内容与真实主域名</strong>
          <p>本机零请求解出二维码明文和真实主机名，自动比对 260 家官方白名单抓高仿字符。</p>
        </div>
        <div class="empty-card">
          <Eye :size="18"/>
          <strong>隔离区直接看网页实景快照</strong>
          <p>点一下即可在一次性无头隔离环境抓取网页实景截图、正文与隐藏外链，本机零脚本执行。</p>
        </div>
        <div class="empty-card">
          <ShieldCheck :size="18"/>
          <strong>拦截强制下载与微步云核验</strong>
          <p>遇到 <code>.apk/.exe</code> 下载直链或密码/卡号钓鱼表单直接告警，可一键查微步域名失陷库。</p>
        </div>
      </div>

      <!-- 解析后：100% 全宽报告与隔离实景舞台 -->
      <div v-else class="report-card" aria-live="polite">
        <div class="tool-result">
          <!-- 1. 通栏融合总览卡 -->
          <div v-if="payloadInfo" class="overview-card" :class="'ov-' + payloadInfo.risk">
            <div class="ov-top">
              <div class="ov-verdict">
                <ShieldAlert v-if="payloadInfo.risk !== 'ok'" :size="22"/>
                <ShieldCheck v-else :size="22"/>
                <div>
                  <span class="verdict-chip">{{ payloadInfo.badge }}</span>
                  <strong v-if="payloadInfo.risk === 'high'">已在隔离区拦截：命中高风险特征</strong>
                  <strong v-else-if="payloadInfo.risk === 'mid'">已隔离解析：发现需谨慎核实的特征</strong>
                  <strong v-else-if="parsed?.officialOrg">匹配官方主域名：{{ parsed.officialOrg.name }}</strong>
                  <strong v-else>已安全隔离读取，未命中已知风险规则</strong>
                </div>
              </div>
              <span class="isolated-pill">未访问 · 已隔离</span>
            </div>

            <div class="ov-body">
              <div class="ov-meta-grid">
                <div class="ov-host-box">
                  <small v-if="parsed?.web">链接写明的主机名</small>
                  <small v-else-if="parsed">应用指令</small>
                  <small v-else>文本内容</small>
                  <strong v-if="parsed?.web" class="host">{{ parsed.host }}</strong>
                  <code v-else-if="parsed" class="ov-scheme">{{ parsed.scheme }}</code>
                  <span v-else class="ov-scheme">纯文本（非网址）</span>
                </div>
                <div class="ov-decoded">
                  <small>{{ props.mode === 'qr' ? '扫码识别内容' : '解析地址' }}</small>
                  <code>{{ safeDisplayContent }}</code>
                </div>
              </div>
              <p class="ov-summary">{{ payloadInfo.summary }}</p>
            </div>
          </div>

          <!-- 2. 隔离操作主按钮（全宽横向舒展） -->
          <div v-if="parsed?.web" class="action-strip">
            <button type="button" class="preview-web-btn" :disabled="webBusy" @click="fetchIsolatedPage">
              <Eye :size="15"/>
              <span>{{ webBusy ? '正在隔离渲染网页实景（约 3~5 秒）…' : webPreview ? '重新抓取隔离实景' : '在隔离区安全查看网页内容' }}</span>
            </button>
            <button type="button" class="intel-host-btn" :disabled="hostIntelBusy" @click="queryHostThreatIntel">
              <Radar :size="15"/>
              <span>{{ hostIntelBusy ? '正在查微步情报…' : `${targetHostIsIp ? '查微步 IP 信誉' : '查微步域名失陷'}（剩 ${hostQuotaLeft.remaining}/${hostQuotaLeft.limit}）` }}</span>
            </button>
            <button type="button" class="handoff-btn" @click="sendToChannelCheck">
              <span>送去官方渠道核验</span>
              <ArrowRight :size="14"/>
            </button>
          </div>

          <p v-if="webError" class="web-err">{{ webError }}</p>
          <p v-if="hostIntelError" class="web-err">{{ hostIntelError }}</p>

          <!-- 2.5 微步在线域名失陷 / IP 信誉情报卡片 -->
          <section
            v-if="hostIntel"
            class="tb-host-card"
            :class="hostIntel.is_malicious ? 'bad' : 'ok'"
            aria-label="微步威胁情报核验结果"
          >
            <div class="tb-hc-head">
              <div class="tb-hc-tags">
                <span class="tb-hc-pill">微步在线 · {{ hostIntel.api_name }}</span>
                <span v-if="hostIntel.cached" class="tb-hc-cache">本机缓存命中 · 零额度消耗</span>
              </div>
              <button type="button" class="tb-hc-ext" @click="openExternal(hostIntel.permalink)">
                <span>X 情报社区详情</span><ExternalLink :size="12"/>
              </button>
            </div>
            <div class="tb-hc-verdict">
              <strong>
                {{ hostIntel.is_malicious ? `恶意警告：微步判定 ${hostIntel.resource} 存在威胁` : `暂未检出恶意：${hostIntel.resource}` }}
              </strong>
              <p>
                风险等级：{{ hostIntel.severity_cn }}
                <template v-if="hostIntel.confidence_cn"> · {{ hostIntel.confidence_cn }}</template>
                <template v-if="hostIntel.location"> · 归属：{{ hostIntel.location }}</template>
                <template v-if="hostIntel.carrier">（{{ hostIntel.carrier }}）</template>
                <template v-if="hostIntel.asn"> · {{ hostIntel.asn }}</template>
                <template v-if="hostIntel.update_time"> · 更新：{{ hostIntel.update_time }}</template>
              </p>
            </div>
            <div v-if="hostIntel.judgments.length || hostIntel.tags.length" class="tb-hc-chips">
              <span v-for="j in hostIntel.judgments" :key="j" class="tb-j-chip">{{ j }}</span>
              <span v-for="t in hostIntel.tags" :key="t" class="tb-t-chip">{{ t }}</span>
            </div>
          </section>

          <!-- 3. 隔离区网页实景与内容面板（全宽高清大视窗） -->
          <section v-if="webPreview" class="sandbox-panel" aria-label="隔离区网页内容预览">
            <div class="sb-head">
              <div>
                <span class="sb-tag">
                  <LockKeyhole :size="12"/>
                  {{ webPreview.render_mode === 'headless' ? '一次性隔离浏览器实景快照 · 本机零脚本执行' : '去脚本静态隔离视图' }}
                </span>
                <h4>{{ webPreview.blocked_download ? '已拦截文件下载企图' : webPreview.title }}</h4>
              </div>
              <button type="button" class="sb-close" aria-label="关闭隔离预览" @click="resetWebPreview"><X :size="15"/></button>
            </div>

            <div v-if="webPreview.blocked_download" class="sb-alert">
              <ShieldAlert :size="18"/>
              <div>
                <strong>链接试图向你的设备推送文件，隔离区已拒绝下载！</strong>
                <p>文件类型：<code>{{ webPreview.content_type }}</code>{{ webPreview.download_filename ? ` · 文件名：${webPreview.download_filename}` : '' }}</p>
              </div>
            </div>

            <template v-else>
              <details v-if="webPreview.redirects.length > 1" class="sb-redirects">
                <summary>历经 {{ webPreview.redirects.length - 1 }} 次跳转 · 最终落地 <code>{{ webPreview.final_host }}</code>（点击查看路径）</summary>
                <ol>
                  <li v-for="(hop, idx) in webPreview.redirects" :key="idx">
                    <span class="hop-code">{{ hop.status }}</span>
                    <code>{{ hop.url }}</code>
                  </li>
                </ol>
              </details>

              <div v-if="webPreview.sensitive_fields.length" class="sb-alert">
                <ShieldAlert :size="16"/>
                <div>
                  <strong>页面包含敏感信息输入框（警惕钓鱼套取）</strong>
                  <p>检测到输入框：{{ webPreview.sensitive_fields.join('、') }}。</p>
                </div>
              </div>
              <div v-if="webPreview.meta_refresh" class="sb-warn">
                检测到隐藏自动跳转（meta refresh）：<code>{{ webPreview.meta_refresh }}</code>
              </div>

              <div class="sb-tabs">
                <button v-if="webPreview.screenshot_data_url" type="button" :class="{ active: webTab === 'shot' }" @click="webTab = 'shot'">隔离实景截图</button>
                <button type="button" :class="{ active: webTab === 'text' }" @click="webTab = 'text'">页面正文</button>
                <button type="button" :class="{ active: webTab === 'links' }" @click="webTab = 'links'">页面内链接 ({{ webPreview.links.length }})</button>
                <button type="button" :class="{ active: webTab === 'html' }" @click="webTab = 'html'">去毒网页骨架</button>
              </div>

              <div v-if="webTab === 'shot' && webPreview.screenshot_data_url" class="shot-box">
                <div class="shot-bar">
                  <code class="shot-url">{{ webPreview.final_url }}</code>
                  <button type="button" class="shot-zoom-btn" @click="zoomShot = true">
                    <Maximize2 :size="12"/>放大查看
                  </button>
                </div>
                <img
                  :src="webPreview.screenshot_data_url"
                  alt="网页隔离实景截图"
                  class="shot-img"
                  @click="zoomShot = true"
                >
                <p class="shot-tip">上方为一次性隔离环境渲染生成的纯静态截图，本机浏览器未运行任何脚本，图片内按钮不可点击。</p>
              </div>

              <pre v-else-if="webTab === 'text'" class="sb-text">{{ webPreview.text_preview || '（未提取到可见文字内容）' }}</pre>

              <div v-else-if="webTab === 'links'" class="sb-links">
                <p v-if="!webPreview.links.length" class="mini-hint">未提取到页面内跳转链接。</p>
                <div v-for="(lk, idx) in webPreview.links" :key="idx" class="sb-link-row">
                  <div class="sb-link-info">
                    <b>{{ lk.text }}</b>
                    <code>{{ lk.href }}</code>
                  </div>
                  <button type="button" class="mini-inspect" @click="inspectChildLink(lk.href)">预检此链</button>
                </div>
              </div>

              <iframe
                v-else
                class="safe-iframe"
                sandbox=""
                referrerpolicy="no-referrer"
                title="无脚本隔离静态网页预览"
                :srcdoc="webPreview.sanitized_html"
              ></iframe>
            </template>
          </section>

          <!-- 4. 官方正牌对照卡 -->
          <div v-if="officialCard" class="official-ref" :class="{ spoof: Boolean(parsed?.spoofedOrg) }">
            <div class="ref-head">
              <span><Building2 :size="14"/>{{ parsed?.spoofedOrg ? '疑似被仿冒的官方正牌对照' : '官方正牌档案对照' }}</span>
              <strong>{{ officialCard.name }}</strong>
            </div>
            <div class="ref-row">
              <div>
                <small>官方热线</small>
                <div class="hotline-inline">
                  <b>{{ officialCard.number }}</b>
                  <button type="button" class="mini-copy" @click="copyText(officialCard.number)">
                    <Check v-if="copiedHotline === officialCard.number" :size="11"/>
                    <Copy v-else :size="11"/>
                    {{ copiedHotline === officialCard.number ? '已复制' : '复制' }}
                  </button>
                </div>
              </div>
              <div>
                <small>官方主域名</small>
                <div class="ref-domain"><Globe :size="13"/><code>{{ officialCard.domains.join(' / ') }}</code></div>
              </div>
            </div>
            <p class="ref-portal">{{ officialCard.officialPortal }}</p>
          </div>

          <!-- 5. 需核实的特征明细（宽屏 2 列网格） -->
          <template v-if="parsed">
            <p v-if="parsed.inferred" class="mini-hint">未写协议，按 HTTPS 解析结构；未验证该服务是否支持 HTTPS。</p>
            <p v-if="parsed.fragment" class="mini-hint">片段内容（#后）已折叠至原始内容，可能包含敏感信息。</p>

            <div class="feat-section">
              <h3>需核实的特征{{ parsed.features.length ? `（${parsed.features.length} 项）` : '' }}</h3>
              <div v-if="parsed.features.length" class="feat-list">
                <article
                  v-for="feature in parsed.features"
                  :key="feature.id"
                  class="feat-card"
                  :class="feature.level === 'high' ? 'lv-high' : 'lv-mid'"
                >
                  <div class="feat-head">
                    <strong>{{ feature.title }}</strong>
                    <span class="feat-pill">{{ feature.level === 'high' ? '高风险' : '提示' }}</span>
                  </div>
                  <p class="feat-ev">检测依据：{{ feature.evidence }}</p>
                  <p class="feat-adv">核实建议：{{ feature.advice }}</p>
                </article>
              </div>
              <p v-else class="clean-note">当前规则未发现上述特征，不能据此认定链接安全。</p>
            </div>
          </template>

          <!-- 6. 底部并排双折叠抽屉（网址结构 + 原始内容） -->
          <div class="detail-folds-grid">
            <details v-if="parsed" :key="'structure-' + content" class="detail-fold">
              <summary>网址结构与参数</summary>
              <dl>
                <dt>协议类型</dt><dd>{{ parsed.scheme }}</dd>
                <dt>实际主机名</dt><dd>{{ parsed.host || '无主机名' }}</dd>
                <dt>端口</dt><dd>{{ parsed.port }}</dd>
                <dt>路径</dt><dd>{{ parsed.path }}</dd>
                <dt>查询参数</dt>
                <dd>
                  <ul v-if="parsed.query.length">
                    <li v-for="(item, i) in parsed.query" :key="i">{{ item.key }} = {{ item.value }}</li>
                  </ul>
                  <span v-else>无</span>
                </dd>
              </dl>
            </details>

            <details :key="content" class="detail-fold">
              <summary>原始内容</summary>
              <p class="fold-note">完整内容可能含个人信息或凭据，请谨慎展示和分享。</p>
              <pre>{{ content }}</pre>
            </details>
          </div>
        </div>
      </div>
    </div>

    <!-- 全屏高清实景截图放大弹层 -->
    <div v-if="zoomShot && webPreview?.screenshot_data_url" class="lightbox" @click.self="zoomShot = false">
      <div class="lb-card">
        <div class="lb-head">
          <div>
            <strong>{{ webPreview.title }}</strong>
            <code>{{ webPreview.final_url }}</code>
          </div>
          <button type="button" class="sb-close" @click="zoomShot = false"><X :size="16"/></button>
        </div>
        <img :src="webPreview.screenshot_data_url" alt="高清网页隔离实景截图" class="lb-img">
      </div>
    </div>
  </section>
</template>

<style scoped>
.qr-workspace { display:grid; gap:18px; min-width:0; }

/* 空状态：与陌生文件统一的大气拖放区 + 三栏能力卡 */
.drop-card { position:relative; display:grid; justify-items:center; text-align:center; gap:10px; padding:38px 24px; border-radius:22px; border:1.5px dashed rgba(0,0,0,0.14); background:#f5f5f7; cursor:pointer; transition:all .18s ease; margin:0; overflow:hidden; }
.drop-card:hover,.drop-card.dragging { border-color:#0071e3; background:rgba(0,113,227,0.04); }
.drop-icon { width:54px; height:54px; border-radius:16px; background:#ffffff; color:#0071e3; display:grid; place-items:center; box-shadow:0 3px 12px rgba(0,0,0,0.06); }
.drop-title { font-size:18px; font-weight:600; color:#1d1d1f; }
.drop-sub { font-size:15px; color:#6e6e73; line-height:1.6; max-width:560px; }
.drop-pill { display:inline-flex; align-items:center; gap:6px; padding:5px 13px; border-radius:980px; background:#eefbf1; color:#15622c; font-size:14px; font-weight:600; }
.sr-file { position:absolute; left:0; top:0; width:1px; height:1px; opacity:0; overflow:hidden; pointer-events:none; }

.empty-grid { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:14px; }
.empty-card { display:grid; align-content:start; gap:7px; padding:18px 20px; border-radius:18px; background:#f5f5f7; border:1px solid rgba(0,0,0,0.05); color:#1d1d1f; }
.empty-card svg { color:#0071e3; }
.empty-card strong { font-size:16px; color:#1d1d1f; }
.empty-card p { margin:0; font-size:14.5px; color:#536c78; line-height:1.6; }

/* 二维码已载入：顶部横向双栏预览卡片（左图红框 + 右侧控制与双码切换） */
.qr-stage-bar { display:grid; grid-template-columns:minmax(220px, 340px) minmax(0, 1fr); gap:18px; align-items:center; padding:16px 20px; border-radius:20px; background:#f5f5f7; border:1.5px solid rgba(0,0,0,0.06); transition:border-color .18s ease, background .18s ease; }
.qr-stage-bar.dragging { border-color:#0071e3; border-style:dashed; background:rgba(0,113,227,0.04); }
.canvas-wrap { display:grid; place-items:center; padding:10px; border-radius:14px; background:#ffffff; overflow:hidden; box-shadow:0 2px 10px rgba(0,0,0,0.05); max-height:240px; }
.qr-canvas { display:block; max-width:100%; max-height:220px; width:auto; height:auto; border-radius:8px; }
.qr-canvas.clickable { cursor:pointer; }

.qr-meta-col { display:grid; gap:14px; min-width:0; align-content:center; }
.qr-meta-top { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.qr-file-line { display:flex; align-items:center; gap:9px; flex-wrap:wrap; min-width:0; }
.stage-badge { flex:none; padding:4px 11px; border-radius:980px; background:rgba(0,113,227,0.10); color:#0071e3; font-weight:600; font-size:14px; }
.stage-file { font-size:16px; font-weight:600; color:#1d1d1f; overflow-wrap:anywhere; }
.qr-top-btns { display:flex; align-items:center; gap:8px; flex:none; }
.swap-btn { position:relative; display:inline-flex; align-items:center; gap:6px; padding:8px 14px; border-radius:980px; background:#ffffff; color:#1d1d1f; border:1px solid rgba(0,0,0,0.12); font-size:14.5px; font-weight:600; cursor:pointer; overflow:hidden; }
.swap-btn:hover { background:#eceef2; }
.stage-clear { flex:none; display:inline-flex; align-items:center; gap:5px; padding:8px 14px; border-radius:980px; background:#ffffff; color:#ff3b30; font-size:14.5px; font-weight:600; border:1px solid rgba(255,59,48,0.18); }
.stage-clear:hover { background:#fff2f2; }

.qr-switcher { display:grid; gap:8px; }
.sw-label { font-size:14px; color:#515154; }
.qr-seg { display:inline-grid; grid-auto-flow:column; grid-auto-columns:minmax(130px, 1fr); gap:5px; padding:4px; border-radius:13px; background:#e8e8ed; width:fit-content; max-width:100%; }
.qr-seg button { padding:8px 16px; font-size:15px; font-weight:500; border-radius:10px; background:transparent; border:0; color:#515154; transition:all .15s ease; }
.qr-seg button:hover { color:#1d1d1f; }
.qr-seg button.active { background:#ffffff; color:#1d1d1f; font-weight:600; box-shadow:0 2px 6px rgba(0,0,0,0.08); }
.sw-single-tip { margin:0; font-size:14.5px; color:#515154; line-height:1.6; }

/* 网址链接模式：顶部全宽单行输入条 */
.url-bar { display:grid; gap:12px; padding:18px 20px; border-radius:20px; background:#f5f5f7; border:1px solid rgba(0,0,0,0.05); }
.url-head-label { display:inline-flex; align-items:center; gap:7px; font-size:16px; font-weight:600; color:#1d1d1f; }
.url-row { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.url-row input { flex:1 1 380px; min-width:0; padding:11px 16px; border-radius:13px; border:1px solid rgba(0,0,0,0.08); background:#ffffff; font-size:15.5px; font-family:ui-monospace,Consolas,monospace; box-shadow:0 1px 3px rgba(0,0,0,0.04); }
.url-row input:focus { outline:2px solid #0071e3; border-color:transparent; }
.url-go-btn { padding:10px 22px; font-size:15.5px; font-weight:600; border-radius:980px; flex:none; }
.clear-btn { display:inline-flex; align-items:center; gap:5px; padding:10px 16px; font-size:15px; font-weight:600; border-radius:980px; background:#e8e8ed; color:#515154; border:0; flex:none; }
.cap-pills { display:flex; flex-wrap:wrap; align-items:center; gap:7px; font-size:14px; color:#6e6e73; padding-top:10px; border-top:1px solid rgba(0,0,0,0.06); }
.cap-pills em { font-style:normal; padding:3px 11px; border-radius:980px; background:#ffffff; color:#424245; }
.qr-footer-bar { display:flex; justify-content:flex-start; }
.status-line { margin:0; padding:10px 14px; border-radius:12px; background:#fff2f2; color:#b91c1c; font-size:15px; font-weight:500; }

/* 下方 100% 全宽报告舞台 */
.report-card { display:grid; gap:18px; padding:22px; border-radius:22px; background:#f5f5f7; border:0; min-width:0; }
.tool-result { display:grid; gap:16px; margin:0; padding:0; background:transparent; }

/* 融合总览卡 */
.overview-card { border-radius:18px; border:0; background:#ffffff; overflow:hidden; display:grid; box-shadow:0 2px 10px rgba(0,0,0,0.03); }
.ov-top { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:15px 20px; flex-wrap:wrap; }
.ov-high .ov-top { background:#fff2f2; color:#b91c1c; }
.ov-mid .ov-top { background:#fff7eb; color:#9a5700; }
.ov-ok .ov-top { background:#eefbf1; color:#15622c; }
.ov-verdict { display:flex; align-items:flex-start; gap:11px; }
.ov-verdict svg { flex:none; margin-top:2px; }
.verdict-chip { display:inline-block; font-size:13.5px; font-weight:600; padding:2px 10px; border-radius:980px; background:rgba(255,255,255,0.85); margin-bottom:4px; }
.ov-verdict strong { display:block; font-size:18px; font-weight:600; line-height:1.35; }
.isolated-pill { flex:none; padding:4px 12px; border-radius:980px; background:rgba(255,255,255,0.88); color:#15622c; font-size:13.5px; font-weight:600; }

.ov-body { padding:16px 20px; display:grid; gap:12px; }
.ov-meta-grid { display:grid; grid-template-columns:minmax(220px, 0.72fr) minmax(0, 1.28fr); gap:12px; align-items:stretch; }
.ov-host-box { padding:11px 14px; border-radius:12px; background:#f5f5f7; display:grid; align-content:center; gap:4px; min-width:0; }
.ov-host-box small { font-size:13.5px; color:#6e6e73; }
.host { font-size:18px; color:#1d1d1f; font-family:ui-monospace,Consolas,monospace; word-break:break-all; font-weight:600; }
.ov-scheme { font-size:15.5px; color:#1d1d1f; font-weight:600; }
.ov-decoded { padding:11px 14px; border-radius:12px; background:#1d1d1f; color:#f5f5f7; display:grid; align-content:center; gap:4px; min-width:0; }
.ov-decoded small { font-size:13px; color:#a1a1a6; }
.ov-decoded code { font-family:ui-monospace,Consolas,monospace; font-size:14.5px; word-break:break-all; line-height:1.5; }
.ov-summary { margin:0; font-size:15.5px; color:#515154; line-height:1.6; }

.action-strip { display:flex; flex-wrap:wrap; gap:10px; }
.preview-web-btn { flex:1 1 260px; display:inline-flex; align-items:center; justify-content:center; gap:7px; padding:11px 20px; border-radius:980px; background:#0071e3; border:0; color:#ffffff; font-size:15.5px; font-weight:600; }
.preview-web-btn:hover:not(:disabled) { background:#0077ed; }
.intel-host-btn { flex:1 1 240px; display:inline-flex; align-items:center; justify-content:center; gap:7px; padding:11px 18px; border-radius:980px; background:#ffffff; border:0; color:#1d1d1f; font-size:15.5px; font-weight:600; box-shadow:0 1px 4px rgba(0,0,0,0.06); }
.intel-host-btn:hover:not(:disabled) { color:#0071e3; }
.intel-host-btn:disabled { opacity:.55; cursor:not-allowed; }
.handoff-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:11px 18px; border-radius:980px; background:#ffffff; border:0; color:#0071e3; font-size:15.5px; font-weight:600; box-shadow:0 1px 4px rgba(0,0,0,0.06); }
.handoff-btn:hover { background:rgba(0,113,227,0.08); }
.web-err { margin:0; padding:11px 15px; border-radius:12px; background:#fff2f2; color:#b91c1c; font-size:15px; line-height:1.55; }

.tb-host-card { display:grid; gap:10px; padding:16px 20px; border-radius:16px; background:#eefbf1; border:1px solid #b8dec2; }
.tb-host-card.bad { background:#fff2f2; border-color:#f0b8b5; }
.tb-hc-head { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
.tb-hc-tags { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.tb-hc-pill { padding:3px 11px; border-radius:980px; background:#248a3d; color:#fff; font-size:13.5px; font-weight:600; }
.tb-host-card.bad .tb-hc-pill { background:#ff3b30; }
.tb-hc-cache { padding:3px 10px; border-radius:980px; background:#ffffff; color:#15622c; font-size:13.5px; font-weight:600; }
.tb-hc-ext { display:inline-flex; align-items:center; gap:5px; padding:5px 12px; border-radius:980px; background:#ffffff; border:0; color:#0071e3; font-size:14px; font-weight:600; }
.tb-hc-verdict strong { display:block; font-size:17px; color:#15622c; }
.tb-host-card.bad .tb-hc-verdict strong { color:#b91c1c; }
.tb-hc-verdict p { margin:4px 0 0; font-size:15px; color:#515154; line-height:1.55; }
.tb-hc-chips { display:flex; flex-wrap:wrap; gap:7px; }
.tb-j-chip { padding:3px 11px; border-radius:980px; background:#ffffff; color:#15622c; font-size:14px; font-weight:600; }
.tb-host-card.bad .tb-j-chip { color:#b91c1c; }
.tb-t-chip { padding:3px 11px; border-radius:980px; background:rgba(0,0,0,0.06); color:#424245; font-size:13.5px; font-weight:600; }

/* 隔离区网页实景预览面板（全宽高清展示） */
.sandbox-panel { display:grid; gap:14px; padding:20px; border-radius:18px; background:#ffffff; border:0; box-shadow:0 4px 18px rgba(0,0,0,0.05); }
.sb-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
.sb-tag { display:inline-flex; align-items:center; gap:5px; padding:3px 11px; border-radius:980px; background:#eefbf1; color:#15622c; font-size:13.5px; font-weight:600; margin-bottom:6px; }
.sb-head h4 { margin:0; font-size:18px; font-weight:600; color:#1d1d1f; }
.sb-close { width:32px; height:32px; padding:0; display:grid; place-items:center; border-radius:999px; background:#f5f5f7; border:0; color:#515154; }
.sb-close:hover { background:#e8e8ed; color:#1d1d1f; }
.sb-alert { display:flex; align-items:flex-start; gap:10px; padding:12px 15px; border-radius:14px; background:#fff2f2; color:#b91c1c; font-size:15px; line-height:1.55; }
.sb-alert svg { flex:none; margin-top:2px; }
.sb-alert p { margin:3px 0 0; }
.sb-warn { padding:10px 14px; border-radius:12px; background:#fff7eb; color:#9a5700; font-size:14.5px; word-break:break-all; }

.sb-redirects { padding:10px 14px; border-radius:12px; background:#f5f5f7; font-size:14.5px; color:#515154; }
.sb-redirects summary { cursor:pointer; font-weight:500; color:#424245; }
.sb-redirects summary code { font-weight:600; color:#1d1d1f; }
.sb-redirects ol { margin:8px 0 0; padding-left:18px; display:grid; gap:4px; }
.sb-redirects li { display:flex; align-items:baseline; gap:6px; word-break:break-all; }
.hop-code { flex:none; padding:1px 6px; border-radius:5px; background:#e8e8ed; color:#1d1d1f; font-weight:600; font-size:13px; }

.sb-tabs { display:grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:5px; padding:4px; border-radius:13px; background:#e8e8ed; }
.sb-tabs button { padding:8px 12px; border-radius:10px; font-size:15px; font-weight:500; background:transparent; border:0; color:#515154; white-space:nowrap; }
.sb-tabs button:hover { color:#1d1d1f; }
.sb-tabs button.active { background:#ffffff; color:#1d1d1f; font-weight:600; box-shadow:0 2px 6px rgba(0,0,0,0.08); }

.shot-box { display:grid; gap:10px; }
.shot-bar { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 14px; border-radius:10px; background:#f5f5f7; }
.shot-url { font-size:14px; color:#515154; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.shot-zoom-btn { flex:none; display:inline-flex; align-items:center; gap:5px; padding:5px 12px; font-size:14px; font-weight:600; border-radius:980px; background:#ffffff; border:0; color:#0071e3; box-shadow:0 1px 3px rgba(0,0,0,0.06); }
.shot-img { display:block; width:100%; max-height:620px; object-fit:contain; background:#f5f5f7; border-radius:12px; cursor:zoom-in; box-shadow:0 6px 20px rgba(0,0,0,0.08); }
.shot-tip { margin:0; font-size:14px; color:#86868b; }

.safe-iframe { width:100%; height:420px; border:0; border-radius:12px; background:#f5f5f7; }
.sb-text { margin:0; padding:14px 16px; max-height:360px; overflow:auto; border-radius:12px; background:#f5f5f7; font-size:15px; line-height:1.65; white-space:pre-wrap; word-break:break-word; color:#1d1d1f; }
.sb-links { display:grid; gap:8px; max-height:320px; overflow:auto; }
.sb-link-row { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 14px; border-radius:10px; background:#f5f5f7; }
.sb-link-info { min-width:0; display:grid; gap:2px; }
.sb-link-info b { font-size:15px; color:#1d1d1f; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.sb-link-info code { font-size:13.5px; color:#6e6e73; overflow-wrap:anywhere; }
.mini-inspect { flex:none; padding:5px 13px; font-size:14px; font-weight:600; border-radius:980px; background:#ffffff; border:0; color:#0071e3; }

.official-ref { padding:16px 20px; border-radius:16px; background:#eefbf1; border:1px solid #c0e2c8; display:grid; gap:10px; }
.official-ref.spoof { background:#fff4ee; border-color:#f0c3ae; }
.ref-head { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
.ref-head span { display:inline-flex; align-items:center; gap:6px; font-size:14.5px; font-weight:600; color:#15622c; }
.official-ref.spoof .ref-head span { color:#b91c1c; }
.ref-head strong { font-size:17px; color:#1d1d1f; }
.ref-row { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.ref-row > div { padding:11px 14px; border-radius:12px; background:#ffffff; }
.ref-row small { display:block; font-size:13.5px; color:#6e6e73; }
.hotline-inline { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:4px; }
.hotline-inline b { font-family:ui-monospace,Consolas,monospace; font-size:18px; color:#1d1d1f; }
.mini-copy { display:inline-flex; align-items:center; gap:4px; padding:4px 10px; font-size:13.5px; border-radius:980px; background:#f5f5f7; border:0; color:#0071e3; font-weight:600; }
.ref-domain { display:flex; align-items:center; gap:6px; margin-top:4px; font-size:15px; color:#1d1d1f; word-break:break-all; }
.ref-portal { margin:0; font-size:14.5px; color:#515154; line-height:1.55; }

.mini-hint { margin:0; font-size:14.5px; color:#6e6e73; }
.feat-section { display:grid; gap:10px; }
.feat-section h3 { margin:0; font-size:16.5px; font-weight:600; color:#1d1d1f; }
.feat-list { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:12px; }
.feat-card { padding:14px 16px; border-radius:14px; background:#ffffff; display:grid; align-content:start; gap:6px; box-shadow:0 1px 6px rgba(0,0,0,0.03); }
.feat-card.lv-high { box-shadow:inset 4px 0 0 #ff3b30, 0 1px 6px rgba(0,0,0,0.03); }
.feat-card.lv-mid { box-shadow:inset 4px 0 0 #ff9500, 0 1px 6px rgba(0,0,0,0.03); }
.feat-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.feat-head strong { font-size:16px; color:#1d1d1f; }
.feat-pill { padding:2px 10px; border-radius:980px; font-size:13px; font-weight:600; flex:none; }
.feat-card.lv-high .feat-pill { background:#ff3b30; color:#fff; }
.feat-card.lv-mid .feat-pill { background:#fff4e0; color:#9a5700; }
.feat-ev,.feat-adv { margin:0; font-size:14.5px; line-height:1.55; color:#515154; word-break:break-word; }
.feat-adv { font-weight:600; color:#1d1d1f; }
.clean-note { margin:0; padding:13px 16px; border-radius:12px; background:#ffffff; font-size:15px; color:#6e6e73; }

.detail-folds-grid { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:12px; align-items:start; }
.detail-fold { padding:12px 16px; border-radius:14px; background:#ffffff; border:1px solid rgba(0,0,0,0.06); font-size:15px; }
.detail-fold summary { cursor:pointer; font-weight:600; color:#1d1d1f; }
.detail-fold dl { margin:10px 0 0; display:grid; grid-template-columns:auto minmax(0,1fr); gap:6px 14px; font-size:14.5px; }
.detail-fold dt { font-weight:600; color:#6e6e73; }
.detail-fold dd { margin:0; overflow-wrap:anywhere; color:#1d1d1f; }
.detail-fold dd ul { margin:0; padding-left:16px; }
.fold-note { margin:8px 0 6px; font-size:14px; color:#6e6e73; }
.detail-fold pre { margin:0; padding:10px 12px; border-radius:10px; background:#1d1d1f; color:#f5f5f7; font-size:14px; overflow:auto; white-space:pre-wrap; word-break:break-all; }

/* 放大灯箱 */
.lightbox { position:fixed; inset:0; z-index:999; background:rgba(15, 20, 28, 0.72); backdrop-filter:blur(6px); display:grid; place-items:center; padding:24px; }
.lb-card { max-width:1120px; width:100%; max-height:90vh; background:#ffffff; border-radius:18px; overflow:hidden; display:grid; grid-template-rows:auto minmax(0,1fr); box-shadow:0 24px 64px rgba(0,0,0,0.38); }
.lb-head { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 18px; background:#f5f5f7; }
.lb-head strong { display:block; font-size:16.5px; color:#1d1d1f; }
.lb-head code { font-size:14px; color:#6e6e73; word-break:break-all; }
.lb-img { width:100%; height:100%; object-fit:contain; background:#f5f5f7; }

@media(max-width:960px) {
  .empty-grid, .qr-stage-bar, .ov-meta-grid, .feat-list, .detail-folds-grid { grid-template-columns:1fr; }
  .sb-tabs { grid-auto-flow:row; grid-template-columns:repeat(2,1fr); }
}
@media(max-width:520px) {
  .ref-row { grid-template-columns:1fr; }
  .detail-fold dl { grid-template-columns:1fr; gap:3px; }
  .detail-fold dd { margin-bottom:6px; }
}
</style>
