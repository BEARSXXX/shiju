<script setup lang="ts">
import { computed, nextTick, onActivated, ref } from 'vue'
import {
  ArrowRight, Check, CheckCircle2, Copy, CreditCard, Eye, Globe, ImageUp, LifeBuoy,
  LockKeyhole, MessageSquareQuote, MessageSquareText, PhoneCall, ScanEye, ShieldAlert,
  ShieldCheck, Smartphone, Sparkles, Trash2, TriangleAlert
} from 'lucide-vue-next'
import { api } from '@runtime'
import { readImage } from './localFiles'
import { checkMessage, riskLevel } from './messageRules'
import {
  checkApp, checkNumber, checkSiteOrEmail, extractCluesFromText, findContact,
  findContactByNumber, findContactBySite, mentionedApps
} from './channelBook'
import { cardInfo, checkMaterial } from './materialRules'
import { sanitizeForCloud, type SanitizeResult } from './textSanitizer'
import { appHandoff, channelCluesHandoff, redactedShotHandoff, siteHandoff, urlPreviewHandoff } from './handoff'
import './messageCheck.css'

interface Risk { title: string; level: '高' | '中' | '低'; evidence: string; advice: string }
interface Analysis { text: string; risks: Risk[]; summary: string }

interface ShotItem {
  id: string
  name: string
  dataUrl: string
  redacted?: boolean
}

interface ShotMaskSummary {
  enabled: boolean
  count: number
  labels: string[]
  previews: string[]
  note?: string
}

interface EntityRow {
  id: string
  kind: 'phone' | 'site' | 'card' | 'app'
  label: string
  value: string
  severity: 'high' | 'mid' | 'ok' | 'info'
  badge: string
  detail: string
  sandboxUrl?: string
  appName?: string
}

const emit = defineEmits<{ 'check-app': []; 'open-tool': [id: string] }>()

const MAX_SHOTS = 5
const LOCAL_OCR_AVAILABLE = location.protocol !== 'file:' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
const SKIP_AUTO_MASK_TYPES = new Set(['long_number'])

const inputMode = ref<'text' | 'shot'>('text')
const message = ref('')
const localChecked = ref(false)
const useAi = ref(false)
const autoMask = ref(true)
const shotAutoMask = ref(true)
const lastMaskUsed = ref(false)
const lastShotMask = ref<ShotMaskSummary | null>(null)
const shots = ref<ShotItem[]>([])
const redactedBadge = ref('')
const dragging = ref(false)
const busy = ref(false)
const status = ref('')
const modelResult = ref<Analysis | null>(null)
const lastSanitize = ref<SanitizeResult | null>(null)
const localOcrHintText = ref('')
const copiedReply = ref(false)
const shotInput = ref<HTMLInputElement | null>(null)
const reportEl = ref<HTMLElement | null>(null)
let request = 0
let shotSeq = 0

const matches = computed(() => localChecked.value ? checkMessage(message.value) : [])
const level = computed(() => riskLevel(matches.value))
const activeText = computed(() => {
  const base = modelResult.value?.text || message.value
  return localOcrHintText.value ? `${base}\n${localOcrHintText.value}` : base
})
const hasReport = computed(() => localChecked.value || Boolean(modelResult.value))
const appsFound = computed(() => hasReport.value ? mentionedApps(activeText.value) : [])

// 实时从当前文本（用户输入、截图抄录及本机离线 OCR）提取结构化实体，并用本机 192 家官方库 + BIN 码做零幻觉交叉核验
const extractedClues = computed(() => hasReport.value ? extractCluesFromText(activeText.value) : null)

const matchedOfficial = computed(() => {
  const c = extractedClues.value
  if (!c) return null
  return findContact(c.claimed)
    ?? findContactByNumber(c.number)
    ?? findContactBySite(c.site, c.claimed)
    ?? findContact(activeText.value)
})

function maskCardDisplay(raw: string): string {
  const d = raw.replace(/\D/g, '')
  if (d.length < 10) return raw
  return `${d.slice(0, 6)} **** ${d.slice(-4)}`
}

const entityRows = computed<EntityRow[]>(() => {
  const c = extractedClues.value
  if (!c) return []
  const rows: EntityRow[] = []

  if (c.number) {
    const res = checkNumber(c.number, c.claimed)
    const severity: EntityRow['severity'] = !res ? 'info' : res.level === '高' ? 'high' : res.level === '中' ? 'mid' : res.level === '官方' ? 'ok' : 'info'
    rows.push({
      id: 'phone-' + c.number,
      kind: 'phone',
      label: '联系号码',
      value: c.number,
      severity,
      badge: res ? (res.level === '官方' ? '官方号码' : `${res.level}风险`) : '已提取',
      detail: res ? `${res.title}：${res.detail}` : '未命中已知官方号码，建议通过官方 App 独立核实。',
    })
  }

  if (c.site) {
    const res = checkSiteOrEmail(c.site, c.claimed)
    const severity: EntityRow['severity'] = !res ? 'info' : res.level === '高' ? 'high' : res.level === '中' ? 'mid' : res.level === '官方' ? 'ok' : 'info'
    const isUrl = !c.site.includes('@') || /^https?:\/\//i.test(c.site)
    const sandboxUrl = isUrl ? (/^https?:\/\//i.test(c.site) ? c.site : `https://${c.site}`) : undefined
    rows.push({
      id: 'site-' + c.site,
      kind: 'site',
      label: c.site.includes('@') && !/^https?:\/\//i.test(c.site) ? '联系邮箱' : '文中网址',
      value: c.site.length > 44 ? c.site.slice(0, 44) + '…' : c.site,
      severity,
      badge: res ? (res.level === '官方' ? '官方域名' : `${res.level}风险`) : '待隔离预检',
      detail: res ? `${res.title}：${res.detail}` : '陌生外部地址，切勿直接在微信或浏览器中点开。',
      sandboxUrl,
    })
  }

  if (c.account) {
    const info = cardInfo(c.account)
    const payChecks = checkMaterial({
      claimed: c.claimed,
      payee: c.payee,
      account: c.account,
      bank: c.bank,
      phone: '',
    })
    const bad = payChecks.find(p => p.level === 'bad')
    const bankDesc = info?.bank ? `${info.bank}${info.type ? ' · ' + info.type : ''}` : (info?.network || '未知发卡行')
    rows.push({
      id: 'card-' + c.account,
      kind: 'card',
      label: '银行卡 BIN',
      value: maskCardDisplay(c.account),
      severity: bad ? 'high' : info?.bank ? 'mid' : 'info',
      badge: bad ? '硬性矛盾' : 'BIN 归属',
      detail: bad
        ? `${bad.title}（真实发卡行：${bankDesc}）。${bad.detail}`
        : `本机 BIN 码识别为「${bankDesc}」。正规客服/公检法不会要求向个人卡转账。`,
    })
  }

  for (const app of appsFound.value.slice(0, 2)) {
    const checked = checkApp(app.name)[0]
    const severity: EntityRow['severity'] = !checked ? 'mid' : checked.level === '高' ? 'high' : checked.level === '中' ? 'mid' : 'info'
    rows.push({
      id: 'app-' + app.name,
      kind: 'app',
      label: '提及软件',
      value: app.name,
      severity,
      badge: checked ? `${checked.level}风险` : '需警惕',
      detail: checked ? `${checked.title}：${checked.detail}` : '涉及第三方会议或远控工具，切勿开启屏幕共享。',
      appName: app.name,
    })
  }

  return rows
})

const urlsFound = computed(() => {
  if (!hasReport.value) return []
  const found = activeText.value.match(/https?:\/\/[^\s"'<>，。；！）)]+/gi) || []
  return Array.from(new Set(found.map(u => u.replace(/[.,;!?]+$/, '')))).slice(0, 3)
})

const modelSeverity = computed<'high' | 'caution' | 'none'>(() => {
  if (!modelResult.value?.risks.length) return 'none'
  if (modelResult.value.risks.some(r => r.level === '高')) return 'high'
  return 'caution'
})

const isHighRisk = computed(() =>
  (localChecked.value && level.value === 'high')
  || (Boolean(modelResult.value) && modelSeverity.value === 'high')
  || entityRows.value.some(r => r.severity === 'high')
)

const isCaution = computed(() =>
  !isHighRisk.value && (
    (localChecked.value && level.value === 'caution')
    || (Boolean(modelResult.value) && modelSeverity.value === 'caution')
    || entityRows.value.some(r => r.severity === 'mid')
  )
)

const safeReplyScript = computed(() => {
  if (!hasReport.value || (!isHighRisk.value && !isCaution.value)) return ''
  const txt = activeText.value
  if (/公安|民警|警官|检察院|法院|逮捕|通缉/.test(txt)) {
    return '好的，我已记下您的单位和警号，现在先挂断，我自己拨打 110 或前往辖区派出所当面核实。'
  }
  const org = matchedOfficial.value
  if (org && org.number) {
    return `我已记下您的工号，现在先暂停操作，我自己通过「${org.name}」官方渠道（${org.number}）或官方 App 回拨核实后再联系。`
  }
  if (/屏幕共享|共享屏幕|远程控制|腾讯会议|ToDesk|向日葵/i.test(txt)) {
    return '涉及下载第三方软件或开启屏幕共享我暂不配合，我先通过原平台官方客服入口核实清楚再处理。'
  }
  return '涉及转账、验证码或陌生链接的操作我暂不配合，我先通过官方 App 或官方客服电话独立核实清楚后再说。'
})

function resetOutput() {
  request++
  busy.value = false
  localChecked.value = false
  modelResult.value = null
  lastSanitize.value = null
  lastMaskUsed.value = false
  lastShotMask.value = null
  localOcrHintText.value = ''
  status.value = ''
  copiedReply.value = false
}

function scrollToReport() {
  void nextTick(() => {
    reportEl.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  })
}

function checkMentionedApp(name: string) {
  appHandoff.value = name
  emit('check-app')
}

function sendAllCluesToChannel() {
  const c = extractedClues.value
  if (!c) {
    emit('open-tool', 'channel')
    return
  }
  channelCluesHandoff.value = {
    claimed: c.claimed,
    number: c.number,
    app: c.app,
    site: c.site,
    payee: c.payee,
    account: c.account,
    bank: c.bank,
  }
  emit('open-tool', 'channel')
}

function openInSandbox(url: string) {
  urlPreviewHandoff.value = url
  emit('open-tool', 'url')
}

function verifyExtractedUrl(url: string) {
  siteHandoff.value = url
  emit('open-tool', 'channel')
}

async function copySafeReply() {
  if (!safeReplyScript.value) return
  try {
    await navigator.clipboard.writeText(safeReplyScript.value)
    copiedReply.value = true
    window.setTimeout(() => { copiedReply.value = false }, 2200)
  } catch {
    copiedReply.value = false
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

function loadImgElement(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片解码失败'))
    img.src = dataUrl
  })
}

async function autoRedactShotLocally(dataUrl: string): Promise<{ dataUrl: string; count: number; labels: string[] }> {
  const res = await api<{ items: { type: string; kind: string; preview: string; box: number[] }[] }>(
    '/tools/sensitive-text',
    'POST',
    { image: dataUrl },
    60000
  )
  const items = (res.items || []).filter(item => !SKIP_AUTO_MASK_TYPES.has(item.type) && item.box?.length === 4)
  if (!items.length) return { dataUrl, count: 0, labels: [] }

  const img = await loadImgElement(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) return { dataUrl, count: 0, labels: [] }

  ctx.drawImage(img, 0, 0)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  for (const item of items) {
    const [x, y, w, h] = item.box
    ctx.fillStyle = '#191e24'
    ctx.fillRect(x, y, w, h)
    const fontSize = Math.max(10, Math.min(h * 0.56, 20))
    ctx.font = `600 ${fontSize}px sans-serif`
    const tag = '[已打码]'
    if (ctx.measureText(tag).width < w - 4) {
      ctx.fillStyle = '#ffffff'
      ctx.fillText(tag, x + w / 2, y + h / 2)
    }
  }
  const labels = Array.from(new Set(items.map(i => i.kind || i.type)))
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.90),
    count: items.length,
    labels,
  }
}

async function loadShotFiles(fileList: File[] | FileList) {
  const files = Array.from(fileList)
  if (!files.length) return
  resetOutput()
  inputMode.value = 'shot'
  redactedBadge.value = ''

  const errors: string[] = []
  let added = 0
  for (const file of files) {
    if (shots.value.length >= MAX_SHOTS) {
      errors.push(`单次最多支持 ${MAX_SHOTS} 张连续截图，超出部分已略过。`)
      break
    }
    try {
      await readImage(file)
      if (file.size > 8 * 1024 * 1024) throw new Error(`${file.name || '截图'} 超过 8 MB，请裁剪后再试。`)
      const dataUrl = await readAsDataUrl(file)
      shots.value.push({
        id: `shot-${++shotSeq}`,
        name: file.name || `粘贴的截图 #${shots.value.length + 1}`,
        dataUrl,
      })
      added++
    } catch (e) {
      errors.push(e instanceof Error && e.name !== 'EncodingError' ? e.message : `${file.name || '图片'}无法读取，请换一张。`)
    }
  }
  if (shotInput.value) shotInput.value.value = ''
  if (errors.length) {
    status.value = errors[0]
  } else if (added > 1 || shots.value.length > 1) {
    status.value = `已按顺序载入 ${shots.value.length} 张连续聊天截图，点击下方按钮将合并上下文统一拆解。`
  }
}

function removeShot(id: string) {
  shots.value = shots.value.filter(s => s.id !== id)
  resetOutput()
  if (!shots.value.length) redactedBadge.value = ''
}

async function pickShot(event: Event) {
  const picker = event.target as HTMLInputElement
  if (!picker.files?.length) return
  await loadShotFiles(picker.files)
}

function onDrop(event: DragEvent) {
  dragging.value = false
  const files = event.dataTransfer?.files
  if (files?.length) void loadShotFiles(files)
}

function onPaste(event: ClipboardEvent) {
  const files = Array.from(event.clipboardData?.items || [])
    .filter(i => i.type.startsWith('image/'))
    .map(i => i.getAsFile())
    .filter((f): f is File => Boolean(f))
  if (files.length) {
    event.preventDefault()
    void loadShotFiles(files)
  }
}

function checkText() {
  if (!message.value.trim() || busy.value) return
  if (!useAi.value) {
    resetOutput()
    localChecked.value = true
    scrollToReport()
    return
  }
  void analyze('text')
}

async function analyze(kind: 'screenshot' | 'text') {
  if (busy.value) return
  resetOutput()
  const current = ++request
  busy.value = true

  let payloadText = message.value
  let san: SanitizeResult | null = null
  const maskingText = kind === 'text' && autoMask.value
  let payloadImages: string[] = []
  let shotMaskSummary: ShotMaskSummary | null = null

  try {
    if (kind === 'text') {
      if (maskingText) {
        san = sanitizeForCloud(message.value)
        payloadText = san.sanitized
        status.value = san.count > 0
          ? `已在本机自动隐藏 ${san.count} 处个人隐私（${san.labels.join('、')}），正在调用 AI 深度拆解话术…`
          : '已完成本机隐私预检，正在调用 AI 进行上下文语义拆解…'
      } else {
        status.value = '已关闭自动脱敏，正在按原文调用 AI 深度拆解话术…'
      }
    } else {
      if (shotAutoMask.value && LOCAL_OCR_AVAILABLE) {
        status.value = `正在本机离线 OCR 扫描这 ${shots.value.length} 张截图并自动打码敏感信息…`
        let totalMasked = 0
        const allLabels: string[] = []
        const maskedList: string[] = []
        for (const s of shots.value) {
          if (s.redacted) {
            maskedList.push(s.dataUrl)
            continue
          }
          try {
            const r = await autoRedactShotLocally(s.dataUrl)
            if (current !== request) return
            totalMasked += r.count
            allLabels.push(...r.labels)
            maskedList.push(r.dataUrl)
          } catch {
            maskedList.push(s.dataUrl)
          }
        }
        payloadImages = maskedList
        shotMaskSummary = {
          enabled: true,
          count: totalMasked,
          labels: Array.from(new Set(allLabels)),
          previews: maskedList,
        }
        status.value = totalMasked > 0
          ? `已在本机自动打码 ${totalMasked} 处敏感信息（${shotMaskSummary.labels.join('、')}），正在交由视觉大模型拆解话术…`
          : `本机离线扫描未发现需打码隐私字段，正在调用视觉大模型识别 ${shots.value.length} 张截图…`
      } else {
        payloadImages = shots.value.map(s => s.dataUrl)
        shotMaskSummary = {
          enabled: false,
          count: 0,
          labels: [],
          previews: [],
          note: !LOCAL_OCR_AVAILABLE
            ? '当前为离线单文件版，未启用本机 OCR 自动打码。'
            : '本次已按你的选择关闭自动打码，按原图发送至视觉大模型识别。',
        }
        status.value = shots.value.length > 1
          ? `正在拼接并识别这 ${shots.value.length} 张连续聊天截图，结合前后文拆解骗局套路（约 6～15 秒）…`
          : '正在调用视觉大模型抄录对话并拆解疑点，通常需 5～12 秒…'
      }
    }

    const analysis = kind === 'screenshot'
      ? await api<Analysis>('/tools/screenshot-check', 'POST', payloadImages.length === 1
          ? { image: payloadImages[0] }
          : { images: payloadImages }, 60000)
      : await api<Analysis>('/tools/message-check', 'POST', { text: payloadText }, 60000)
    if (current !== request) return
    if (kind === 'text') {
      lastMaskUsed.value = maskingText
      lastSanitize.value = san
      modelResult.value = { ...analysis, text: message.value }
    } else {
      lastMaskUsed.value = false
      lastSanitize.value = null
      lastShotMask.value = shotMaskSummary
      modelResult.value = analysis
      if (analysis.text) message.value = analysis.text
    }
    status.value = ''
    scrollToReport()
  } catch (e) {
    if (current === request) status.value = e instanceof Error ? e.message : '分析没有完成，请再试一次。'
  } finally {
    if (current === request) busy.value = false
  }
}

function clearAll() {
  resetOutput()
  message.value = ''
  shots.value = []
  redactedBadge.value = ''
  if (shotInput.value) shotInput.value.value = ''
}

onActivated(() => {
  if (!redactedShotHandoff.value) return
  const payload = redactedShotHandoff.value
  redactedShotHandoff.value = null
  resetOutput()
  inputMode.value = 'shot'
  shots.value = [{
    id: `shot-${++shotSeq}`,
    name: payload.name || '已脱敏截图',
    dataUrl: payload.dataUrl,
    redacted: true,
  }]
  redactedBadge.value = `已载入本机脱敏副本（已遮挡 ${payload.maskCount} 处隐私信息），可继续追加截图或直接点击「识别截图」。`
  if (shotInput.value) shotInput.value.value = ''
})
</script>

<template>
  <section
    class="tool-panel message-check"
    @dragenter.prevent="dragging = true"
    @dragover.prevent="dragging = true"
    @dragleave.self="dragging = false"
    @drop.prevent="onDrop"
    @paste="onPaste"
  >
    <header class="tool-head compact">
      <div>
        <h2>消息疑点检查</h2>
        <p class="tool-head-sub">本机脱敏/打码护隐私 + 192 家官方库/BIN 码零幻觉实体验真 + AI 语义拆解，一键联动隔离预检与应急报案。</p>
      </div>
      <span class="tool-privacy-pill" :class="{ online: useAi || inputMode === 'shot' }">
        <LockKeyhole :size="13"/>
        {{
          inputMode === 'shot'
            ? (shotAutoMask ? '截图识图 · 发送前本机自动打码' : '截图识图 · 按原图识别')
            : useAi
              ? (autoMask ? 'AI 语义深析 · 发送前本机自动脱敏' : 'AI 语义深析 · 按原文发送')
              : '本机规则引擎 · 零上传秒检'
        }}
      </span>
    </header>

    <div class="msg-flow">
      <!-- ==================== 上方全宽：输入工作台 ==================== -->
      <div class="msg-input-zone">
        <div class="msg-tabs" role="tablist" aria-label="消息输入方式">
          <button
            type="button"
            role="tab"
            :aria-selected="inputMode === 'text'"
            @click="inputMode = 'text'"
          >
            <MessageSquareText :size="16"/>
            <span>粘贴聊天 / 短信文字</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="inputMode === 'shot'"
            @click="inputMode = 'shot'"
          >
            <ScanEye :size="16"/>
            <span>上传 / 粘贴聊天截图</span>
          </button>
        </div>

        <!-- 模式 A：文字分析 -->
        <div v-show="inputMode === 'text'" class="input-card">
          <label class="msg-field">
            <span class="field-top">
              <b>消息原文</b>
              <small>{{ message.length }} / 8000 字</small>
            </span>
            <textarea
              v-model="message"
              @input="resetOutput"
              maxlength="8000"
              rows="6"
              placeholder="把可疑短信、微信/QQ 聊天记录或邮件正文粘进来。本机将自动提取其中的号码、网址、卡号和远控软件做交叉核验；启用 AI 语义深析时可自动在本机脱敏敏感信息。"
            ></textarea>
          </label>

          <div class="msg-bar">
            <div class="toggle-group">
              <label class="online-switch ai-toggle" :class="{ active: useAi }">
                <input type="checkbox" v-model="useAi" @change="resetOutput">
                <span>启用 AI 语义深析</span>
              </label>
              <label v-if="useAi" class="online-switch mask-toggle" :class="{ active: autoMask }">
                <input type="checkbox" v-model="autoMask" @change="resetOutput">
                <span>发送前自动脱敏</span>
              </label>
            </div>
            <div class="tool-actions">
              <button type="button" class="tool-primary" :disabled="!message.trim() || busy" @click="checkText">
                <Sparkles v-if="useAi" :size="15"/>
                <ShieldCheck v-else :size="15"/>
                <span>{{ busy ? '分析中…' : useAi ? (autoMask ? '脱敏并深度分析' : 'AI 深度分析') : '检查这段消息' }}</span>
              </button>
              <button v-if="message || shots.length" type="button" class="clear-btn" @click="clearAll">
                <Trash2 :size="14"/>清空
              </button>
            </div>
          </div>
        </div>

        <!-- 模式 B：单张或多张连续聊天截图识图 -->
        <div v-show="inputMode === 'shot'" class="input-card">
          <p v-if="redactedBadge" class="handoff-note">
            <ShieldCheck :size="16"/>
            <span>{{ redactedBadge }}</span>
          </p>

          <div v-else class="privacy-tip-strip">
            <span>勾选下方「发送前本机自动打码」即可自动识别并遮挡手机号/身份证/卡号；如需精细框选，也可先去手动打码。</span>
            <button type="button" class="mini-link-btn" @click="emit('open-tool', 'mask')">
              <span>去「截图隐私处理」手动微调</span>
              <ArrowRight :size="13"/>
            </button>
          </div>

          <label class="shot-drop" :class="{ dragging, compact: shots.length > 0 }">
            <span class="drop-icon"><ImageUp :size="22"/></span>
            <span class="drop-title">{{ shots.length ? `继续添加截图（已选 ${shots.length} / ${MAX_SHOTS} 张）` : '选择聊天截图（支持一次多选）' }}</span>
            <span class="drop-sub">支持同时多选、批量拖入或连续按 Ctrl+V 粘贴 1～{{ MAX_SHOTS }} 张连续聊天截图（PNG/JPG/WebP，单张 8 MB 以内）</span>
            <input ref="shotInput" type="file" multiple class="sr-file" aria-label="选择截图" accept="image/png,image/jpeg,image/webp" @change="pickShot">
          </label>

          <div v-if="shots.length" class="shot-stage">
            <div class="shot-stage-bar">
              <span>已载入 {{ shots.length }} 张截图{{ shots.length > 1 ? ' · 按先后顺序合并上下文分析' : '' }}</span>
              <button type="button" class="mini-clear" @click="clearAll">清空全部</button>
            </div>
            <div class="shot-grid" :class="{ single: shots.length === 1 }">
              <figure v-for="(s, idx) in shots" :key="s.id" class="shot-tile">
                <span class="shot-num">#{{ idx + 1 }}</span>
                <button type="button" class="shot-del" :aria-label="'移除第 ' + (idx + 1) + ' 张截图'" @click="removeShot(s.id)">×</button>
                <img :src="s.dataUrl" class="shot-preview" :alt="s.name">
                <figcaption>{{ s.name }}</figcaption>
              </figure>
            </div>
          </div>

          <div class="msg-bar">
            <div class="toggle-group">
              <label class="online-switch mask-toggle" :class="{ active: shotAutoMask }">
                <input type="checkbox" v-model="shotAutoMask" @change="resetOutput">
                <span>发送前本机自动打码</span>
              </label>
            </div>
            <div class="tool-actions">
              <button type="button" class="tool-primary" :disabled="!shots.length || busy" @click="analyze('screenshot')">
                <ScanEye :size="15"/>
                <span>{{ busy ? '正在处理并识别疑点…' : shots.length > 1 ? (shotAutoMask ? `自动打码并合并识别 ${shots.length} 张截图` : `合并识别这 ${shots.length} 张截图`) : (shotAutoMask ? '自动打码并识别截图' : '识别截图') }}</span>
              </button>
              <button v-if="shots.length" type="button" class="clear-btn" @click="clearAll">
                <Trash2 :size="14"/>清空
              </button>
            </div>
          </div>
        </div>

        <p v-if="status" role="status" aria-live="polite" class="msg-status">{{ status }}</p>
      </div>

      <!-- ==================== 下方 100% 全宽：能力概览 / 核验分析报告 ==================== -->
      <div ref="reportEl" class="msg-output-zone" aria-live="polite">
        <!-- 空态：清爽 4 列 Apple Bento 能力条 -->
        <div v-if="!hasReport" class="bento-guide">
          <div class="bg-card">
            <span class="bg-icon"><LockKeyhole :size="18"/></span>
            <strong>发送前本机自动脱敏 / 打码</strong>
            <p>文字自动隐去手机号、卡号与验证码，截图自动调用本机离线 OCR 打码，云端大模型看不到真实个人隐私。</p>
          </div>
          <div class="bg-card">
            <span class="bg-icon"><ShieldCheck :size="18"/></span>
            <strong>零幻觉实体实时交叉验真</strong>
            <p>自动抓取文中的号码、钓鱼域名、银行卡 BIN 码与远控软件，直连本机 192 家官方库当场抓出硬性矛盾。</p>
          </div>
          <div class="bg-card">
            <span class="bg-icon"><Sparkles :size="18"/></span>
            <strong>拆穿 4 类隐蔽诈骗话术</strong>
            <p>精准标出安全账户、屏幕共享接管、保密施压与双倍理赔套路，支持多张连续截图拼接分析并过滤反诈提醒防误报。</p>
          </div>
          <div class="bg-card">
            <span class="bg-icon"><Globe :size="18"/></span>
            <strong>跨工具实证联动闭环</strong>
            <p>可疑网址一键送入隔离安检舱查看网页实景，整包线索直达「官方渠道核验」或「受骗应急与材料整理」。</p>
          </div>
        </div>

        <!-- 有报告：100% 全宽舒展呈现 -->
        <div v-else class="report-panel full-report">
          <!-- 本地规则分析结果 -->
          <div v-if="localChecked" class="tool-result msg-report">
            <div v-if="level !== 'none'" class="msg-verdict" :class="level">
              <ShieldAlert v-if="level === 'high'" :size="24"/>
              <TriangleAlert v-else :size="24"/>
              <div>
                <span class="v-chip">本机反诈规则引擎 · 零上传秒检</span>
                <b>{{ level === 'high' ? '发现高风险请求' : '有值得核实的地方' }}</b>
                <span>命中 {{ matches.length }} 类常见骗局话术。{{ level === 'high' ? '先停手，不转账、不给验证码、不开屏幕共享，换独立官方渠道核实。' : '暂勿按对方指引操作，请先通过官方渠道确认真伪。' }}</span>
              </div>
            </div>
            <div v-else class="msg-verdict ok">
              <CheckCircle2 :size="24"/>
              <div>
                <span class="v-chip">本机反诈规则引擎 · 零上传秒检</span>
                <b>当前规则未发现明确的风险请求</b>
                <span>未命中已知高危骗局话术。若话术较隐蔽，可勾选上方「启用 AI 语义深析」做深度语境判断。</span>
              </div>
            </div>

            <div v-if="matches.length" class="risk-cards" :class="{ 'two-col': matches.length >= 2 }">
              <article v-for="item in matches" :key="item.title" class="risk-card" :class="{ severe: item.severe }">
                <div class="rc-head">
                  <h4>{{ item.title }}</h4>
                  <span class="rc-badge">{{ item.severe ? '高危话术' : '需核实' }}</span>
                </div>
                <blockquote v-for="line in item.evidence" :key="line.text">
                  {{ line.text.slice(0, line.start) }}<mark>{{ line.text.slice(line.start, line.end) }}</mark>{{ line.text.slice(line.end) }}
                </blockquote>
                <p class="rc-advice">{{ item.advice }}</p>
              </article>
            </div>
          </div>

          <!-- AI 语义深析 / 截图识别结果 -->
          <div v-else-if="modelResult" class="tool-result msg-report">
            <div class="msg-verdict" :class="modelSeverity === 'none' ? 'ok' : modelSeverity">
              <ShieldAlert v-if="modelSeverity === 'high'" :size="24"/>
              <TriangleAlert v-else-if="modelSeverity === 'caution'" :size="24"/>
              <CheckCircle2 v-else :size="24"/>
              <div>
                <span class="v-chip">AI 语义深析 · 混合架构研判</span>
                <b>{{ modelSeverity === 'high' ? 'AI 判定存在高风险诈骗特征' : modelSeverity === 'caution' ? 'AI 提示存在可疑疑点' : 'AI 未发现明确风险点' }}</b>
                <span>{{ modelResult.summary || '涉及转账、索要验证码或下载陌生软件时，请务必通过官方渠道独立核实。' }}</span>
              </div>
            </div>

            <!-- 文字模式：本机脱敏证明条 -->
            <div v-if="inputMode === 'text' && lastMaskUsed && lastSanitize" class="privacy-proof" :class="{ active: lastSanitize.count > 0 }">
              <div class="pp-head">
                <LockKeyhole :size="16"/>
                <span v-if="lastSanitize.count > 0">
                  <b>本机隐私护盾已生效：</b>发往 AI 前已自动隐藏 <strong>{{ lastSanitize.count }}</strong> 处敏感信息（{{ lastSanitize.labels.join('、') }}），云端不可见原文。
                </span>
                <span v-else>
                  <b>本机隐私预检已执行：</b>未检出手机号、身份证或银行卡等敏感字段。
                </span>
              </div>
              <details v-if="lastSanitize.count > 0" class="pp-fold">
                <summary>查看实际发往云端的脱敏文本</summary>
                <pre>{{ lastSanitize.sanitized }}</pre>
              </details>
            </div>
            <div v-else-if="inputMode === 'text'" class="privacy-proof">
              <div class="pp-head">
                <LockKeyhole :size="16"/>
                <span>本次已按你的选择关闭自动脱敏，按原文发送至 AI 分析。如需保护个人号码或卡号，可重新勾选「发送前自动脱敏」。</span>
              </div>
            </div>

            <!-- 截图模式：本机离线打码证明条 -->
            <div v-if="inputMode === 'shot' && lastShotMask" class="privacy-proof" :class="{ active: lastShotMask.enabled && lastShotMask.count > 0 }">
              <div class="pp-head">
                <LockKeyhole :size="16"/>
                <span v-if="lastShotMask.enabled && lastShotMask.count > 0">
                  <b>本机截图隐私护盾已生效：</b>发往视觉大模型前已通过本机离线 OCR 自动打码 <strong>{{ lastShotMask.count }}</strong> 处敏感信息（{{ lastShotMask.labels.join('、') }}），云端不可见原图。
                </span>
                <span v-else-if="lastShotMask.enabled">
                  <b>本机离线 OCR 预检已完成：</b>未检出需自动打码的手机号、身份证或卡号字段。
                </span>
                <span v-else>{{ lastShotMask.note }}</span>
              </div>
              <details v-if="lastShotMask.enabled && lastShotMask.count > 0 && lastShotMask.previews.length" class="pp-fold">
                <summary>查看实际发往云端的打码后截图（{{ lastShotMask.previews.length }} 张）</summary>
                <div class="pp-img-row">
                  <img v-for="(src, idx) in lastShotMask.previews" :key="idx" :src="src" :alt="'发往云端的打码截图 #' + (idx + 1)">
                </div>
              </details>
            </div>

            <div v-if="modelResult.risks.length" class="risk-cards" :class="{ 'two-col': modelResult.risks.length >= 2 }">
              <article
                v-for="item in modelResult.risks"
                :key="item.title + item.evidence"
                class="risk-card"
                :class="{ severe: item.level === '高' }"
              >
                <div class="rc-head">
                  <h4>{{ item.title }}</h4>
                  <span :class="['risk-level', 'level-' + item.level]">{{ item.level }}风险</span>
                </div>
                <blockquote v-if="item.evidence">{{ item.evidence }}</blockquote>
                <p class="rc-advice">{{ item.advice }}</p>
              </article>
            </div>

            <details v-if="modelResult.text && inputMode === 'shot'" class="ocr-fold">
              <summary>查看模型抄录的截图对话原文</summary>
              <pre>{{ modelResult.text }}</pre>
            </details>
            <p class="ai-note">AI 负责语义话术拆解；下方号码、网址与银行卡归属均由本机确定性知识库实时核验，不依赖模型记忆。</p>
          </div>

          <!-- ==================== 本机确定性实体实时交叉验真 ==================== -->
          <div v-if="entityRows.length" class="entity-box">
            <div class="eb-head">
              <div>
                <h4>本机确定性实体交叉核验</h4>
                <span>192 家官方库 + 银行卡 BIN 码实时比对 · 零幻觉</span>
              </div>
              <button type="button" class="eb-all-btn" @click="sendAllCluesToChannel">
                <span>带全部线索去「官方渠道核验」深查</span>
                <ArrowRight :size="14"/>
              </button>
            </div>

            <div class="entity-list" :class="{ 'two-col': entityRows.length >= 2 }">
              <div v-for="row in entityRows" :key="row.id" class="entity-row" :class="'sev-' + row.severity">
                <div class="er-top">
                  <span class="er-kind">
                    <PhoneCall v-if="row.kind === 'phone'" :size="14"/>
                    <Globe v-else-if="row.kind === 'site'" :size="14"/>
                    <CreditCard v-else-if="row.kind === 'card'" :size="14"/>
                    <Smartphone v-else :size="14"/>
                    {{ row.label }}
                  </span>
                  <code class="er-val">{{ row.value }}</code>
                  <span class="er-badge">{{ row.badge }}</span>
                </div>
                <p class="er-detail">{{ row.detail }}</p>
                <div v-if="row.sandboxUrl || row.appName" class="er-actions">
                  <button v-if="row.sandboxUrl" type="button" class="er-act-btn" @click="openInSandbox(row.sandboxUrl)">
                    <Eye :size="13"/>
                    <span>去隔离区安全看网页</span>
                  </button>
                  <button v-if="row.appName" type="button" class="er-act-btn" @click="checkMentionedApp(row.appName)">
                    <span>查一查 {{ row.appName }}</span>
                    <ArrowRight :size="13"/>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- ==================== 安全脱身 / 官方回拨核实话术 ==================== -->
          <div v-if="safeReplyScript" class="reply-card">
            <div class="rep-head">
              <span><MessageSquareQuote :size="16"/>不知道怎么回？直接复制安全核实话术</span>
              <button type="button" class="rep-copy" @click="copySafeReply">
                <Check v-if="copiedReply" :size="13"/>
                <Copy v-else :size="13"/>
                <span>{{ copiedReply ? '已复制' : '复制话术' }}</span>
              </button>
            </div>
            <p class="rep-text">“{{ safeReplyScript }}”</p>
          </div>

          <!-- 跨工具智能线索接力区 -->
          <div v-if="appsFound.length || urlsFound.length || isHighRisk || entityRows.length" class="msg-next">
            <h4>下一步跨工具核验与应急联动</h4>
            <div class="next-btns">
              <button v-if="entityRows.length" type="button" @click="sendAllCluesToChannel">
                <span>带全部线索进入「官方渠道核验」</span>
                <ArrowRight :size="14"/>
              </button>
              <button v-for="app in appsFound" :key="app.name" type="button" @click="checkMentionedApp(app.name)">
                <span>查一查 {{ app.name }}</span>
                <ArrowRight :size="14"/>
              </button>
              <button v-for="u in urlsFound" :key="u" type="button" @click="openInSandbox(u)">
                <Eye :size="14"/>
                <span>隔离预检网址：{{ u.slice(0, 32) }}{{ u.length > 32 ? '…' : '' }}</span>
                <ArrowRight :size="14"/>
              </button>
              <button v-for="u in urlsFound" :key="'ch-' + u" type="button" @click="verifyExtractedUrl(u)">
                <Globe :size="14"/>
                <span>核对域名归属</span>
                <ArrowRight :size="14"/>
              </button>
              <button v-if="isHighRisk" type="button" class="emerg-link" @click="emit('open-tool', 'help')">
                <LifeBuoy :size="14"/>
                <span>已经按对方操作了？立即进入「受骗应急与材料整理」</span>
                <ArrowRight :size="14"/>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
