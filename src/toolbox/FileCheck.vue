<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import {
  ArrowRight, CheckCircle2, Copy, ExternalLink, Eye, FileCode2, FileSearch, FileWarning, Fingerprint,
  FolderArchive, LockKeyhole, RefreshCw, ShieldAlert, ShieldCheck, Trash2, X
} from 'lucide-vue-next'
import { api } from '@runtime'
import { entryType, fileExtension, inspectFile, inspectionReport, visibleFileName, type FileInspection } from './fileRules'
import { buildFileContentPreview, previewZipEntryContent, type DangerHit, type FileContentPreview } from './filePreview'
import { siteHandoff } from './handoff'
import { syncThreatBookQuotas, threatbookState, type ThreatBookQuotas } from './threatbookState'

interface PdfRenderedPage {
  page: number
  width: number
  height: number
  data_url: string
}

interface ThreatBookDetection {
  engine: string
  engine_cn: string
  result: string
}

interface ThreatBookReport {
  status: 'found' | 'scanning' | 'not_found'
  cached?: boolean
  sha256: string
  threat_level?: 'malicious' | 'suspicious' | 'clean' | 'unknown'
  threat_score?: number | null
  is_whitelist?: boolean
  detect_rate?: string
  detected_count?: number
  total_engines?: number
  safe_engines_count?: number
  malware_type?: string
  malware_family?: string
  tags?: string[]
  last_detection_time?: string
  permalink: string
  detections?: ThreatBookDetection[]
  message?: string
  quotas?: ThreatBookQuotas
}

const props = defineProps<{ embedded?: boolean }>()
const emit = defineEmits<{ 'open-tool': [id: string] }>()

const selected = shallowRef<File | null>(null)
const result = shallowRef<FileInspection | null>(null)
const contentPreview = shallowRef<FileContentPreview | null>(null)
const loading = ref(false)
const dragging = ref(false)
const status = ref('')
const copyStatus = ref('')
const copyFallback = ref('')
const shown = ref(50)

// 隔离区可交互状态：ZIP 单条源码窥视 + PDF 静态页面光栅化预览 + Canvas 像素渲染（零 <img> 元素）
const imageCanvas = ref<HTMLCanvasElement | null>(null)
const pdfCanvas = ref<HTMLCanvasElement | null>(null)
const pdfBusy = ref(false)
const pdfError = ref('')
const pdfPages = ref<PdfRenderedPage[]>([])
const pdfTotalPages = ref(0)
const activePdfPage = ref(0)
const zipEntryBusy = ref(false)
const zipEntryView = ref<{ name: string; text: string; dangerHits: DangerHit[]; isBinary: boolean; note: string } | null>(null)
const canLocalPdfRender = location.protocol !== 'file:' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)

// 微步在线权威多引擎查毒状态（默认仅传 SHA-256 指纹，不上传原文件；按需触发以节省配额）
const tbBusy = ref(false)
const tbUploading = ref(false)
const tbError = ref('')
const tbReport = ref<ThreatBookReport | null>(null)
const tbUploadConsent = ref(false)
const tbCheckedAt = ref('')
const tbCardRef = ref<HTMLElement | null>(null)

let request = 0

const displayed = computed(() => result.value?.zip?.entries.slice(0, shown.value) || [])
const hasAlert = computed(() => Boolean(result.value?.findings.some(f => f.level === 'alert')))
const hasLimited = computed(() => Boolean(result.value?.findings.some(f => f.level === 'limited')))
const isMismatch = computed(() => Boolean(result.value?.findings.some(f => f.id === 'mismatch' || f.id === 'double-extension')))
const canCheckMaterial = computed(() => Boolean(result.value?.format && ['pdf', 'png', 'jpg', 'webp'].includes(result.value.format.id)))
const zipDangerEntries = computed(() => contentPreview.value?.zipScan?.entries.filter(e => e.status === 'danger') || [])
const zipCleanEntries = computed(() => contentPreview.value?.zipScan?.entries.filter(e => e.status === 'clean') || [])

function openUrl(url: string) {
  if (!url) return
  window.open(url, '_blank', 'noopener,noreferrer')
}

function openThreatIntel(provider: 'threatbook' | 'virustotal') {
  const hash = result.value?.sha256
  if (!hash) return
  const target = provider === 'threatbook'
    ? `https://s.threatbook.com/report/file/${hash}`
    : `https://www.virustotal.com/gui/file/${hash}`
  openUrl(target)
}

async function queryThreatBook(forceRefresh = false) {
  const hash = result.value?.sha256
  if (!hash || tbBusy.value) return
  if (!canLocalPdfRender) {
    tbError.value = '当前为单文件离线版，微步 API 查毒需在本机网页服务中运行；可点击下方按钮在官网打开。'
    return
  }
  const current = request
  tbBusy.value = true
  tbError.value = ''
  try {
    const res = await api<ThreatBookReport>('/tools/threatbook/hash', 'POST', {
      sha256: hash,
      force_refresh: forceRefresh,
    }, 22000)
    if (current !== request) return
    tbReport.value = res
    tbCheckedAt.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    syncThreatBookQuotas(res.quotas)
    await nextTick()
    tbCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  } catch (e) {
    if (current === request) {
      tbError.value = e instanceof Error ? e.message : '微步病毒库查询失败，请稍后重试。'
      await nextTick()
      tbCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  } finally {
    if (current === request) tbBusy.value = false
  }
}

async function uploadToThreatBook() {
  if (!selected.value || !tbUploadConsent.value || tbUploading.value) return
  if (selected.value.size > 20 * 1024 * 1024) {
    tbError.value = '文件超过 20 MB，超出云沙箱在线上传上限。'
    return
  }
  const current = request
  tbUploading.value = true
  tbError.value = ''
  try {
    const dataUrl = await readAsDataUrl(selected.value)
    if (current !== request) return
    const res = await api<ThreatBookReport>('/tools/threatbook/upload', 'POST', {
      filename: selected.value.name,
      file_b64: dataUrl,
    }, 38000)
    if (current !== request) return
    tbReport.value = res
    tbCheckedAt.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    syncThreatBookQuotas(res.quotas)
    await nextTick()
    tbCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  } catch (e) {
    if (current === request) {
      tbError.value = e instanceof Error ? e.message : '提交微步云沙箱失败，请稍后重试。'
    }
  } finally {
    if (current === request) tbUploading.value = false
  }
}

function sizeLabel(bytes: number) {
  return bytes < 1024 ? `${bytes} 字节` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KiB` : `${(bytes / 1024 / 1024).toFixed(2)} MiB`
}

function clear() {
  request++
  selected.value = null
  result.value = null
  contentPreview.value = null
  loading.value = false
  status.value = ''
  copyStatus.value = ''
  copyFallback.value = ''
  shown.value = 50
  pdfBusy.value = false
  pdfError.value = ''
  pdfPages.value = []
  pdfTotalPages.value = 0
  activePdfPage.value = 0
  zipEntryBusy.value = false
  zipEntryView.value = null
  tbBusy.value = false
  tbUploading.value = false
  tbError.value = ''
  tbReport.value = null
  tbUploadConsent.value = false
  tbCheckedAt.value = ''
}
onBeforeUnmount(clear)

async function drawDataUrlToCanvas(canvas: HTMLCanvasElement | null, dataUrl: string) {
  if (!canvas || !dataUrl) return
  const img = new Image()
  img.src = dataUrl
  await img.decode()
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d')
  ctx?.drawImage(img, 0, 0)
}

async function examine(file: File) {
  clear()
  selected.value = file
  loading.value = true
  const current = request
  status.value = '正在本机读取有限结构并计算文件指纹…'
  try {
    const inspected = await inspectFile(file, () => current !== request)
    if (current !== request) return
    result.value = inspected
    status.value = '检查结束。请查看检查范围和未核实内容。'
    const preview = await buildFileContentPreview(file, inspected)
    if (current !== request) return
    contentPreview.value = preview
    if (preview?.kind === 'image' && preview.imageDataUrl) {
      await nextTick()
      if (current === request) await drawDataUrlToCanvas(imageCanvas.value, preview.imageDataUrl)
    }
  } catch (e) {
    if (current === request) {
      status.value = e instanceof Error && e.name === 'AbortError' ? '检查已取消。' : '无法完成检查，请重新选择本机文件。'
    }
  } finally {
    if (current === request) loading.value = false
  }
}

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('文件读取失败。'))
    reader.readAsDataURL(file)
  })
}

async function renderPdfStatic() {
  if (!selected.value || pdfBusy.value) return
  if (!canLocalPdfRender) {
    pdfError.value = '当前为单文件离线版，PDF 静态页面渲染需在本机网页服务中运行；上方的外链与脚本提取已完成。'
    return
  }
  const current = request
  pdfBusy.value = true
  pdfError.value = ''
  try {
    const dataUrl = await readAsDataUrl(selected.value)
    if (current !== request) return
    const res = await api<{ total_pages: number; rendered: number; pages: PdfRenderedPage[] }>('/tools/pdf-preview', 'POST', { pdf: dataUrl }, 20000)
    if (current !== request) return
    pdfPages.value = res.pages
    pdfTotalPages.value = res.total_pages
    activePdfPage.value = 0
    await nextTick()
    if (current === request && res.pages[0]) {
      await drawDataUrlToCanvas(pdfCanvas.value, res.pages[0].data_url)
    }
  } catch (e) {
    if (current === request) {
      pdfError.value = e instanceof Error ? e.message : 'PDF 静态页面渲染失败。'
    }
  } finally {
    if (current === request) pdfBusy.value = false
  }
}

async function switchPdfPage(idx: number) {
  activePdfPage.value = idx
  await nextTick()
  const target = pdfPages.value[idx]
  if (target) await drawDataUrlToCanvas(pdfCanvas.value, target.data_url)
}

async function inspectZipItem(entryName: string, pathChain?: string[]) {
  if (!selected.value || zipEntryBusy.value) return
  const current = request
  zipEntryBusy.value = true
  try {
    const res = await previewZipEntryContent(selected.value, entryName, pathChain)
    if (current !== request) return
    zipEntryView.value = { name: entryName, ...res }
  } catch {
    if (current === request) {
      zipEntryView.value = { name: entryName, text: '', dangerHits: [], isBinary: true, note: '未能读取该条目内容。' }
    }
  } finally {
    if (current === request) zipEntryBusy.value = false
  }
}

function checkPdfUri(uri: string) {
  siteHandoff.value = uri
  emit('open-tool', 'channel')
}

function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void examine(file)
}

function drop(event: DragEvent) {
  dragging.value = false
  const files = event.dataTransfer?.files
  if (!files?.length) { status.value = '请拖入本机文件，不支持链接。'; return }
  if (files.length !== 1) { status.value = '每次检查一个文件，请重新拖入单个文件。'; return }
  void examine(files[0])
}

async function copy(text: string) {
  const current = request
  copyFallback.value = ''
  copyStatus.value = ''
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
    else {
      const area = document.createElement('textarea')
      const focus = document.activeElement as HTMLElement | null
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.append(area)
      area.select()
      try { if (!document.execCommand('copy')) throw new Error('Copy unavailable') } finally { area.remove(); focus?.focus({ preventScroll: true }) }
    }
    if (current === request) copyStatus.value = '已复制。报告和文件名可能含私人信息，请谨慎分享。'
  } catch {
    if (current === request) {
      copyStatus.value = '浏览器未允许自动复制，请在下方选择文本复制。'
      copyFallback.value = text
    }
  }
}
</script>

<template>
  <section
    class="file-check"
    :class="{ 'tool-panel': !props.embedded }"
    @dragenter.prevent="dragging = true"
    @dragover.prevent="dragging = true"
    @dragleave.self="dragging = false"
    @drop.prevent="drop"
  >
    <h2 v-if="!props.embedded">这个文件能不能打开</h2>

    <div class="file-workspace">
      <!-- 未选文件：居中大气拖放入口 + 三栏隔离能力卡片 -->
      <template v-if="!selected">
        <label class="file-drop hero-drop" :class="{ dragging }">
          <span class="drop-icon"><FileSearch :size="26"/></span>
          <span class="drop-title">点击选择待检查文件，或直接拖入此处</span>
          <span class="drop-sub">支持任意陌生压缩包、脚本、文档、安装包、PDF 与图片（最大 256 MiB；超过 32 MiB 不算指纹）</span>
          <span class="drop-pill"><LockKeyhole :size="13"/>只读内存解析，绝不解压到硬盘、绝不运行</span>
          <input type="file" class="sr-file" aria-label="选择待检查文件" @change="choose">
        </label>

        <p v-if="status" role="status" :aria-busy="loading" class="status-pill">{{ status }}</p>

        <div class="empty-grid">
          <div class="empty-card">
            <ShieldCheck :size="18"/>
            <strong>Word / 文本 / 脚本去活化直读</strong>
            <p>不启动 Office、不运行脚本，在内存里纯文本提取正文并高亮危险系统命令与可疑外链。</p>
          </div>
          <div class="empty-card">
            <FolderArchive :size="18"/>
            <strong>ZIP / APK 内存深扫与安全阅读</strong>
            <p>绝不解压到硬盘，内存展开全部条目逐个扫描；好文件点一下即可只读看完，绝不错过。</p>
          </div>
          <div class="empty-card">
            <Eye :size="18"/>
            <strong>PDF 脚本剥离与静态转图预览</strong>
            <p>抽离内嵌跳转链接与隐藏 JS，支持一键光栅化为纯静态像素图，彻底拿掉执行权。</p>
          </div>
        </div>
      </template>

      <!-- 已选文件：顶部紧凑通栏文件条 + 下方 100% 全宽报告与隔离查看台 -->
      <template v-else>
        <header class="file-bar" :class="{ dragging }">
          <div class="fb-main">
            <div class="fb-title-group">
              <div class="fb-name-row">
                <span class="fb-icon"><FileSearch :size="18"/></span>
                <p class="file-name">{{ visibleFileName(selected.name) }}</p>
                <span class="fb-size">{{ sizeLabel(selected.size) }}</span>
              </div>
              <div class="fb-compare">
                <span class="fb-cmp-label">表面后缀</span>
                <b class="cmp-ext">{{ fileExtension(selected.name) ? '.' + fileExtension(selected.name) : '无扩展名' }}</b>
                <span class="cmp-mid" :class="isMismatch ? 'bad' : result?.format ? 'ok' : 'neu'">
                  {{ isMismatch ? '与真实格式不符' : result?.format ? '匹配真实格式' : '核对中' }}
                </span>
                <strong class="detected-format">{{ result?.format?.name || (loading ? '正在解析文件头…' : '无法确认实际格式') }}</strong>
              </div>
            </div>

            <div class="fb-actions">
              <label class="act-btn swap-btn">
                <FileSearch :size="14"/><span>更换文件</span>
                <input type="file" class="sr-file" aria-label="选择待检查文件" @change="choose">
              </label>
              <button class="tool-primary act-btn" :disabled="!selected || loading" @click="selected && examine(selected)">
                <RefreshCw :size="14"/>重新检查
              </button>
              <button class="act-btn" :disabled="!selected" @click="clear">
                <Trash2 :size="14"/>清空
              </button>
            </div>
          </div>

          <div class="fb-folds">
            <details :key="'info-' + request" class="fold-card">
              <summary>文件基本信息</summary>
              <dl class="file-info">
                <dt>文件大小</dt><dd>{{ sizeLabel(selected.size) }}（{{ selected.size.toLocaleString() }} 字节）</dd>
                <dt>扩展名</dt><dd>{{ fileExtension(selected.name) || '无' }}</dd>
                <dt>浏览器 MIME</dt><dd>{{ selected.type || '浏览器未提供' }}（仅供参考，不用于判断真实格式）</dd>
              </dl>
            </details>

            <details v-if="result" class="fingerprint fold-card" :key="'hash-' + request">
              <summary><Fingerprint :size="14"/>文件指纹 · SHA-256</summary>
              <code v-if="result.sha256">{{ result.sha256 }}</code>
              <p class="fold-note">{{ result.hashNote }}</p>
              <button type="button" class="mini-btn" :disabled="!result.sha256" @click="copy(result.sha256)">
                <Copy :size="12"/>复制 SHA-256
              </button>
            </details>
          </div>
        </header>

        <p v-if="status && loading" role="status" aria-busy="true" class="status-pill">{{ status }}</p>

        <!-- 全宽主报告与隔离查看台 -->
        <div v-if="result" class="report-shell">
          <!-- 1. 通栏总评横幅（左结论 + 右一键微步/复制报告） -->
          <div class="file-summary" :class="{ alert: hasAlert, limited: !hasAlert && hasLimited }" aria-live="polite">
            <div class="sum-top">
              <ShieldAlert v-if="hasAlert" :size="24"/>
              <FileWarning v-else-if="hasLimited" :size="24"/>
              <CheckCircle2 v-else :size="24"/>
              <div>
                <h3>{{ result.summary }}</h3>
                <p>这是当前本机静态检查范围内的结果，文件全程未被打开或运行；仍不能替代杀毒软件保证绝对安全。</p>
              </div>
            </div>
            <div class="sum-actions">
              <button
                v-if="result.sha256"
                type="button"
                class="tb-trigger-btn"
                :disabled="tbBusy"
                @click="queryThreatBook(false)"
              >
                <ShieldCheck :size="14"/>
                {{ tbBusy ? '正在查询微步权威病毒库…' : `${tbReport ? '重新核对微步病毒库' : '一键查微步权威病毒库'}（剩 ${threatbookState.quotas.file_report.remaining}/${threatbookState.quotas.file_report.limit}）` }}
              </button>
              <button type="button" class="copy-report-btn" @click="copy(inspectionReport(result))">
                <Copy :size="14"/>复制检查报告
              </button>
            </div>
          </div>

          <!-- 1.5 微步在线多引擎权威查杀结果（全宽舒展展示） -->
          <div ref="tbCardRef">
            <p v-if="tbError" role="alert" class="tb-err">{{ tbError }}</p>
            <section
              v-if="tbReport"
              class="tb-card"
              :class="{
                bad: tbReport.status === 'found' && tbReport.threat_level === 'malicious',
                warn: tbReport.status === 'found' && tbReport.threat_level === 'suspicious',
                ok: tbReport.status === 'found' && tbReport.threat_level === 'clean',
                info: tbReport.status !== 'found',
              }"
              aria-label="微步在线多引擎查毒结论"
            >
              <div class="tb-head">
                <div class="tb-title-wrap">
                  <span class="tb-badge">微步云沙箱 · 多引擎权威复核</span>
                  <span v-if="tbReport.cached" class="tb-cache-pill">本机缓存命中 · 零额度消耗</span>
                  <span v-else-if="tbCheckedAt" class="tb-cache-pill">已更新 · {{ tbCheckedAt }}</span>
                </div>
                <button type="button" class="mini-btn" @click="openUrl(tbReport.permalink)">
                  <span>查看官网完整报告</span><ExternalLink :size="12"/>
                </button>
              </div>

              <!-- 命中已有报告 -->
              <template v-if="tbReport.status === 'found'">
                <div class="tb-verdict">
                  <strong v-if="tbReport.threat_level === 'malicious'">
                    权威定性：恶意文件（{{ tbReport.detect_rate }} 款主流杀毒引擎检出威胁）
                  </strong>
                  <strong v-else-if="tbReport.threat_level === 'suspicious'">
                    权威定性：存在可疑风险（{{ tbReport.detect_rate }} 款杀毒引擎报警）
                  </strong>
                  <strong v-else>
                    权威定性：暂未发现病毒（{{ tbReport.detect_rate || '0 引擎检出' }}{{ tbReport.is_whitelist ? ' · 命中官方白名单' : '' }}）
                  </strong>
                  <p class="tb-sub">
                    <template v-if="tbReport.malware_type || tbReport.malware_family">
                      威胁类型：{{ tbReport.malware_type || '未知' }}{{ tbReport.malware_family ? ` / 家族：${tbReport.malware_family}` : '' }}
                    </template>
                    <template v-if="tbReport.threat_score !== null && tbReport.threat_score !== undefined">
                      {{ (tbReport.malware_type || tbReport.malware_family) ? ' · ' : '' }}微步风险分：{{ tbReport.threat_score }}/100
                    </template>
                    <template v-if="tbReport.last_detection_time">
                      · 最近检测：{{ tbReport.last_detection_time }}
                    </template>
                  </p>
                </div>

                <div v-if="tbReport.detections?.length" class="tb-engines">
                  <small>已报警的杀毒引擎（展示前 {{ tbReport.detections.length }} 家）：</small>
                  <div class="tb-engine-grid">
                    <div v-for="det in tbReport.detections" :key="det.engine" class="tb-eng-item">
                      <b>{{ det.engine_cn }}</b>
                      <code>{{ det.result }}</code>
                    </div>
                  </div>
                </div>
              </template>

              <!-- 正在分析中 -->
              <template v-else-if="tbReport.status === 'scanning'">
                <p class="tb-msg">{{ tbReport.message }}</p>
                <div class="tb-foot-actions">
                  <button type="button" class="tb-trigger-btn" :disabled="tbBusy" @click="queryThreatBook(true)">
                    <RefreshCw :size="13"/>{{ tbBusy ? '正在刷新…' : '刷新云沙箱分析结果' }}
                  </button>
                </div>
              </template>

              <!-- 库中暂无记录：按需隐私知情同意后可上传云沙箱 -->
              <template v-else>
                <p class="tb-msg">{{ tbReport.message }}</p>
                <div v-if="selected && selected.size <= 20 * 1024 * 1024" class="tb-upload-box">
                  <label class="tb-consent">
                    <input v-model="tbUploadConsent" type="checkbox">
                    <span>我确认该文件不含身份证、银行卡、私人合同等敏感隐私，同意上传至微步云沙箱做多引擎与动态行为检测。</span>
                  </label>
                  <button
                    type="button"
                    class="tb-trigger-btn"
                    :disabled="!tbUploadConsent || tbUploading"
                    @click="uploadToThreatBook"
                  >
                    {{ tbUploading ? '正在上传至微步云沙箱…' : `上传原文件到微步云沙箱深度查杀（剩 ${threatbookState.quotas.file_upload.remaining}/${threatbookState.quotas.file_upload.limit}）` }}
                  </button>
                </div>
              </template>
            </section>
          </div>

          <p v-if="copyStatus" role="status" class="copy-tip">{{ copyStatus }}</p>
          <textarea v-if="copyFallback" aria-label="待复制内容" :value="copyFallback" readonly rows="4" class="copy-fallback"></textarea>

          <!-- 2. 隔离区文件内容预览（全宽大视野！） -->
          <section v-if="contentPreview" class="content-box" aria-label="隔离区文件内容预览">
            <div class="cb-head">
              <span class="cb-tag"><FileCode2 :size="12"/>隔离区内容查看（只读、不运行）</span>
              <h4>{{ contentPreview.title }}</h4>
              <p>{{ contentPreview.note }}</p>
            </div>

            <!-- 危险命令高亮警示 -->
            <div v-if="contentPreview.dangerHits?.length" class="danger-strip">
              <b>在文本中发现可疑命令或脚本关键词：</b>
              <ul>
                <li v-for="hit in contentPreview.dangerHits" :key="hit.pattern">
                  <code>{{ hit.pattern }}</code> — {{ hit.reason }}
                </li>
              </ul>
            </div>

            <!-- 纯文本 / Word 正文 -->
            <template v-if="contentPreview.kind === 'text' || contentPreview.kind === 'docx'">
              <pre class="code-viewer">{{ contentPreview.text }}</pre>
              <p v-if="contentPreview.truncated" class="fold-note">内容较长，仅安全截取前部预览。</p>
            </template>

            <!-- 图片安全重绘 Canvas 预览（零 <img> 元素） -->
            <div v-else-if="contentPreview.kind === 'image'" class="canvas-preview-wrap">
              <canvas ref="imageCanvas" class="preview-canvas"></canvas>
            </div>

            <!-- PDF 外链/脚本原文 + 一键静态转图查看版面 -->
            <template v-else-if="contentPreview.kind === 'pdf'">
              <div v-if="contentPreview.pdfScripts?.length" class="danger-strip">
                <b>提取到的 PDF 隐藏脚本代码（已隔离，未执行）：</b>
                <pre v-for="(sc, idx) in contentPreview.pdfScripts" :key="idx" class="mini-code">{{ sc }}</pre>
              </div>
              <div v-if="contentPreview.pdfUris?.length" class="uri-box">
                <b>提取到的 PDF 内嵌跳转链接（{{ contentPreview.pdfUris.length }} 条，不可直接点击）：</b>
                <div v-for="(u, idx) in contentPreview.pdfUris" :key="idx" class="uri-row">
                  <code>{{ u }}</code>
                  <button type="button" class="mini-btn" @click="checkPdfUri(u)">核验此链</button>
                </div>
              </div>
              <div class="pdf-render-bar">
                <button type="button" class="render-pdf-btn" :disabled="pdfBusy" @click="renderPdfStatic">
                  <Eye :size="14"/>{{ pdfBusy ? '正在把 PDF 转为静态图…' : pdfPages.length ? '重新渲染 PDF 页面' : '安全预览 PDF 页面（转静态图，禁用所有链接与脚本）' }}
                </button>
                <p v-if="pdfError" class="fold-note err-txt">{{ pdfError }}</p>
              </div>
              <div v-if="pdfPages.length" class="pdf-stage">
                <div class="pdf-pager">
                  <span>共 {{ pdfTotalPages }} 页（隔离展示前 {{ pdfPages.length }} 页纯静态图）</span>
                  <div class="pager-btns">
                    <button
                      v-for="(pg, idx) in pdfPages"
                      :key="pg.page"
                      type="button"
                      :class="{ active: idx === activePdfPage }"
                      @click="switchPdfPage(idx)"
                    >第 {{ pg.page }} 页</button>
                  </div>
                </div>
                <div class="canvas-preview-wrap">
                  <canvas ref="pdfCanvas" class="preview-canvas"></canvas>
                </div>
              </div>
            </template>

            <!-- ZIP / APK 内存深扫实锤证据 + 多层嵌套自动递归探测 + 包内文件一键安全阅读 -->
            <template v-else-if="contentPreview.kind === 'zip' && contentPreview.zipScan">
              <div v-if="contentPreview.zipScan.nestedArchivesScanned > 0" class="nested-banner">
                <FolderArchive :size="15"/>
                <span>
                  已自动钻探 <b>{{ contentPreview.zipScan.nestedArchivesScanned }}</b> 个嵌套“套娃”压缩包（最深探测至第 <b>{{ contentPreview.zipScan.maxDepthReached }}</b> 层；全程纯内存只读，带防压缩包炸弹熔断保护）
                </span>
              </div>
              <div v-if="contentPreview.zipScan.fuseTriggered" class="fuse-strip">
                <ShieldAlert :size="15"/>
                <span>{{ contentPreview.zipScan.fuseTriggered }}</span>
              </div>

              <!-- 1. 命中的实锤危险脚本/代码原句 -->
              <div v-if="zipDangerEntries.length" class="zip-deep-danger">
                <div v-for="entry in zipDangerEntries" :key="entry.name" class="zdd-card">
                  <div class="zdd-head">
                    <div class="zdd-title-row">
                      <b>实锤风险：{{ visibleFileName(entry.name) }}</b>
                      <span v-if="entry.depth > 1" class="depth-badge">第 {{ entry.depth }} 层嵌套</span>
                    </div>
                    <button type="button" class="mini-btn" :disabled="zipEntryBusy" @click="inspectZipItem(entry.name, entry.pathChain)">查看完整源码</button>
                  </div>
                  <div class="zdd-tags">
                    <span v-for="h in entry.dangerHits" :key="h.pattern" class="zdd-pill">{{ h.pattern }}（{{ h.reason }}）</span>
                    <span v-for="u in entry.riskyUrls" :key="u" class="zdd-pill">可疑链接：{{ u }}</span>
                  </div>
                  <pre v-if="entry.evidenceLines.length" class="mini-code">{{ entry.evidenceLines.join('\n') }}</pre>
                </div>
              </div>

              <!-- 2. 已扫完且无高危指令的包内文件（点一下直接看，好文件绝不错过） -->
              <div v-if="zipCleanEntries.length" class="zip-deep-clean">
                <div class="zdc-head">
                  <CheckCircle2 :size="15"/>
                  <span>以下 {{ zipCleanEntries.length }} 个包内文本已隔离扫描，未发现下载外链或系统修改指令（点击直接安全阅读）：</span>
                </div>
                <div class="zdc-chips">
                  <button
                    v-for="entry in zipCleanEntries"
                    :key="entry.name"
                    type="button"
                    class="zdc-chip"
                    :disabled="zipEntryBusy"
                    @click="inspectZipItem(entry.name, entry.pathChain)"
                  >
                    <Eye :size="13"/>
                    <span>{{ visibleFileName(entry.name) }}</span>
                    <em v-if="entry.depth > 1" class="chip-depth">第{{ entry.depth }}层</em>
                  </button>
                </div>
              </div>

              <p v-if="contentPreview.zipScan.skippedBinaryCount > 0 || contentPreview.zipScan.encryptedCount > 0" class="fold-note">
                另有 {{ contentPreview.zipScan.skippedBinaryCount }} 个二进制/嵌套包条目{{ contentPreview.zipScan.encryptedCount ? `、${contentPreview.zipScan.encryptedCount} 个加密条目` : '' }}无法按纯文本直读；若不确定是否为正常文件，可用上方一键查微步病毒库或展开 SHA-256 指纹核验。
              </p>

              <!-- 选中的单条内部文件完整预览框 -->
              <div v-if="zipEntryView" class="zip-viewer">
                <div class="zv-head">
                  <b>正在隔离查看：{{ visibleFileName(zipEntryView.name) }}</b>
                  <button type="button" class="zv-close" @click="zipEntryView = null"><X :size="14"/></button>
                </div>
                <p class="fold-note">{{ zipEntryView.note }}</p>
                <div v-if="zipEntryView.dangerHits.length" class="danger-strip">
                  <b>该条目命中高危脚本命令：</b>
                  <ul>
                    <li v-for="hit in zipEntryView.dangerHits" :key="hit.pattern"><code>{{ hit.pattern }}</code> — {{ hit.reason }}</li>
                  </ul>
                </div>
                <pre v-if="zipEntryView.text" class="code-viewer">{{ zipEntryView.text }}</pre>
              </div>
            </template>

            <!-- 二进制 Hex 头 + 可读字符串 -->
            <template v-else-if="contentPreview.kind === 'hex'">
              <pre class="code-viewer hex-code">{{ contentPreview.hexDump }}</pre>
              <div v-if="contentPreview.strings?.length" class="str-box">
                <small>提取到的可读字符串片段（Strings）：</small>
                <div class="str-pills">
                  <code v-for="(s, idx) in contentPreview.strings" :key="idx">{{ s }}</code>
                </div>
              </div>
            </template>
          </section>

          <!-- 3. 发现的特征与依据（宽屏 2 列卡片网格，告别长条拥挤！） -->
          <div class="findings-wrap">
            <h3 class="sec-title">发现的特征与依据（{{ result.findings.length }} 项）</h3>
            <div class="findings">
              <article v-for="item in result.findings" :key="item.id" :data-level="item.level">
                <div class="f-head">
                  <h4>{{ item.title }}</h4>
                  <span class="f-pill">{{ item.level === 'alert' ? '高危警示' : item.level === 'limited' ? '检查边界' : '格式依据' }}</span>
                </div>
                <p><strong>依据：</strong>{{ item.evidence }}</p>
                <p class="f-adv"><strong>建议：</strong>{{ item.advice }}</p>
              </article>
            </div>
          </div>

          <!-- 4. 压缩包 / APK / Office 目录结构 -->
          <details v-if="result.zip" class="zip-structure fold-card" :key="'zip-' + request">
            <summary><FolderArchive :size="15"/>压缩包 / Office 目录结构（{{ result.zip.entries.length }} 项）</summary>
            <p class="fold-note">目录声明 {{ result.zip.declaredCount ?? '未知数量的' }} 个条目；已列出 {{ result.zip.entries.length }} 个，其中普通文件 {{ result.zip.entries.filter(e => !e.directory).length }} 个。点击任意条目的「查看内容」可在内存单独窥视，不会解压到硬盘。</p>

            <div v-if="zipEntryView" class="zip-viewer">
              <div class="zv-head">
                <b>正在隔离查看：{{ visibleFileName(zipEntryView.name) }}</b>
                <button type="button" class="zv-close" @click="zipEntryView = null"><X :size="14"/></button>
              </div>
              <p class="fold-note">{{ zipEntryView.note }}</p>
              <div v-if="zipEntryView.dangerHits.length" class="danger-strip">
                <b>该条目命中高危脚本命令：</b>
                <ul>
                  <li v-for="hit in zipEntryView.dangerHits" :key="hit.pattern"><code>{{ hit.pattern }}</code> — {{ hit.reason }}</li>
                </ul>
              </div>
              <pre v-if="zipEntryView.text" class="code-viewer">{{ zipEntryView.text }}</pre>
            </div>

            <ol v-if="displayed.length" class="zip-entries">
              <li v-for="(item, index) in displayed" :key="index">
                <div class="ze-row">
                  <div class="ze-meta">
                    <b>{{ visibleFileName(item.name) }}</b>
                    <span>{{ entryType(item.name) }} · 声明 {{ sizeLabel(item.size) }} / 压缩后 {{ sizeLabel(item.compressed) }}{{ item.encrypted ? ' · 加密条目' : '' }}{{ item.symlink ? ' · 符号链接' : '' }}</span>
                  </div>
                  <button
                    v-if="!item.directory && !item.encrypted && item.size <= 512 * 1024"
                    type="button"
                    class="mini-btn"
                    :disabled="zipEntryBusy"
                    @click="inspectZipItem(item.name)"
                  >查看内容</button>
                </div>
              </li>
            </ol>
            <button v-if="displayed.length < result.zip.entries.length" type="button" class="mini-btn" @click="shown += 50">再显示 50 个条目</button>
          </details>

          <!-- 5. 下一步建议 + 权威病毒库复核 -->
          <section class="next-step">
            <div class="ns-head">
              <h3>不确定是不是好文件？这样核实不踩坑</h3>
              <p>{{ hasAlert ? '上方已标出具体风险依据，确认清楚前不要双击运行。如果是熟人/工作发来的正经文件，可先在上方隔离区看完文字内容，或通过下方指纹查权威病毒库二次确认。' : '在当前静态检查范围内未发现恶意特征；若仍不放心，可用下方指纹去权威病毒库做二次核对，确认来源正常即可放心使用。' }}</p>
            </div>

            <div v-if="result.sha256" class="intel-box">
              <div class="intel-head">
                <Fingerprint :size="15"/>
                <b>多引擎权威病毒库复核（优先仅传 SHA-256 指纹，不泄露原文件）</b>
              </div>
              <div class="intel-actions">
                <button type="button" class="intel-btn" :disabled="tbBusy" @click="queryThreatBook(false)">
                  <ShieldCheck :size="14"/><span>{{ tbBusy ? '查询中…' : '站内一键查微步病毒库' }}</span>
                </button>
                <button type="button" class="intel-btn secondary" @click="openThreatIntel('threatbook')">
                  <span>打开微步网页版</span><ExternalLink :size="13"/>
                </button>
                <button type="button" class="intel-btn secondary" @click="openThreatIntel('virustotal')">
                  <span>查 VirusTotal（70+ 引擎）</span><ExternalLink :size="13"/>
                </button>
              </div>
            </div>

            <button v-if="canCheckMaterial" type="button" class="handoff-btn" @click="emit('open-tool', 'material')">
              <span>这是对方发来的回执/PDF 凭证？去「材料真实性核查」查篡改与 AI 痕迹</span>
              <ArrowRight :size="14"/>
            </button>
          </section>

          <details class="fold-card">
            <summary>本次检查范围与资源上限</summary>
            <p class="fold-note">静态解析最多读取 4 MiB，文件头最多 64 KiB，ZIP 中央目录最多 2 MiB、512 个条目、单条名称最多 2048 字节。本次静态读取 {{ sizeLabel(result.bytesRead) }}；指纹另行读取不超过 32 MiB 的整个文件。</p>
            <p class="fold-note">支持对嵌套 ZIP 在纯内存里做最多 3 层有限递归深扫（单嵌套包 ≤ 8 MiB、累计解压 ≤ 16 MiB、单条压缩比超 100 倍自动熔断防压缩包炸弹）。不验证数字签名，不替代杀毒软件；RAR、7z 只识别外层格式；OLE 不解析内部流。</p>
          </details>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.file-workspace { display:grid; gap:18px; min-width:0; }

/* 空状态：大气拖放区 + 三栏能力亮点卡 */
.file-drop { position:relative; display:grid; justify-items:center; text-align:center; gap:10px; padding:38px 24px; border-radius:22px; border:1.5px dashed rgba(0,0,0,0.14); background:#f5f5f7; cursor:pointer; transition:all .18s ease; margin:0; overflow:hidden; }
.file-drop:hover,.file-drop.dragging { border-color:#0071e3; background:rgba(0,113,227,0.04); }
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

/* 已选文件：顶部紧凑通栏文件条 */
.file-bar { display:grid; gap:12px; padding:16px 20px; border-radius:20px; background:#f5f5f7; border:1.5px solid rgba(0,0,0,0.06); transition:border-color .18s ease, background .18s ease; }
.file-bar.dragging { border-color:#0071e3; border-style:dashed; background:rgba(0,113,227,0.04); }
.fb-main { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; }
.fb-title-group { display:grid; gap:8px; min-width:0; flex:1 1 460px; }
.fb-name-row { display:flex; align-items:center; gap:9px; flex-wrap:wrap; min-width:0; }
.fb-icon { width:34px; height:34px; border-radius:10px; background:#ffffff; color:#0071e3; display:grid; place-items:center; flex:none; box-shadow:0 1px 4px rgba(0,0,0,0.06); }
.file-name { margin:0; font-size:16.5px; font-weight:600; color:#1d1d1f; unicode-bidi:plaintext; overflow-wrap:anywhere; }
.fb-size { padding:2px 9px; border-radius:980px; background:#e8ecef; color:#485a64; font-size:13.5px; font-weight:600; flex:none; }
.fb-compare { display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:7px 12px; border-radius:11px; background:#ffffff; border:1px solid rgba(0,0,0,0.07); }
.fb-cmp-label { font-size:13.5px; color:#6e6e73; }
.cmp-ext { font-family:ui-monospace,Consolas,monospace; font-size:15px; color:#1d1d1f; padding:1px 7px; border-radius:6px; background:#f2f4f7; }
.detected-format { font-size:15px; color:#1b3e4c; }
.cmp-mid { padding:2px 10px; border-radius:999px; font-size:13px; font-weight:700; white-space:nowrap; }
.cmp-mid.bad { background:#b54428; color:#fff; }
.cmp-mid.ok { background:#dcf0e5; color:#1c593a; }
.cmp-mid.neu { background:#e7eff2; color:#486370; }

.fb-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; flex:none; }
.act-btn { position:relative; display:inline-flex; align-items:center; gap:6px; padding:8px 14px; font-size:14.5px; font-weight:600; border-radius:980px; cursor:pointer; overflow:hidden; }
.swap-btn { background:#ffffff; color:#1d1d1f; border:1px solid rgba(0,0,0,0.12); transition:background .15s ease; }
.swap-btn:hover { background:#eceef2; }

.fb-folds { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px; align-items:start; }
.status-pill { margin:0; padding:9px 14px; border-radius:12px; background:#eff5f7; border:1px solid #d1dfe4; color:#2b4f5d; font-size:14.5px; }

.fold-card { padding:10px 14px; border-radius:12px; background:#fff; border:1px solid rgba(0,0,0,0.08); font-size:14.5px; }
.fold-card summary { display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:600; color:#224756; }
.file-info { margin:10px 0 0; display:grid; grid-template-columns:auto minmax(0,1fr); gap:6px 14px; font-size:14px; }
dt { font-weight:600; color:#4d6774; }
dd { margin:0; overflow-wrap:anywhere; color:#1f3b47; }
.fingerprint code { display:block; margin:8px 0 6px; padding:8px 10px; border-radius:8px; background:#f2f6f8; overflow-wrap:anywhere; font-size:13.5px; font-family:ui-monospace,Consolas,monospace; user-select:all; color:#1d3a45; }
.fold-note { margin:6px 0; font-size:14px; color:#57707c; line-height:1.55; }
.err-txt { color:#8e3015; }
.mini-btn { display:inline-flex; align-items:center; gap:5px; padding:5px 12px; font-size:14px; border-radius:8px; flex:none; }

/* 全宽主报告容器 */
.report-shell { display:grid; gap:18px; padding:22px; border-radius:22px; background:#f5f5f7; border:0; min-width:0; }

.file-summary { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; padding:16px 20px; border-radius:16px; background:#ecf6f0; border:1px solid #b8d7c5; color:#1f4e37; }
.file-summary.alert { background:#fbece6; border-color:#dfa994; color:#742e16; }
.file-summary.limited { background:#fdf6e6; border-color:#e2c68a; color:#6b4b12; }
.sum-top { display:flex; align-items:flex-start; gap:12px; flex:1 1 380px; }
.sum-top svg { flex:none; margin-top:2px; }
.sum-top h3 { margin:0; font-size:18px; line-height:1.35; }
.sum-top p { margin:4px 0 0; font-size:14.5px; line-height:1.5; }
.sum-actions { display:flex; flex-wrap:wrap; gap:9px; align-items:center; flex:none; }
.tb-trigger-btn { display:inline-flex; align-items:center; gap:6px; padding:9px 18px; font-size:15px; font-weight:600; border-radius:980px; background:#0071e3; border:0; color:#fff; }
.tb-trigger-btn:hover:not(:disabled) { background:#0077ed; }
.tb-trigger-btn:disabled { opacity:.55; cursor:not-allowed; }
.copy-report-btn { display:inline-flex; align-items:center; gap:6px; padding:9px 16px; font-size:15px; font-weight:600; border-radius:980px; background:#fff; border:0; color:#1d1d1f; box-shadow:0 1px 4px rgba(0,0,0,0.06); }

.tb-err { margin:0; padding:10px 14px; border-radius:10px; background:#fbece6; border:1px solid #e0b09b; color:#862d13; font-size:14.5px; }
.tb-card { display:grid; gap:10px; padding:16px 18px; border-radius:16px; background:#fff; border:1.5px solid #9ab9c5; }
.tb-card.bad { background:#fef5f2; border-color:#d88e74; }
.tb-card.warn { background:#fffbf0; border-color:#d9b568; }
.tb-card.ok { background:#eff8f3; border-color:#8ec4a6; }
.tb-card.info { background:#f3f8fa; border-color:#a5c2cd; }
.tb-head { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
.tb-title-wrap { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.tb-badge { padding:3px 10px; border-radius:999px; background:#234a5a; color:#fff; font-size:13.5px; font-weight:700; }
.tb-card.bad .tb-badge { background:#b54428; }
.tb-card.ok .tb-badge { background:#1e6b44; }
.tb-cache-pill { padding:3px 10px; border-radius:999px; background:#e5f2ea; color:#1f5a3b; font-size:13.5px; font-weight:600; }
.tb-verdict { display:grid; gap:4px; }
.tb-verdict strong { font-size:16.5px; color:#1c3b47; }
.tb-card.bad .tb-verdict strong { color:#862b12; }
.tb-card.ok .tb-verdict strong { color:#1a5738; }
.tb-sub { margin:0; font-size:14.5px; color:#4f6874; line-height:1.5; }
.tb-msg { margin:0; font-size:14.5px; color:#2f4c58; line-height:1.55; }
.tb-engines { display:grid; gap:8px; }
.tb-engines small { font-size:13.5px; font-weight:600; color:#7a2e17; }
.tb-engine-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(210px, 1fr)); gap:8px; }
.tb-eng-item { display:grid; gap:2px; padding:8px 10px; border-radius:9px; background:#fff; border:1px solid #e7c0b1; }
.tb-eng-item b { font-size:14px; color:#2b414c; }
.tb-eng-item code { font-size:13px; color:#9c3215; overflow-wrap:anywhere; }
.tb-upload-box { display:grid; gap:10px; padding:12px 14px; border-radius:10px; background:#fff; border:1px dashed #9fbcc7; }
.tb-consent { display:flex; align-items:flex-start; gap:8px; font-size:14.5px; color:#385461; line-height:1.5; cursor:pointer; }
.tb-consent input { margin-top:4px; flex:none; }
.tb-foot-actions { display:flex; flex-wrap:wrap; gap:8px; }
.intel-btn.secondary { background:#fff; border:1px solid #a9c4ce; color:#1e4a5b; }
.intel-btn.secondary:hover { background:#e7f2f5; filter:none; }
.copy-tip { margin:0; font-size:14px; color:#2b5c44; }
.copy-fallback { width:100%; font-size:14px; font-family:ui-monospace,Consolas,monospace; border-radius:10px; border:1px solid #c8d7dc; padding:10px; }

/* 隔离区内容预览卡（全宽大视窗） */
.content-box { display:grid; gap:12px; padding:18px 20px; border-radius:16px; background:#fff; border:1.5px solid #b5cdd6; }
.cb-head { display:grid; gap:4px; }
.cb-tag { justify-self:start; display:inline-flex; align-items:center; gap:5px; padding:3px 10px; border-radius:999px; background:#e5f3ec; color:#1b5a3c; font-size:13.5px; font-weight:700; }
.cb-head h4 { margin:2px 0 0; font-size:17px; color:#1a3a47; }
.cb-head p { margin:0; font-size:14.5px; color:#57707c; line-height:1.55; }
.danger-strip { padding:10px 14px; border-radius:10px; background:#fbeee9; border:1px solid #e1b29f; color:#7c2e16; font-size:14.5px; display:grid; gap:5px; }
.danger-strip ul { margin:0; padding-left:18px; display:grid; gap:4px; }
.code-viewer { margin:0; padding:14px 16px; max-height:320px; overflow:auto; border-radius:10px; background:#192831; color:#e3eff3; font-family:ui-monospace,Consolas,monospace; font-size:14px; line-height:1.6; white-space:pre-wrap; word-break:break-word; }
.hex-code { font-size:13.5px; white-space:pre; overflow-x:auto; }
.mini-code { margin:4px 0 0; padding:10px 14px; border-radius:9px; background:#192831; color:#f7d5c6; font-family:ui-monospace,Consolas,monospace; font-size:13.5px; line-height:1.6; white-space:pre-wrap; word-break:break-word; }
.str-box { display:grid; gap:6px; }
.str-box small { font-size:13.5px; color:#516a76; font-weight:600; }
.str-pills { display:flex; flex-wrap:wrap; gap:6px; }
.str-pills code { padding:3px 9px; border-radius:6px; background:#eef4f6; border:1px solid #d1dfe4; color:#1f3f4d; font-size:13.5px; }
.uri-box { display:grid; gap:8px; padding:10px 14px; border-radius:10px; background:#fdf6e6; border:1px solid #e2c68a; font-size:14.5px; color:#6b4b12; }
.uri-row { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:6px 10px; border-radius:8px; background:#fff; border:1px solid #e7d4a8; }
.uri-row code { font-size:13.5px; color:#1d3b47; overflow-wrap:anywhere; }
.pdf-render-bar { display:grid; gap:5px; }
.render-pdf-btn { justify-self:start; display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:9px 16px; border-radius:980px; background:#234a5a; border:1px solid #234a5a; color:#fff; font-size:14.5px; font-weight:600; }
.pdf-stage { display:grid; gap:10px; }
.pdf-pager { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:14.5px; color:#486370; }
.pager-btns { display:flex; gap:6px; }
.pager-btns button { padding:4px 11px; font-size:13.5px; border-radius:7px; }
.pager-btns button.active { background:#234a5a; border-color:#234a5a; color:#fff; }
.canvas-preview-wrap { display:grid; place-items:center; padding:12px; border-radius:10px; background:#e9eff1; border:1px solid #d0dde2; overflow:auto; }
.preview-canvas { display:block; max-width:100%; height:auto; border-radius:6px; box-shadow:0 4px 14px #142a3420; }

/* 发现的特征与依据：宽屏 2 列卡片网格 */
.findings-wrap { display:grid; gap:10px; }
.sec-title { margin:0; font-size:16.5px; color:#1d1d1f; }
.findings { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:12px; }
.findings article { padding:14px 16px; border-radius:14px; background:#fff; border:1px solid #d5e0e3; border-left:4px solid #8ea6b0; display:grid; align-content:start; gap:6px; }
.findings article[data-level=alert] { background:#fef6f2; border-color:#e2b39f; border-left-color:#b55233; }
.findings article[data-level=limited] { background:#fffdf5; border-color:#e2cf9f; border-left-color:#b98220; }
.f-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.f-head h4 { margin:0; font-size:15.5px; color:#1d3a45; }
.findings article[data-level=alert] h4 { color:#7c2e16; }
.f-pill { flex:none; padding:2px 9px; border-radius:999px; font-size:13px; font-weight:600; background:#e7eff2; color:#3c5866; }
.findings article[data-level=alert] .f-pill { background:#b55233; color:#fff; }
.findings article[data-level=limited] .f-pill { background:#f4e3bd; color:#78510d; }
.findings p { margin:0; font-size:14.5px; line-height:1.55; color:#48616d; overflow-wrap:anywhere; }
.findings .f-adv { color:#20404d; }

.zip-viewer { margin:6px 0; padding:14px 16px; border-radius:12px; background:#f3f8fa; border:1px solid #b5cdd6; display:grid; gap:8px; }
.zv-head { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:15px; color:#1b3e4c; }
.zv-close { padding:3px 6px; border-radius:6px; }
.zip-entries { margin:10px 0; padding-left:20px; max-height:320px; overflow:auto; display:grid; gap:8px; }
.zip-entries li { padding-bottom:8px; border-bottom:1px solid #e4ecef; font-size:14.5px; }
.ze-row { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.ze-meta { min-width:0; }
.zip-entries b { display:block; color:#1d3a45; unicode-bidi:plaintext; white-space:pre-wrap; overflow-wrap:anywhere; }
.zip-entries span { display:block; font-size:13.5px; color:#5a727e; }

.next-step { padding:16px 18px; border-radius:16px; background:#edf5f6; border:1px solid #cfe0e5; display:grid; gap:10px; }
.ns-head { display:grid; gap:4px; }
.next-step h3 { margin:0; font-size:16px; color:#1e4250; }
.next-step p { margin:0; font-size:14.5px; line-height:1.55; color:#3c5764; }
.intel-box { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; padding:12px 14px; border-radius:12px; background:#fff; border:1px solid #c7dadf; }
.intel-head { display:flex; align-items:center; gap:7px; font-size:14.5px; color:#1e4656; }
.intel-actions { display:flex; flex-wrap:wrap; gap:8px; }
.intel-btn { display:inline-flex; align-items:center; gap:5px; padding:7px 14px; border-radius:980px; background:#234a5a; border:1px solid #234a5a; color:#fff; font-size:14px; font-weight:600; }
.intel-btn:hover { filter:brightness(1.08); }

.nested-banner { display:flex; align-items:center; gap:8px; padding:10px 14px; border-radius:10px; background:#edf5fc; border:1px solid #b9d4ec; color:#184770; font-size:14px; line-height:1.5; }
.nested-banner svg { flex:none; color:#0071e3; }
.fuse-strip { display:flex; align-items:center; gap:8px; padding:10px 14px; border-radius:10px; background:#fff6e5; border:1px solid #e4c078; color:#7c4e08; font-size:14px; font-weight:600; }
.fuse-strip svg { flex:none; }
.zdd-title-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.depth-badge { padding:2px 8px; border-radius:999px; background:#b54428; color:#fff; font-size:13px; font-weight:700; }
.chip-depth { font-style:normal; padding:1px 6px; border-radius:999px; background:#d6eedf; color:#155233; font-size:13px; font-weight:700; }

.zip-deep-danger { display:grid; gap:10px; }
.zdd-card { padding:14px 16px; border-radius:12px; background:#fbeee9; border:1px solid #dfa994; border-left:4px solid #b54428; display:grid; gap:9px; }
.zdd-head { display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:15.5px; color:#7c2b14; }
.zdd-tags { display:flex; flex-wrap:wrap; gap:7px; }
.zdd-pill { padding:4px 11px; border-radius:999px; background:#fff; border:1px solid #e2b5a2; color:#863016; font-size:13.5px; font-weight:600; }
.zip-deep-clean { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; padding:12px 16px; border-radius:12px; background:#edf7f1; border:1px solid #badac7; }
.zdc-head { display:flex; align-items:center; gap:7px; font-size:14.5px; color:#1c5638; line-height:1.45; }
.zdc-head svg { flex:none; }
.zdc-chips { display:flex; flex-wrap:wrap; gap:8px; }
.zdc-chip { display:inline-flex; align-items:center; gap:5px; padding:6px 14px; border-radius:999px; background:#fff; border:1px solid #9ec7b0; color:#1b4f34; font-size:14.5px; font-weight:600; }
.zdc-chip:hover { background:#e2f2e9; }
.handoff-btn { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 14px; border-radius:12px; background:#fff; border:1px solid #a8c4ce; color:#1e4a5b; font-size:14.5px; font-weight:600; }
.handoff-btn:hover { background:#e7f2f5; }

@media(max-width:960px) {
  .empty-grid, .fb-folds, .findings { grid-template-columns:1fr; }
}
@media(max-width:520px) {
  .file-info { grid-template-columns:1fr; gap:3px; }
  dd { margin-bottom:6px; }
}
</style>
