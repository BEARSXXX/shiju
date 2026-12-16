<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  AlertTriangle, ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, ClipboardCopy, Copy,
  Download, Eye, FileCheck2, FileText, LifeBuoy, LockKeyhole, PhoneCall, Plus,
  Printer, RotateCcw, Search, ShieldAlert, Smartphone, Sparkles, Trash2, Upload, X
} from 'lucide-vue-next'
import { strToU8, zipSync } from 'fflate'
import { downloadBlob } from './localFiles'
import { situations, incidentTasks, incidentEvidence, amountCents, formatCents, safeAttachmentName } from './incidentRules'
import { incidentGuidance, incidentSources } from './incidentGuidance'
import { contacts, type Contact } from './channelBook'

defineEmits<{ 'open-tool': [id: string] }>()

const DRAFT_KEY = 'shiju_incident_draft_v1'

const SITUATION_META: Record<string, { tag: string; tone: 'high' | 'mid' | 'low'; brief: string }> = {
  payment: { tag: '资金受损', tone: 'high', brief: '黄金 30 分钟优先 110 报警并联系银行/平台止付' },
  unauthorized: { tag: '资金受损', tone: 'high', brief: '立即冻结卡片/账户并保留异常扣款通知' },
  share: { tag: '设备受控', tone: 'high', brief: '立刻结束共享并断网，换另一台设备改密' },
  software: { tag: '设备受控', tone: 'high', brief: '不要再点开陌生软件，先断网隔离再排查' },
  code: { tag: '凭据泄露', tone: 'mid', brief: '第一时间通过官方 App 改密码并踢掉陌生设备' },
  login: { tag: '账号异常', tone: 'mid', brief: '核查登录设备、绑定手机和近 24 小时交易' },
  identity: { tag: '信息泄露', tone: 'mid', brief: '联系涉及银行挂失或设限，防范冒名开户贷款' },
  message: { tag: '尚未损失', tone: 'low', brief: '先停手留证，通过官方渠道独立核实真假' },
}

const POPULAR_ORGS = ['中国工商银行', '中国建设银行', '中国农业银行', '中国银行', '招商银行', '支付宝 / 网商银行', '微信支付', '中国银联 / 云闪付', '抖音电商', '京东']

const EVENT_TEMPLATES = [
  {
    label: '骗子初次联系',
    what: '对方通过【电话/短信/微信】联系我，自称【某平台客服/公检法/快递理赔】，以【包裹理赔/百万保障扣费/账户异常】为由要求我配合操作。',
  },
  {
    label: '发生转账/扣款',
    what: '按对方诱导，我通过【某银行手机银行/支付宝/微信】向对方指定账户转账（或发生免密扣款），交易单号为【填写单号】，收款户名为【填写户名】。',
  },
  {
    label: '共享屏幕/装陌生软件',
    what: '对方发来链接诱导下载安装了【某会议/客服软件名称】并开启了屏幕共享，期间我曾打开手机银行/短信界面。现已断开网络并停止操作。',
  },
  {
    label: '报警与联系银行',
    what: '察觉异常后，我已拨打 110 报警并致电【某银行/支付平台官方热线】说明情况、申请紧急止付和账户保护，客服受理编号为【待补充】。',
  },
] as const

const EVIDENCE_STEP_META: Record<string, { short: string; guide: string; tip: string }> = {
  time: {
    short: '事件经过',
    guide: '按时间先后记录受骗过程（可点下方快捷句式一键套用），顺手补充发生时间、涉及金额及关联截图。',
    tip: '不用写得很复杂，讲清“何时、谁联系、做了什么、转了多少钱”即可；切勿填写本人密码或短信验证码。',
  },
  chat: {
    short: '聊天与通话',
    guide: '保留手机上的原始微信 / QQ / 短信记录与通话记录，截取能看清对方账号、手机号和关键诱导话术的页面。',
    tip: '切勿删除原始聊天记录或拉黑清空对话框；尽量截完整长图，便于民警核对时间与账号。',
  },
  payment: {
    short: '转账与收款',
    guide: '在手机银行、支付宝或微信账单里点开对应交易，填写对方收款户名与账号，并上传带交易单号的电子回单截图。',
    tip: '警方紧急止付最看重「对方收款账号 / 卡号」「收款户名」「交易流水号」三项核心线索。',
  },
  account: {
    short: '账户异常',
    guide: '记录收到的陌生登录提醒、异地登录设备信息，以及致电银行 / 支付平台客服后拿到的挂失或工单受理编号。',
    tip: '把短信提醒、登录记录截图和客服回复记录一并附上，方便后续佐证非本人操作。',
  },
  software: {
    short: '涉案软件',
    guide: '记下对方让你下载的陌生 App 名称、图标样式、下载链接或扫码来源，可上传聊天里的下载页截图。',
    tip: '切勿为了取证再次打开或重新安装涉案软件，仅保留名称、来源链接与已有截图即可。',
  },
  identity: {
    short: '信息泄露',
    guide: '勾选曾泄露的个人信息种类，简要说明泄露时间与渠道（如在哪个虚假网页填写或视频通话中出示）。',
    tip: '只需说明泄露了哪类信息，切勿在此处抄录完整身份证号、银行卡密码或短信验证码。',
  },
}

const CHAT_CHANNEL_OPTIONS = ['境外/陌生来电', '短信链接', '微信', 'QQ', '抖音/快手私信', 'FaceTime / 视频通话'] as const
const IMPERSONATE_OPTIONS = ['冒充平台客服 / 快递理赔', '冒充银行 / 百万保障', '冒充公检法', '冒充熟人 / 领导', '兼职刷单 / 投资理财'] as const
const PAY_METHOD_OPTIONS = ['手机银行转账', '支付宝转账', '微信转账 / 扫码', '云闪付 / 快捷支付', '银行卡免密扣款'] as const
const ACCOUNT_EVENT_OPTIONS = ['收到异地/陌生设备登录提醒', '收到免密/快捷异常扣款通知', '发现被开通网贷/透支', '已致电银行申请挂失冻结', '已拨打 110 报警并留存回执'] as const
const SOFTWARE_PRESETS = ['银联会议 / 假官方会议 App', '向日葵远程控制', 'ToDesk', 'TeamViewer', 'Zoom / 腾讯会议', '陌生网页安装包 (.apk/.exe)'] as const
const SOFTWARE_PERM_OPTIONS = ['屏幕共享', '远程控制 / 无障碍权限', '读取短信 / 通知权限', '悬浮窗权限', '安装未知应用'] as const
const LEAKED_TYPE_OPTIONS = [
  '身份证正反面照片',
  '银行卡号 / 有效期',
  '人脸识别 / 活体视频',
  '登录或支付密码',
  '短信验证码',
  '手机号与家庭住址',
] as const
const LEAK_CHANNEL_OPTIONS = ['在陌生网页表单中填写', '聊天窗口直接发送', '屏幕共享时被对方看到', '电话/视频通话中口述或刷脸'] as const

const stage = ref(1)
const selected = ref<string[]>([])
const involvedNames = ref<string[]>([])
const orgSearch = ref('')
const copiedKey = ref('')
const draftRestored = ref(false)

// 口述对象切换 + 阶段 3 分步取证状态与涉案对方关键线索
const scriptMode = ref<'police' | 'bank'>('police')
const evStepIdx = ref(0)
const suspect = reactive({
  payeeName: '',
  payeeAccount: '',
  contact: '',
  channelOrUrl: '',
})
const evidenceNotes = reactive<Record<string, string>>({
  chat: '',
  payment: '',
  account: '',
  software: '',
  identity: '',
})
const evidenceFiles = reactive<Record<string, File[]>>({
  chat: [],
  payment: [],
  account: [],
  software: [],
  identity: [],
})
const quickTags = reactive<Record<string, string[]>>({
  chatChannels: [],
  impersonate: [],
  payMethods: [],
  accountEvents: [],
  softwarePerms: [],
  leakedTypes: [],
  leakChannels: [],
})
const accountTicket = ref('')
const receiptPasteText = ref('')
const receiptParseTip = ref('')
const pasteToast = ref('')

const steps = computed(() => incidentTasks(selected.value))
const materials = computed(() => incidentEvidence(selected.value))
const evidenceSteps = computed(() =>
  materials.value.length
    ? materials.value
    : [{ id: 'time', text: '事件日期、时刻及经过', when: [] as string[] }]
)
const currentEvStep = computed(() => evidenceSteps.value[evStepIdx.value] ?? evidenceSteps.value[0])
const currentEvMeta = computed(() => EVIDENCE_STEP_META[currentEvStep.value.id] ?? EVIDENCE_STEP_META.time)
const done = ref<Record<string, boolean>>({})
const collected = ref<Record<string, boolean>>({})

watch([steps, materials], () => {
  for (const id of Object.keys(done.value)) if (!steps.value.some(t => t.id === id)) delete done.value[id]
  for (const id of Object.keys(collected.value)) if (!materials.value.some(t => t.id === id)) delete collected.value[id]
  if (evStepIdx.value >= evidenceSteps.value.length) evStepIdx.value = Math.max(0, evidenceSteps.value.length - 1)
}, { flush: 'sync' })

const completed = computed(() => steps.value.filter(t => done.value[t.id]).length)
const urgentCount = computed(() => steps.value.filter(t => t.phase === '紧急处置').length)
const collectedCount = computed(() => evidenceSteps.value.filter(m => collected.value[m.id]).length)

function toggleTag(group: keyof typeof quickTags, label: string) {
  const arr = quickTags[group]
  if (arr.includes(label)) {
    quickTags[group] = arr.filter(item => item !== label)
  } else {
    quickTags[group] = [...arr, label]
  }
}

function stepFileCount(stepId: string): number {
  if (stepId === 'time') return entries.value.reduce((s, e) => s + e.files.length, 0)
  return (evidenceFiles[stepId] || []).length
}

function goNextEvidenceStep() {
  collected.value[currentEvStep.value.id] = true
  if (evStepIdx.value < evidenceSteps.value.length - 1) {
    evStepIdx.value += 1
  }
}

function parseReceiptText() {
  const raw = receiptPasteText.value.normalize('NFKC').trim()
  if (!raw) return
  const hits: string[] = []
  const cardMatch = raw.match(/(?<!\d)(62\d{14,17}|\d{16,19})(?!\d)/)
  if (cardMatch && !suspect.payeeAccount.trim()) {
    suspect.payeeAccount = cardMatch[1]
    hits.push(`收款账号 ${cardMatch[1]}`)
  }
  const orderMatch = raw.match(/(?:订单号|流水号|交易单号|商户单号|回单编号)[\s：:]*([A-Za-z0-9_-]{10,40})/)
  if (orderMatch) {
    const val = orderMatch[1]
    if (!evidenceNotes.payment.includes(val)) {
      evidenceNotes.payment = evidenceNotes.payment.trim() ? `${evidenceNotes.payment.trim()}\n${val}` : val
    }
    hits.push(`单号 ${val}`)
  }
  const nameMatch = raw.match(/(?:收款人|收款户名|对方户名|户名)[\s：:]*([\u4e00-\u9fa5·]{2,16})/)
  if (nameMatch && !suspect.payeeName.trim()) {
    suspect.payeeName = nameMatch[1]
    hits.push(`户名 ${nameMatch[1]}`)
  }
  const amtMatch = raw.match(/(?:金额|转出|付款|人民币|¥|￥)\s*([0-9]+(?:\.[0-9]{1,2})?)/)
  if (amtMatch) {
    const first = entries.value[0]
    if (first && !first.amount.trim()) {
      first.amount = amtMatch[1]
      hits.push(`金额 ${amtMatch[1]} 元`)
    }
  }
  receiptParseTip.value = hits.length
    ? `已自动填入：${hits.join('、')}`
    : '未识别到明显卡号或流水号，你也可以直接把回单截图拖入下方上传区。'
}

const thumbCache = new WeakMap<File, string>()
const createdThumbUrls: string[] = []
function fileThumbUrl(file: File): string {
  if (!file.type.startsWith('image/')) return ''
  let url = thumbCache.get(file)
  if (!url) {
    url = URL.createObjectURL(file)
    thumbCache.set(file, url)
    createdThumbUrls.push(url)
  }
  return url
}

function relativeLocalInput(minutesAgo: number): string {
  const d = new Date(Date.now() - minutesAgo * 60 * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function applyAutoScenarioNarrative() {
  const sitNames = situations.filter(s => selected.value.includes(s.id)).map(s => s.name)
  const orgNames = involvedContacts.value.map(c => c.name)
  const emptyEntry = entries.value.find(e => !e.what.trim() && !e.time && !e.amount.trim() && !e.files.length)
  const target = emptyEntry || entries.value[0]
  if (!target.time) target.time = nowLocalInput()
  const orgPart = orgNames.length ? `，涉及 ${orgNames.join('、')}` : ''
  const sitPart = sitNames.length ? sitNames.join('、') : '疑似遭遇电信网络诈骗'
  target.what = `我遭遇疑似电信网络诈骗，具体发生了：${sitPart}${orgPart}。对方通过【填写来电/微信/短信】诱导我操作，现已停止配合并留存相关聊天与交易凭证，申请警方与银行核查止付。`
}

function handleStage3Paste(event: ClipboardEvent) {
  if (stage.value !== 3 || exporting.value) return
  const items = Array.from(event.clipboardData?.items || [])
  const imgs: File[] = []
  const now = new Date()
  const stamp = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`
  for (const item of items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const f = item.getAsFile()
      if (f) {
        const ext = item.type.includes('jpeg') ? 'jpg' : item.type.includes('webp') ? 'webp' : 'png'
        imgs.push(new File([f], `粘贴截图_${stamp}_${imgs.length + 1}.${ext}`, { type: f.type }))
      }
    }
  }
  if (!imgs.length) return
  event.preventDefault()
  const stepId = currentEvStep.value.id
  if (stepId === 'time') {
    const target = entries.value[entries.value.length - 1] || entries.value[0]
    appendEntryFiles(target, imgs)
  } else {
    appendEvidenceFiles(stepId, imgs)
  }
  pasteToast.value = `已从剪贴板粘贴 ${imgs.length} 张截图到「${EVIDENCE_STEP_META[stepId]?.short || '当前步骤'}」`
  window.setTimeout(() => { pasteToast.value = '' }, 2600)
}

onMounted(() => { window.addEventListener('paste', handleStage3Paste) })

const involvedContacts = computed<Contact[]>(() =>
  involvedNames.value
    .map(name => contacts.find(c => c.name === name))
    .filter((c): c is Contact => Boolean(c))
)
const orgSuggestions = computed(() => {
  const q = orgSearch.value.normalize('NFKC').trim().toLowerCase()
  if (!q) return []
  return contacts
    .filter(c => !involvedNames.value.includes(c.name) && (
      c.name.toLowerCase().includes(q)
      || c.number.includes(q)
      || c.aliases.some(a => a.toLowerCase().includes(q))
    ))
    .slice(0, 6)
})

function toggleOrg(name: string) {
  if (involvedNames.value.includes(name)) {
    involvedNames.value = involvedNames.value.filter(n => n !== name)
  } else {
    involvedNames.value = [...involvedNames.value, name]
  }
  orgSearch.value = ''
}

interface Entry { id: number; time: string; what: string; amount: string; files: File[] }
let nextId = 0
function blank(): Entry { return { id: ++nextId, time: '', what: '', amount: '', files: [] } }
const entries = ref<Entry[]>([blank()])
const status = ref('')
const exporting = ref(false)
const previewOpen = ref(false)
const previewBusy = ref(false)
const previewHtml = ref('')
const previewFrame = ref<HTMLIFrameElement | null>(null)
let alive = true

function nowLocalInput() {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 启动时尝试从本机 sessionStorage 恢复意外刷新前的草稿（仅含文字与勾选，不含文件）
function loadDraft() {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    if (!raw) return
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object') return
    if (Array.isArray(data.selected)) selected.value = data.selected.filter((x: unknown): x is string => typeof x === 'string')
    if (Array.isArray(data.involvedNames)) involvedNames.value = data.involvedNames.filter((x: unknown): x is string => typeof x === 'string')
    if (data.done && typeof data.done === 'object') done.value = { ...data.done }
    if (data.collected && typeof data.collected === 'object') collected.value = { ...data.collected }
    if (data.suspect && typeof data.suspect === 'object') {
      suspect.payeeName = String(data.suspect.payeeName || '')
      suspect.payeeAccount = String(data.suspect.payeeAccount || '')
      suspect.contact = String(data.suspect.contact || '')
      suspect.channelOrUrl = String(data.suspect.channelOrUrl || '')
    }
    if (data.evidenceNotes && typeof data.evidenceNotes === 'object') {
      for (const k of Object.keys(evidenceNotes)) evidenceNotes[k] = String(data.evidenceNotes[k] || '')
    }
    if (data.quickTags && typeof data.quickTags === 'object') {
      for (const k of Object.keys(quickTags)) {
        if (Array.isArray(data.quickTags[k])) {
          quickTags[k] = data.quickTags[k].filter((x: unknown): x is string => typeof x === 'string')
        }
      }
    }
    if (typeof data.accountTicket === 'string') accountTicket.value = data.accountTicket
    if (Array.isArray(data.entries) && data.entries.length) {
      entries.value = data.entries.map((e: Record<string, unknown>) => ({
        id: ++nextId,
        time: String(e.time || ''),
        what: String(e.what || ''),
        amount: String(e.amount || ''),
        files: [],
      }))
    }
    const hasContent = selected.value.length > 0
      || involvedNames.value.length > 0
      || Boolean(suspect.payeeName || suspect.payeeAccount || suspect.contact || suspect.channelOrUrl || accountTicket.value)
      || Object.values(evidenceNotes).some(v => v.trim())
      || Object.values(quickTags).some(arr => arr.length > 0)
      || entries.value.some(e => e.what.trim() || e.time || e.amount.trim())
    draftRestored.value = hasContent
  } catch { /* ignore broken storage */ }
}
loadDraft()

function saveDraft() {
  try {
    const payload = {
      selected: selected.value,
      involvedNames: involvedNames.value,
      done: done.value,
      collected: collected.value,
      suspect: { ...suspect },
      evidenceNotes: { ...evidenceNotes },
      quickTags: { ...quickTags },
      accountTicket: accountTicket.value,
      entries: entries.value.map(e => ({ time: e.time, what: e.what, amount: e.amount })),
    }
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(payload))
  } catch { /* ignore quota errors */ }
}

watch([selected, involvedNames, done, collected, suspect, evidenceNotes, quickTags, accountTicket, entries], saveDraft, { deep: true })

function clearAllDraft() {
  selected.value = []
  involvedNames.value = []
  orgSearch.value = ''
  done.value = {}
  collected.value = {}
  evStepIdx.value = 0
  suspect.payeeName = ''
  suspect.payeeAccount = ''
  suspect.contact = ''
  suspect.channelOrUrl = ''
  for (const k of Object.keys(evidenceNotes)) evidenceNotes[k] = ''
  for (const k of Object.keys(evidenceFiles)) evidenceFiles[k] = []
  for (const k of Object.keys(quickTags)) quickTags[k] = []
  accountTicket.value = ''
  receiptPasteText.value = ''
  receiptParseTip.value = ''
  entries.value = [blank()]
  stage.value = 1
  status.value = '已清空全部应急记录与草稿。'
  draftRestored.value = false
  previewOpen.value = false
  previewHtml.value = ''
  try { sessionStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }
}

// 离开工具箱返回首页卸载组件时，清除本机暂存敏感草稿（兼容公共电脑隐私安全；页面 F5 刷新不触发此钩子，可正常恢复）
onBeforeUnmount(() => {
  alive = false
  window.removeEventListener('paste', handleStage3Paste)
  for (const u of createdThumbUrls) URL.revokeObjectURL(u)
  try { sessionStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }
})

const draggingZone = ref('')

function appendEntryFiles(entry: Entry, incoming: File[]) {
  if (!incoming.length) return
  const totalBytes = entries.value.flatMap(e => e.files).concat(Object.values(evidenceFiles).flat(), incoming).reduce((sum, f) => sum + f.size, 0)
  if (totalBytes > 32 * 1024 * 1024) {
    status.value = '附件合计上限为 32 MB，本次所选文件没有加入。'
    return
  }
  entry.files.push(...incoming)
  status.value = ''
}

function addFiles(entry: Entry, event: Event) {
  const picker = event.target as HTMLInputElement
  const incoming = Array.from(picker.files || [])
  picker.value = ''
  appendEntryFiles(entry, incoming)
}

function dropEntryFiles(entry: Entry, event: DragEvent) {
  draggingZone.value = ''
  const incoming = Array.from(event.dataTransfer?.files || [])
  appendEntryFiles(entry, incoming)
}

function appendEvidenceFiles(stepId: string, incoming: File[]) {
  if (!incoming.length) return
  const totalBytes = entries.value.flatMap(e => e.files).concat(Object.values(evidenceFiles).flat(), incoming).reduce((sum, f) => sum + f.size, 0)
  if (totalBytes > 32 * 1024 * 1024) {
    status.value = '附件合计上限为 32 MB，本次所选文件没有加入。'
    return
  }
  if (!evidenceFiles[stepId]) evidenceFiles[stepId] = []
  evidenceFiles[stepId].push(...incoming)
  collected.value[stepId] = true
  status.value = ''
}

function addEvidenceFiles(stepId: string, event: Event) {
  const picker = event.target as HTMLInputElement
  const incoming = Array.from(picker.files || [])
  picker.value = ''
  appendEvidenceFiles(stepId, incoming)
}

function dropEvidenceFiles(stepId: string, event: DragEvent) {
  draggingZone.value = ''
  const incoming = Array.from(event.dataTransfer?.files || [])
  appendEvidenceFiles(stepId, incoming)
}

function applyTemplate(tpl: { label: string; what: string }) {
  const emptyEntry = entries.value.find(e => !e.what.trim() && !e.time && !e.amount.trim() && !e.files.length)
  const target = emptyEntry || (() => { const n = blank(); entries.value.push(n); return n })()
  target.time = nowLocalInput()
  target.what = tpl.what
}

const hasSuspectInfo = computed(() => Boolean(
  suspect.payeeName.trim() || suspect.payeeAccount.trim() || suspect.contact.trim() || suspect.channelOrUrl.trim()
))
const hasExtraEvidence = computed(() => Boolean(
  Object.values(evidenceNotes).some(v => v.trim())
  || Boolean(accountTicket.value.trim())
  || Object.values(quickTags).some(arr => arr.length > 0)
  || Object.values(evidenceFiles).some(list => list.length > 0)
))

const used = computed(() => entries.value.filter(e => e.what.trim() || e.time || e.amount.trim() !== '' || e.files.length))
const ordered = computed(() => [...used.value].sort((a, b) => a.time === b.time ? a.id - b.id : !a.time ? 1 : !b.time ? -1 : a.time.localeCompare(b.time)))
const invalidAmounts = computed(() => used.value.some(e => Number.isNaN(amountCents(e.amount))))
const total = computed(() => used.value.reduce((sum, e) => { const n = amountCents(e.amount); return sum + (n !== null && Number.isFinite(n) ? n : 0) }, 0))
const invalidTotal = computed(() => !Number.isSafeInteger(total.value))
const extraAttachments = computed(() => Object.values(evidenceFiles).flat())
const attachments = computed(() => [...used.value.flatMap(e => e.files), ...extraAttachments.value])
const bytes = computed(() => attachments.value.reduce((sum, f) => sum + f.size, 0))
const capacityPct = computed(() => Math.min(100, Math.round((bytes.value / (32 * 1024 * 1024)) * 100)))

const duplicates = computed(() => {
  const seen = new Set<string>()
  const ids = new Set<number>()
  for (const e of used.value) {
    const key = JSON.stringify([e.time, e.what.trim(), amountCents(e.amount), e.files.map(f => [f.name, f.size, f.lastModified])])
    if (seen.has(key)) ids.add(e.id)
    seen.add(key)
  }
  return ids
})
const canExport = computed(() => !!(used.value.length || selected.value.length || hasSuspectInfo.value || hasExtraEvidence.value) && !invalidAmounts.value && !invalidTotal.value && !exporting.value)

// 30 秒报警 / 银行止付口述速报稿（完全随第 1 步勾选情况与银行自动切换，无需手动填写）
const callScript = computed(() => {
  if (!selected.value.length) {
    return '请先在第 1 步勾选「已经发生的情况」，这里会立刻生成对应场景的 30 秒电话口述速报稿。'
  }

  const sitNames = situations.filter(s => selected.value.includes(s.id)).map(s => s.name)
  const orgNames = involvedContacts.value.map(c => c.name)
  const orgStr = orgNames.length ? orgNames.join('、') : '【请口述银行或支付平台名称】'

  const firstEventTime = ordered.value.find(e => e.time)?.time.replace('T', ' ')
  const timeCue = firstEventTime || '【请口述大致时间】'
  const hasRecordedMoney = !invalidTotal.value && total.value > 0
  const amountCue = hasRecordedMoney ? `${formatCents(total.value)} 元` : '【请口述转账/扣款金额】'

  const acct = suspect.payeeAccount.trim()
  const payee = suspect.payeeName.trim()
  const accountCue = acct
    ? `对方收款账号 ${acct}${payee ? `（户名：${payee}）` : ''}`
    : payee
      ? `对方收款户名 ${payee}（账号待照回单念）`
      : '【请照转账回单念对方收款账号和户名】'

  const hasPayment = selected.value.includes('payment')
  const hasUnauth = selected.value.includes('unauthorized')
  const hasMoneyLoss = hasPayment || hasUnauth || hasRecordedMoney
  const hasShare = selected.value.includes('share')
  const hasSoftware = selected.value.includes('software')
  const hasDeviceRisk = hasShare || hasSoftware
  const hasCode = selected.value.includes('code')
  const hasLogin = selected.value.includes('login')
  const hasIdentity = selected.value.includes('identity')
  const onlyMessage = selected.value.length === 1 && selected.value[0] === 'message'

  if (scriptMode.value === 'bank') {
    if (onlyMessage) {
      return [
        `客服您好，有人自称是 ${orgStr} 工作人员联系我，我怀疑是冒充诈骗，请帮我核实：`,
        `1. 涉事情况：仅收到可疑电话/短信，尚未转账也未透露密码。`,
        `2. 核实事项：请帮我查询名下账户近期是否有真实业务通知、扣费提醒或风控工单。`,
        `3. 安全建议：如确认非官方联系，请帮我登记对方假冒号码并提示是否需要开启额外安全锁。`,
      ].join('\n')
    }
    if (hasMoneyLoss) {
      return [
        `客服您好，我刚刚遭遇电信网络诈骗并已发生资金转出，请立刻帮我紧急挂失、冻结账户并协助止付！`,
        `1. 已发生情况：${sitNames.join('、')}。`,
        `2. 涉及银行/平台：${orgStr}。`,
        `3. 异常交易线索：大约在 ${timeCue} 发生 ${amountCue} 的${hasUnauth && !hasPayment ? '未经本人授权盗刷/扣款' : '疑似诈骗转账/扣款'}，${accountCue}。`,
        `4. 紧急诉求：请马上冻结卡片/账户、关闭免密支付与非柜面转账，拦截未入账交易，我已同步拨打 110 报警！`,
      ].join('\n')
    }
    if (hasDeviceRisk) {
      return [
        `客服您好，我刚刚遭遇诈骗，手机曾开启屏幕共享或安装陌生软件，请立刻帮我紧急保护名下 ${orgStr} 账户！`,
        `1. 已发生情况：${sitNames.join('、')}。`,
        `2. 当前隔离状态：我已立刻给涉事手机断网/拔卡，目前使用另一台安全手机致电。`,
        `3. 紧急诉求：请立刻暂停非柜面转账、免密支付与快捷绑卡，帮我核查近 24 小时是否有异常登录、新增收款人或待划扣交易！`,
      ].join('\n')
    }
    const leakItems = [
      hasCode ? '密码或短信验证码' : '',
      hasLogin ? '账户登录权限' : '',
      hasIdentity ? '身份证或银行卡信息' : '',
    ].filter(Boolean).join('、') || '关键账户信息'
    return [
      `客服您好，我刚刚疑似遭遇诈骗，名下账户的${leakItems}已经泄露，请立刻帮我办理紧急挂失与安全保护！`,
      `1. 已发生情况：${sitNames.join('、')}。`,
      `2. 涉及银行/平台：${orgStr}（发生时间大约在 ${timeCue}）。`,
      `3. 紧急诉求：请马上挂失相关卡片、强制踢出所有陌生登录设备、关闭免密与小额快捷支付，并帮我核查近 24 小时是否存在陌生交易或贷款申请！`,
    ].join('\n')
  }

  // 打给 110 报警止付口述速报稿
  if (onlyMessage) {
    return [
      '警察同志您好，我刚刚收到疑似诈骗电话/短信，目前还没有转账，想向您报备并举报涉诈线索：',
      '1. 已发生情况：只收到可疑消息或来电，未转账、未泄露密码验证码。',
      `2. 涉及冒充机构：${orgStr}（如对方冒充其他单位请直接说出名称）。`,
      '3. 可提供线索：对方来电号码/社交账号、原始短信与聊天记录（均已完整保留）。',
      '4. 诉求：请帮我登记核查涉诈号码/账号，避免其他人受骗。',
    ].join('\n')
  }
  if (hasMoneyLoss) {
    return [
      '警察同志您好，我刚刚遭遇电信网络诈骗并已发生资金转出，请求立刻启动紧急止付！',
      `1. 已发生情况：${sitNames.join('、')}。`,
      `2. 发生时间与金额：大约在 ${timeCue}，通过 ${orgStr} ${hasUnauth && !hasPayment ? '被未经授权扣款' : '被骗转出'} ${amountCue}。`,
      `3. 对方收款线索：${accountCue}。`,
      `4. 当前状态与诉求：${hasDeviceRisk ? '我已断开涉事手机网络，正用另一台安全设备报警，' : '我已停止操作并保留全部转账凭证与聊天记录，'}请问我现在先报哪些信息来启动紧急止付？`,
    ].join('\n')
  }
  if (hasDeviceRisk) {
    return [
      '警察同志您好，我刚刚疑似遭遇电信网络诈骗，手机被对方远程控制或安装了陌生软件，请求报备并指导处置！',
      `1. 已发生情况：${sitNames.join('、')}。`,
      `2. 涉及银行/平台：${orgStr}（暂未确认是否发生扣款，正在同步联系银行冻结）。`,
      `3. 风险详情：${hasShare ? '曾按对方要求开启屏幕共享；' : ''}${hasSoftware ? '曾下载安装对方发来的陌生软件；' : ''}${hasCode ? '且透露过密码或验证码。' : '担心后台被静默转账或窃取短信。'}`,
      '4. 当前状态与诉求：我已给涉事手机断网/拔卡，请问现在需要提供哪些软件和对方联系方式来报备？',
    ].join('\n')
  }
  const policeLeak = [
    hasCode ? '密码或短信验证码' : '',
    hasLogin ? '账户出现陌生设备异常登录' : '',
    hasIdentity ? '身份证号或银行卡信息' : '',
  ].filter(Boolean).join('、') || '个人关键账户信息'
  return [
    '警察同志您好，我刚刚疑似遭遇电信网络诈骗，个人关键信息或账户权限已泄露，需要立即报备与保护：',
    `1. 已发生情况：${sitNames.join('、')}。`,
    `2. 涉及银行/平台：${orgStr}（发生时间大约在 ${timeCue}）。`,
    `3. 核心风险点：${policeLeak}，目前尚未确认资金被盗刷。`,
    '4. 当前状态与诉求：我已停止和对方联系、保留全部原始记录并正在联系银行冻结账户，请问还需要立即配合做哪些防盗与取证准备？',
  ].join('\n')
})

async function copyQuick(text: string, key: string) {
  try {
    await navigator.clipboard.writeText(text)
    copiedKey.value = key
    window.setTimeout(() => { if (copiedKey.value === key) copiedKey.value = '' }, 1800)
  } catch { /* ignore */ }
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) return '当前浏览器环境不支持 Web Crypto，未计算'
  try {
    const hash = await globalThis.crypto.subtle.digest('SHA-256', buffer)
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return '计算失败'
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function fileToImageDataUrl(file: File, raw: Uint8Array): string {
  if (raw.byteLength === 0 || raw.byteLength > 8 * 1024 * 1024) return ''
  let mime = file.type
  if (!mime || !mime.startsWith('image/')) {
    const ext = file.name.toLowerCase().split('.').pop() || ''
    const extMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      bmp: 'image/bmp',
    }
    mime = extMap[ext] || ''
  }
  if (!mime) return ''
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < raw.length; i += chunk) {
    binary += String.fromCharCode(...raw.subarray(i, i + chunk))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

interface ReportFileMeta { zipName: string; size: number; sha256: string; dataUrl: string }

function renderFileCard(f: ReportFileMeta): string {
  const imgTag = f.dataUrl
    ? `<img class="ev-thumb" src="${f.dataUrl}" alt="${escapeHtml(f.zipName)}">`
    : ''
  return `<div class="file-item">${imgTag}<div><strong>${escapeHtml(f.zipName)}</strong> (${f.size} B)<br><code>${escapeHtml(f.sha256)}</code></div></div>`
}

function buildPrintableHtml(
  selectedNames: string,
  taskItems: { done: boolean; phase: string; text: string }[],
  evidenceItems: { collected: boolean; text: string; note: string; files: ReportFileMeta[] }[],
  eventRows: { index: number; time: string; what: string; amount: string; files: ReportFileMeta[] }[],
  totalAmount: string,
  orgList: Contact[],
): string {
  const now = new Date().toLocaleString('zh-CN', { hour12: false })
  const allImages: { section: string; file: ReportFileMeta }[] = []
  for (const r of eventRows) {
    for (const f of r.files) if (f.dataUrl) allImages.push({ section: `事件 ${r.index}（${r.time}）`, file: f })
  }
  for (const e of evidenceItems) {
    for (const f of e.files) if (f.dataUrl) allImages.push({ section: e.text, file: f })
  }
  const totalFilesCount = eventRows.reduce((s, r) => s + r.files.length, 0) + evidenceItems.reduce((s, e) => s + e.files.length, 0)
  const suspectRows: [string, string][] = [
    ['对方收款户名', suspect.payeeName.trim() || '未填写'],
    ['对方收款账号 / 卡号 / 支付 ID', suspect.payeeAccount.trim() || '未填写'],
    ['对方联系电话 / 社交账号', suspect.contact.trim() || '未填写'],
    ['涉案 App / 网址 / 交易单号', [suspect.channelOrUrl.trim(), evidenceNotes.payment.trim()].filter(Boolean).join(' ｜ ') || '未填写'],
  ]
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>识局 · 受骗应急与报案材料总览</title>
<style>
body{font-family:"Microsoft YaHei",system-ui,sans-serif;max-width:860px;margin:20px auto;padding:0 18px;color:#1d2f38;line-height:1.65;}
h1{font-size:21px;margin:0 0 6px;border-bottom:2px solid #234a5a;padding-bottom:8px;}
h2{font-size:15.5px;margin:20px 0 8px;color:#1e4554;border-left:4px solid #234a5a;padding-left:8px;}
.meta{font-size:12.5px;color:#556b77;margin:0 0 14px;}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:12px 0;}
.box{border:1px solid #d0dde1;border-radius:8px;padding:10px 12px;background:#f7fafa;}
.box small{display:block;color:#5a707c;font-size:12px;}
.box strong{font-size:16.5px;color:#193947;}
table{width:100%;border-collapse:collapse;font-size:13px;margin:8px 0;}
th,td{border:1px solid #d4dfe3;padding:7px 9px;text-align:left;vertical-align:top;word-break:break-word;}
th{background:#eef4f6;color:#204250;}
code{font-family:Consolas,monospace;font-size:11.5px;word-break:break-all;}
.warn{padding:10px 12px;background:#fdf3ed;border:1px solid #e2b8a3;border-radius:8px;font-size:12.5px;color:#7a2f16;margin:12px 0;}
.file-item{margin-top:8px;padding:8px;border:1px solid #dce6ea;border-radius:8px;background:#fbfdfe;page-break-inside:avoid;}
.ev-thumb{display:block;max-width:280px;max-height:220px;width:auto;height:auto;margin:0 0 6px;border-radius:6px;border:1px solid #cfdbe0;background:#fff;}
.gallery{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:10px;}
.g-card{border:1px solid #d4dfe3;border-radius:10px;padding:10px;background:#fff;page-break-inside:avoid;}
.g-card img{display:block;width:100%;max-height:360px;object-fit:contain;border-radius:6px;background:#f7fafa;border:1px solid #e4ecef;}
.g-cap{margin-top:7px;font-size:12px;color:#2c4855;line-height:1.5;}
.g-cap strong{display:block;color:#173542;}
@media print{body{margin:0;padding:0;}.no-print{display:none;}.gallery{grid-template-columns:1fr;}}
</style></head><body>
<h1>受骗应急与报案材料总览（本人整理）</h1>
<p class="meta">生成时间：${escapeHtml(now)} ｜ 工具：识局反诈工具箱（全程本机离线生成，附件保持原始字节）</p>
<div class="warn"><strong>提示：</strong>本材料包内含原始凭证，仅供本人留存或提交公安机关 / 银行 / 支付平台核查；公开发布求助请另用「截图隐私处理」生成的脱敏副本。</div>
<div class="grid">
  <div class="box"><small>事件记录数</small><strong>${eventRows.length} 条</strong></div>
  <div class="box"><small>涉及金额合计</small><strong>${escapeHtml(totalAmount)} 元</strong></div>
  <div class="box"><small>原始附件数</small><strong>${totalFilesCount} 个</strong></div>
</div>
<p><strong>已选受骗情况：</strong>${escapeHtml(selectedNames || '未选择')}</p>
${orgList.length ? `<p><strong>涉及机构及官方热线：</strong>${orgList.map(c => `${escapeHtml(c.name)}（${escapeHtml(c.number)}）`).join('、')}</p>` : ''}
<h2>一、涉案对方关键止付线索</h2>
<table><tbody>
${suspectRows.map(([k, v]) => `<tr><th style="width:220px">${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join('')}
</tbody></table>
<h2>二、事件时间线与原始凭证</h2>
${eventRows.length ? `<table><thead><tr><th style="width:140px">发生时间</th><th>事情经过</th><th style="width:105px">涉及金额</th><th style="width:300px">原始附件与 SHA-256 指纹</th></tr></thead><tbody>
${eventRows.map(r => `<tr><td>${escapeHtml(r.time)}</td><td>${escapeHtml(r.what).replace(/\n/g, '<br>')}</td><td>${escapeHtml(r.amount)}</td><td>${r.files.length ? r.files.map(renderFileCard).join('') : '无'}</td></tr>`).join('')}
</tbody></table>` : '<p>暂未填写事件经过。</p>'}
<h2>三、应急止损处置记录</h2>
<table><thead><tr><th style="width:85px">状态</th><th style="width:85px">阶段</th><th>处置事项</th></tr></thead><tbody>
${taskItems.map(t => `<tr><td>${t.done ? '已完成' : '待处理'}</td><td>${escapeHtml(t.phase)}</td><td>${escapeHtml(t.text)}</td></tr>`).join('') || '<tr><td colspan="3">未勾选情景</td></tr>'}
</tbody></table>
<h2>四、证据材料分步收集清单</h2>
<table><thead><tr><th style="width:80px">状态</th><th style="width:200px">证据项</th><th>补充记录与对应附件</th></tr></thead><tbody>
${evidenceItems.map(e => `<tr><td>${e.collected ? '已收集' : '待补充'}</td><td>${escapeHtml(e.text)}</td><td>${e.note ? `<div>${escapeHtml(e.note).replace(/\n/g, '<br>')}</div>` : ''}${e.files.length ? e.files.map(renderFileCard).join('') : (!e.note ? '无额外补充' : '')}</td></tr>`).join('') || '<tr><td colspan="3">未勾选情景</td></tr>'}
</tbody></table>
${allImages.length ? `<h2>五、原始凭证大图附录（共 ${allImages.length} 张，便于打印核验）</h2>
<div class="gallery">
${allImages.map((item, idx) => `<div class="g-card"><img src="${item.file.dataUrl}" alt="${escapeHtml(item.file.zipName)}"><div class="g-cap"><strong>图 ${idx + 1} · ${escapeHtml(item.section)}</strong><div>${escapeHtml(item.file.zipName)} (${item.file.size} B)</div><code>SHA-256: ${escapeHtml(item.file.sha256)}</code></div></div>`).join('')}
</div>` : ''}
</body></html>`
}

async function collectBundleData() {
  const selectedNames = situations.filter(s => selected.value.includes(s.id)).map(s => s.name).join('、') || '未填写'
  const lines = ['事件经过（本人整理）', '已选情况：' + selectedNames]
  if (involvedContacts.value.length) {
    lines.push('涉及机构：' + involvedContacts.value.map(c => `${c.name}（${c.number}）`).join('、'))
  }
  if (hasSuspectInfo.value || evidenceNotes.payment.trim()) {
    lines.push('', '【涉案对方关键线索】')
    if (suspect.payeeName.trim()) lines.push('对方收款户名：' + suspect.payeeName.trim())
    if (suspect.payeeAccount.trim()) lines.push('对方收款账号：' + suspect.payeeAccount.trim())
    if (suspect.contact.trim()) lines.push('对方联系方式：' + suspect.contact.trim())
    if (suspect.channelOrUrl.trim()) lines.push('涉案 App/网址：' + suspect.channelOrUrl.trim())
    if (evidenceNotes.payment.trim()) lines.push('交易订单号/流水号：' + evidenceNotes.payment.trim())
  }
  lines.push('')

  const files: Record<string, Uint8Array> = Object.create(null)
  const taskLines = ['应急处置记录（本人勾选，不代表处置已获确认）', '已选情况：' + selectedNames, ...steps.value.map(t => `[${done.value[t.id] ? '已完成' : '待处理'}] ${t.phase}：${t.text}`)]
  const evidenceLines = ['证据清单（本人整理）']
  const hashLines = ['原始附件 SHA-256 防篡改指纹清单（本机计算，用于核对原始凭证完整性）', '']
  const htmlEvents: { index: number; time: string; what: string; amount: string; files: ReportFileMeta[] }[] = []

  for (const [i, e] of ordered.value.entries()) {
    const timeText = e.time.replace('T', ' ') || '时间待补充'
    const whatText = e.what.trim() || '经过待补充'
    lines.push((i + 1) + '. ' + timeText, whatText)
    const cents = amountCents(e.amount)
    const amountStr = cents !== null ? `${formatCents(cents)} 元` : '未填写'
    if (cents !== null) lines.push('涉及金额：' + formatCents(cents) + ' 元')
    if (duplicates.value.has(e.id)) lines.push('提示：此条与其他事件疑似重复，请核实。')
    const eventFileMeta: ReportFileMeta[] = []
    for (const [j, f] of e.files.entries()) {
      const name = '凭证/' + (i + 1) + '-' + (j + 1) + '_' + safeAttachmentName(f.name)
      lines.push('附件：' + name)
      const buf = await f.arrayBuffer()
      const bytes = new Uint8Array(buf)
      files[name] = bytes
      const hex = await sha256Hex(buf)
      hashLines.push(`${name} | ${f.size} 字节 | SHA-256: ${hex}`)
      eventFileMeta.push({ zipName: name, size: f.size, sha256: hex, dataUrl: fileToImageDataUrl(f, bytes) })
    }
    lines.push('')
    htmlEvents.push({ index: i + 1, time: timeText, what: whatText, amount: amountStr, files: eventFileMeta })
  }

  const htmlEvidence: { collected: boolean; text: string; note: string; files: ReportFileMeta[] }[] = []
  for (const m of materials.value) {
    const noteParts: string[] = []
    if (m.id === 'chat') {
      if (quickTags.chatChannels.length) noteParts.push('联系渠道：' + quickTags.chatChannels.join('、'))
      if (quickTags.impersonate.length) noteParts.push('对方自称身份：' + quickTags.impersonate.join('、'))
      if (suspect.contact.trim()) noteParts.push('对方联系方式：' + suspect.contact.trim())
    }
    if (m.id === 'payment') {
      if (quickTags.payMethods.length) noteParts.push('付款方式：' + quickTags.payMethods.join('、'))
      if (suspect.payeeName.trim()) noteParts.push('收款户名：' + suspect.payeeName.trim())
      if (suspect.payeeAccount.trim()) noteParts.push('收款账号：' + suspect.payeeAccount.trim())
    }
    if (m.id === 'account') {
      if (quickTags.accountEvents.length) noteParts.push('异常与已办措施：' + quickTags.accountEvents.join('、'))
      if (accountTicket.value.trim()) noteParts.push('客服工单/报警回执号：' + accountTicket.value.trim())
    }
    if (m.id === 'software') {
      if (suspect.channelOrUrl.trim()) noteParts.push('涉案软件/链接：' + suspect.channelOrUrl.trim())
      if (quickTags.softwarePerms.length) noteParts.push('曾授予权限：' + quickTags.softwarePerms.join('、'))
    }
    if (m.id === 'identity') {
      if (quickTags.leakedTypes.length) noteParts.push('涉及信息种类：' + quickTags.leakedTypes.join('、'))
      if (quickTags.leakChannels.length) noteParts.push('泄露渠道：' + quickTags.leakChannels.join('、'))
    }
    if (evidenceNotes[m.id]?.trim()) noteParts.push(evidenceNotes[m.id].trim())
    const noteText = noteParts.join('\n')

    const stepFileMeta: ReportFileMeta[] = []
    const stepFiles = evidenceFiles[m.id] || []
    for (const [j, f] of stepFiles.entries()) {
      const name = `凭证/清单_${m.id}_${j + 1}_${safeAttachmentName(f.name)}`
      const buf = await f.arrayBuffer()
      const bytes = new Uint8Array(buf)
      files[name] = bytes
      const hex = await sha256Hex(buf)
      hashLines.push(`${name} | ${f.size} 字节 | SHA-256: ${hex}`)
      stepFileMeta.push({ zipName: name, size: f.size, sha256: hex, dataUrl: fileToImageDataUrl(f, bytes) })
    }
    evidenceLines.push(`[${collected.value[m.id] ? '已收集' : '待补充'}] ${m.text}`)
    if (noteText) evidenceLines.push('  记录：' + noteText.replace(/\n/g, '；'))
    for (const fm of stepFileMeta) evidenceLines.push('  附件：' + fm.zipName)
    htmlEvidence.push({ collected: Boolean(collected.value[m.id]), text: m.text, note: noteText, files: stepFileMeta })
  }
  evidenceLines.push('请勿在材料中填写密码或验证码。原始凭证可能包含敏感信息，请妥善保存。')

  const reportTotal = invalidTotal.value
    ? '金额过大'
    : total.value > 0
      ? formatCents(total.value)
      : '0.00'

  const html = buildPrintableHtml(
    selectedNames,
    steps.value.map(t => ({ done: Boolean(done.value[t.id]), phase: t.phase, text: t.text })),
    htmlEvidence,
    htmlEvents,
    reportTotal,
    involvedContacts.value,
  )

  return { files, lines, taskLines, evidenceLines, hashLines, html }
}

async function openReportPreview() {
  if (!canExport.value || previewBusy.value) return
  previewBusy.value = true
  try {
    const data = await collectBundleData()
    if (!alive) return
    previewHtml.value = data.html
    previewOpen.value = true
  } catch {
    status.value = '生成报案总览失败，请检查附件是否仍可读取。'
  } finally {
    previewBusy.value = false
  }
}

function printReport() {
  try {
    previewFrame.value?.contentWindow?.focus()
    previewFrame.value?.contentWindow?.print()
  } catch { /* ignore */ }
}

async function exportNotes() {
  if (!canExport.value) return
  exporting.value = true
  status.value = ''
  try {
    const { files, lines, taskLines, evidenceLines, hashLines, html } = await collectBundleData()
    if (hashLines.length === 2) hashLines.push('（本次未附加原始文件）')
    files['事件经过.txt'] = strToU8('\uFEFF' + lines.join('\r\n'))
    files['应急处置记录.txt'] = strToU8('\uFEFF' + taskLines.join('\r\n'))
    files['证据清单.txt'] = strToU8('\uFEFF' + evidenceLines.join('\r\n'))
    files['证据指纹校验-SHA256.txt'] = strToU8('\uFEFF' + hashLines.join('\r\n'))
    files['报案材料总览.html'] = strToU8(html)

    if (!alive) return
    const zipBytes = zipSync(files, { level: 0 })
    downloadBlob(new Blob([new Uint8Array(zipBytes).buffer], { type: 'application/zip' }), '识局-事件材料.zip')
    status.value = '已生成材料包（含涉案线索、原始凭证、SHA-256 指纹校验清单及可打印报案总览），请妥善保存。'
  } catch {
    status.value = '导出失败，请确认附件仍可读取后重试。'
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <section class="tool-panel incident-panel">
    <header class="tool-head compact">
      <div>
        <h2>受骗应急与材料整理</h2>
        <p class="tool-head-sub">黄金 30 分钟按步止损、速查官方止付热线，并在本机生成带 SHA-256 指纹与可打印报案单的证据包。</p>
      </div>
      <div class="head-right">
        <span class="tool-privacy-pill"><LockKeyhole :size="14"/>全流程本机处理 · 证据不上传</span>
        <button
          v-if="selected.length || used.length || hasSuspectInfo || involvedNames.length"
          type="button"
          class="reset-all-btn"
          @click="clearAllDraft"
        >
          <RotateCcw :size="12"/>清空全部
        </button>
      </div>
    </header>

    <p v-if="draftRestored" class="draft-banner">
      已自动恢复你上次未提交的本机草稿（附件需重新选择）；返回首页或点击右上角「清空全部」将立即清除。
      <button type="button" class="mini-dismiss" @click="draftRestored = false">知道了</button>
    </p>

    <!-- 常驻紧急止损栏（任何步骤都可见） -->
    <div class="urgent">
      <div class="urgent-main">
        <ShieldAlert :size="20"/>
        <p><strong>中国大陆已发生财产损失？</strong> 立即拨打 110，联系银行或支付平台官方客服。材料可以稍后整理。</p>
      </div>
      <div class="urgent-chips">
        <button type="button" class="hot-pill" @click="copyQuick('110', '110')">
          <PhoneCall :size="12"/>110 报警
          <span>{{ copiedKey === '110' ? '已复制' : '' }}</span>
        </button>
        <button type="button" class="hot-pill" @click="copyQuick('96110', '96110')">
          <PhoneCall :size="12"/>96110 反诈
          <span>{{ copiedKey === '96110' ? '已复制' : '' }}</span>
        </button>
      </div>
    </div>

    <!-- 三阶段向导条 -->
    <nav class="incident-stages" aria-label="应急整理阶段">
      <button
        v-for="(name, i) in ['确认情况', '应急处置', '证据整理与导出']"
        :key="name"
        :aria-current="stage === i + 1 ? 'step' : undefined"
        @click="stage = i + 1"
      >{{ i + 1 }}. {{ name }}</button>
    </nav>

    <!-- ==================== 阶段 1：确认情况（卡片网格 + 涉及银行/平台速选） ==================== -->
    <section v-show="stage === 1" aria-label="确认情况" class="stage-box">
      <fieldset :disabled="exporting" class="sit-fieldset">
        <legend>已经发生了哪些事？可多选</legend>
        <div class="sit-grid">
          <label
            v-for="s in situations"
            :key="s.id"
            class="sit-card"
            :class="[selected.includes(s.id) ? 'checked' : '', 'tone-' + (SITUATION_META[s.id]?.tone || 'low')]"
          >
            <input type="checkbox" :value="s.id" :aria-label="s.name" v-model="selected">
            <div class="sit-body">
              <div class="sit-top">
                <span class="sit-name">{{ s.name }}</span>
                <span class="sit-tag">{{ SITUATION_META[s.id]?.tag }}</span>
              </div>
              <small>{{ SITUATION_META[s.id]?.brief }}</small>
            </div>
          </label>
        </div>
      </fieldset>

      <!-- 选填：涉及银行或平台，打通 260 家官方热线库 -->
      <div class="org-picker">
        <div class="org-picker-head">
          <strong><Building2 :size="15"/>涉及哪家银行或支付平台？（选填，下一步直接弹出官方止付热线）</strong>
          <small>从 260 家官方库直查，避免慌乱中搜索到假客服电话</small>
        </div>
        <div class="org-chips">
          <button
            v-for="name in POPULAR_ORGS"
            :key="name"
            type="button"
            class="org-chip"
            :class="{ active: involvedNames.includes(name) }"
            @click="toggleOrg(name)"
          >
            <Check v-if="involvedNames.includes(name)" :size="12"/>
            {{ name.split(' / ')[0] }}
          </button>
        </div>
        <div class="org-search-wrap">
          <label class="org-search">
            <Search :size="14"/>
            <input v-model="orgSearch" placeholder="搜更多银行/平台/航司（如 广发、微众、中信证券、顺丰、95508）">
          </label>
          <div v-if="orgSuggestions.length" class="org-suggest">
            <button v-for="c in orgSuggestions" :key="c.name" type="button" @click="toggleOrg(c.name)">
              <span>{{ c.name }}</span>
              <code>{{ c.number }}</code>
            </button>
          </div>
        </div>
        <!-- 已选机构回显条（搜索选中的冷门银行也能一目了然、随时移除） -->
        <div v-if="involvedContacts.length" class="selected-orgs">
          <span class="so-label">已选 {{ involvedContacts.length }} 家：</span>
          <button
            v-for="c in involvedContacts"
            :key="c.name"
            type="button"
            class="so-pill"
            @click="toggleOrg(c.name)"
          >
            <span>{{ c.name }}</span>
            <code>{{ c.number }}</code>
            <X :size="11"/>
          </button>
        </div>
      </div>

      <div class="stage-foot">
        <p class="hint">按实际发生的情况选择，可随时回来修改。无需完成全部任务才能整理证据。</p>
        <button class="tool-primary next-btn" @click="stage = 2">查看应急处置</button>
      </div>
    </section>

    <!-- ==================== 阶段 2：黄金止损指挥台（左任务清单 + 右热线与 3 秒快填口述稿） ==================== -->
    <section v-show="stage === 2" aria-label="应急处置" class="stage-box">
      <div class="stage2-grid">
        <div class="s2-left">
          <template v-if="steps.length">
            <div class="progress-card">
              <div class="prog-row">
                <p class="task-progress" aria-live="polite">处置任务：已完成 {{ completed }} / {{ steps.length }}</p>
                <span v-if="urgentCount" class="urg-badge">含 {{ urgentCount }} 项黄金止损任务</span>
              </div>
              <progress :value="completed" :max="steps.length" aria-label="应急任务完成进度"></progress>
            </div>

            <ol class="tool-result task-cards">
              <li
                v-for="task in steps"
                :key="task.id"
                :data-task="task.id"
                class="task-card"
                :class="[task.phase === '紧急处置' ? 'is-urgent' : 'is-follow', done[task.id] ? 'is-done' : '']"
              >
                <div class="task-head">
                  <span class="phase" :class="task.phase === '紧急处置' ? 'ph-urg' : 'ph-follow'">{{ task.phase }}</span>
                  <span v-if="done[task.id]" class="done-tag"><CheckCircle2 :size="12"/>已完成</span>
                </div>
                <label class="task-check">
                  <input type="checkbox" v-model="done[task.id]" :aria-label="task.text" :disabled="exporting">
                  <span>{{ incidentGuidance[task.id].title }}</span>
                </label>
                <p class="hint task-rem">{{ incidentGuidance[task.id].reminder }}</p>
                <details class="how-fold">
                  <summary>查看具体操作步骤<span class="sr-only">：{{ incidentGuidance[task.id].title }}</span></summary>
                  <div class="how-body">
                    <ol class="how-steps">
                      <li v-for="action in incidentGuidance[task.id].actions" :key="action">{{ action }}</li>
                    </ol>
                    <div class="how-meta">
                      <p><strong>可信渠道：</strong>{{ incidentGuidance[task.id].channel }}</p>
                      <p><strong>提前准备：</strong>{{ incidentGuidance[task.id].prepare }}</p>
                    </div>
                    <p class="avoid-line"><strong>切勿踩坑：</strong>{{ incidentGuidance[task.id].avoid }}</p>
                    <p class="tool-sources">
                      参考依据：
                      <a v-for="source in incidentGuidance[task.id].sources" :key="source" :href="incidentSources[source].url" target="_blank" rel="noopener noreferrer">{{ incidentSources[source].name }} ↗ </a>
                    </p>
                  </div>
                </details>
              </li>
            </ol>
            <p class="hint">取消情况后，不再适用的任务会移除；重新选择时需重新确认。仍适用的任务保留完成状态。</p>
          </template>
          <div v-else class="empty-stage">
            <LifeBuoy :size="20"/>
            <p>选择已发生的情况，查看对应的处置任务与材料清单。</p>
          </div>

          <div class="stage-nav-btns">
            <button @click="stage = 1">修改情况</button>
            <button class="tool-primary" @click="stage = 3">整理证据与导出</button>
          </div>
        </div>

        <!-- 右侧应急指挥卡：官方止付热线 + 30 秒口述速报稿 -->
        <aside class="s2-right">
          <div class="cmd-card">
            <div class="cmd-head">
              <PhoneCall :size="15"/>
              <strong>官方止付热线速查</strong>
            </div>
            <div v-if="involvedContacts.length" class="hotline-list">
              <div v-for="c in involvedContacts" :key="c.name" class="hotline-item">
                <div class="hl-top">
                  <b>{{ c.name }}</b>
                  <button type="button" class="hl-copy" @click="copyQuick(c.number, c.name)">
                    <Check v-if="copiedKey === c.name" :size="11"/>
                    <Copy v-else :size="11"/>
                    <code>{{ c.number }}</code>
                  </button>
                </div>
                <p><Smartphone :size="11"/>{{ c.officialPortal }}</p>
              </div>
            </div>
            <p v-else class="cmd-empty">回到第 1 步勾选涉及的银行或平台，这里会立刻列出官方止付热线与 App 入口，防止慌乱搜到假客服。</p>
          </div>

          <div class="cmd-card script-card">
            <div class="cmd-head">
              <ClipboardCopy :size="16"/>
              <strong>110 / 银行止付 30 秒口述速报稿</strong>
            </div>
            <div class="script-tabs" role="tablist" aria-label="口述对象切换">
              <button type="button" role="tab" :aria-selected="scriptMode === 'police'" @click="scriptMode = 'police'">打给 110 报警止付</button>
              <button type="button" role="tab" :aria-selected="scriptMode === 'bank'" @click="scriptMode = 'bank'">打给银行紧急挂失</button>
            </div>
            <pre class="call-script">{{ callScript }}</pre>
            <button type="button" class="copy-script-btn" @click="copyQuick(callScript, 'script')">
              <Check v-if="copiedKey === 'script'" :size="14"/>
              <Copy v-else :size="14"/>
              {{ copiedKey === 'script' ? '已复制速报稿 ✓' : '一键复制速报稿（照着念不漏要点）' }}
            </button>
          </div>
        </aside>
      </div>
    </section>

    <!-- ==================== 阶段 3：分步证据收集向导与警用级材料包导出 ==================== -->
    <section v-show="stage === 3" aria-label="证据整理与导出" class="stage-box">
      <div class="stage3-grid">
        <div class="s3-left">
          <!-- 分步证据材料清单进度条（照着清单一步一步过） -->
          <section class="ev-stepper" aria-label="证据材料分步清单">
            <div class="ev-stepper-head">
              <h3><FileCheck2 :size="17"/>证据材料分步收集（第 {{ evStepIdx + 1 }} / {{ evidenceSteps.length }} 步）</h3>
              <span class="ev-prog-badge">已备齐 {{ collectedCount }} / {{ evidenceSteps.length }} 项</span>
            </div>
            <div class="ev-step-pills" role="tablist" aria-label="切换证据项">
              <button
                v-for="(item, idx) in evidenceSteps"
                :key="item.id"
                type="button"
                role="tab"
                class="ev-pill"
                :class="{ active: idx === evStepIdx, done: Boolean(collected[item.id]) }"
                :aria-selected="idx === evStepIdx"
                @click="evStepIdx = idx"
              >
                <span class="ev-pill-num">
                  <Check v-if="collected[item.id]" :size="13"/>
                  <template v-else>{{ idx + 1 }}</template>
                </span>
                <span>{{ EVIDENCE_STEP_META[item.id]?.short || item.text }}</span>
                <span v-if="stepFileCount(item.id)" class="ev-pill-cnt">{{ stepFileCount(item.id) }}图</span>
              </button>
            </div>
            <p v-if="pasteToast" role="status" class="paste-toast">{{ pasteToast }}</p>
          </section>

          <!-- 当前步骤工作卡 -->
          <div class="ev-step-card">
            <div class="ev-card-head">
              <div class="ev-head-row">
                <span class="ev-step-tag">第 {{ evStepIdx + 1 }} 步 · 共 {{ evidenceSteps.length }} 步</span>
                <span class="ev-paste-hint">支持拖拽文件，或随时 Ctrl+V 粘贴截图</span>
              </div>
              <h4>{{ currentEvStep.text }}</h4>
            </div>

            <div class="ev-guide-box">
              <p class="ev-guide-main"><strong>这一步怎么准备：</strong>{{ currentEvMeta.guide }}</p>
              <p class="ev-guide-tip">{{ currentEvMeta.tip }}</p>
            </div>

            <!-- 步骤：事件日期、时刻及经过 -->
            <div v-show="currentEvStep.id === 'time'" class="ev-pane">
              <div class="tpl-bar">
                <span class="tpl-label"><Sparkles :size="14"/>快捷填入：</span>
                <button type="button" class="tpl-chip tpl-auto" @click="applyAutoScenarioNarrative">一键生成当前情景经过</button>
                <button
                  v-for="tpl in EVENT_TEMPLATES"
                  :key="tpl.label"
                  type="button"
                  class="tpl-chip"
                  @click="applyTemplate(tpl)"
                >+ {{ tpl.label }}</button>
              </div>

              <p v-if="invalidAmounts || invalidTotal" role="alert" class="alert-bar">
                <AlertTriangle :size="16"/>金额无效：请填写非负金额，最多两位小数、整数部分不超过 12 位；合计过大时请分包整理。无效金额未计入合计，修正后才能导出。
              </p>
              <p v-if="duplicates.size" role="alert" class="alert-bar warn">
                <AlertTriangle :size="16"/>有 {{ duplicates.size }} 条疑似重复事件，仍计入合计；请核实后移除多余记录。
              </p>

              <form @submit.prevent="exportNotes">
                <fieldset class="entry-fields" :disabled="exporting">
                  <article v-for="(entry, i) in entries" :key="entry.id" class="record">
                    <div class="record-head">
                      <h4>事件 {{ i + 1 }}</h4>
                      <button v-if="entries.length > 1" type="button" class="rm-btn" @click="entries.splice(i, 1)">
                        <Trash2 :size="14"/>移除这条
                      </button>
                    </div>
                    <div class="two-fields">
                      <div class="field-group">
                        <div class="time-label-row">
                          <label :for="'ev-time-' + entry.id">发生时间</label>
                          <span class="time-quick-btns">
                            <button type="button" @click="entry.time = relativeLocalInput(0)">刚刚</button>
                            <button type="button" @click="entry.time = relativeLocalInput(10)">10分钟前</button>
                            <button type="button" @click="entry.time = relativeLocalInput(60)">1小时前</button>
                          </span>
                        </div>
                        <input :id="'ev-time-' + entry.id" v-model="entry.time" type="datetime-local">
                      </div>
                      <label>
                        <span>涉及金额（元，可选）</span>
                        <input v-model="entry.amount" inputmode="decimal" type="text" maxlength="32" placeholder="例如 5000.00" :aria-invalid="Number.isNaN(amountCents(entry.amount))">
                      </label>
                    </div>
                    <label class="full-field">
                      <span>事情经过</span>
                      <textarea v-model="entry.what" rows="3" maxlength="4000" placeholder="例如：哪笔交易出现异常、对方用什么号码/软件联系、随后你联系了谁。"></textarea>
                    </label>
                    <label
                      class="upload-inline"
                      :class="{ dragging: draggingZone === 'entry-' + entry.id }"
                      @dragover.prevent="draggingZone = 'entry-' + entry.id"
                      @dragenter.prevent="draggingZone = 'entry-' + entry.id"
                      @dragleave="draggingZone = ''"
                      @drop.prevent="dropEntryFiles(entry, $event)"
                    >
                      <Upload :size="18" class="up-ico"/>
                      <span class="up-title">添加凭证</span>
                      <small class="up-sub">点击选择、直接拖拽，或 Ctrl+V 粘贴截图（保留原字节 + 自动算 SHA-256）</small>
                      <input class="sr-file-input" type="file" multiple @change="addFiles(entry, $event)">
                    </label>
                    <p v-if="used.some(e => e.id === entry.id) && (!entry.time || !entry.what.trim())" class="hint mini-tip">
                      待补充：{{ !entry.time ? '发生时间 ' : '' }}{{ !entry.what.trim() ? '事情经过' : '' }}。不影响先报警或导出已有材料。
                    </p>
                    <p v-if="duplicates.has(entry.id)" class="hint mini-tip">此条疑似重复，请核实。</p>
                    <ul class="file-list" v-if="entry.files.length">
                      <li v-for="(file, j) in entry.files" :key="j">
                        <div class="file-meta-row">
                          <img v-if="fileThumbUrl(file)" :src="fileThumbUrl(file)" :alt="file.name" class="file-thumb">
                          <span>{{ file.name }} <small>({{ (file.size / 1024).toFixed(1) }} KB · 原字节封存 + SHA-256)</small></span>
                        </div>
                        <button type="button" @click="entry.files.splice(j, 1)" :aria-label="'移除附件 ' + file.name">移除</button>
                      </li>
                    </ul>
                  </article>

                  <div class="tool-actions">
                    <button type="button" class="add-btn" @click="entries.push(blank())"><Plus :size="15"/>添加一条事件</button>
                  </div>
                </fieldset>
              </form>
            </div>

            <!-- 步骤：原始聊天记录、通话记录及对方联系方式 -->
            <div v-if="currentEvStep.id === 'chat'" class="ev-pane">
              <div class="leak-group">
                <span class="leak-label">对方通过什么渠道联系你？（点选即可，省去打字）</span>
                <div class="leak-chips">
                  <button
                    v-for="opt in CHAT_CHANNEL_OPTIONS"
                    :key="opt"
                    type="button"
                    class="org-chip"
                    :class="{ active: quickTags.chatChannels.includes(opt) }"
                    @click="toggleTag('chatChannels', opt)"
                  >
                    <Check v-if="quickTags.chatChannels.includes(opt)" :size="13"/>{{ opt }}
                  </button>
                </div>
              </div>
              <div class="leak-group">
                <span class="leak-label">对方冒充或自称什么身份？（选填快选）</span>
                <div class="leak-chips">
                  <button
                    v-for="opt in IMPERSONATE_OPTIONS"
                    :key="opt"
                    type="button"
                    class="org-chip"
                    :class="{ active: quickTags.impersonate.includes(opt) }"
                    @click="toggleTag('impersonate', opt)"
                  >
                    <Check v-if="quickTags.impersonate.includes(opt)" :size="13"/>{{ opt }}
                  </button>
                </div>
              </div>
              <label class="full-field">
                <span>对方联系电话 / 微信号 / QQ 号 / 社交账号</span>
                <input v-model="suspect.contact" type="text" maxlength="80" placeholder="例如：+852 开头号码、微信号 wxid_xxx、QQ 号或抖音号">
              </label>
              <label class="full-field">
                <span>补充说明（选填，已选上方标签可直接略过）</span>
                <textarea v-model="evidenceNotes.chat" rows="2" maxlength="2000" placeholder="如有其他特殊情况可在此补充。"></textarea>
              </label>
              <label
                class="upload-inline"
                :class="{ dragging: draggingZone === 'chat' }"
                @dragover.prevent="draggingZone = 'chat'"
                @dragenter.prevent="draggingZone = 'chat'"
                @dragleave="draggingZone = ''"
                @drop.prevent="dropEvidenceFiles('chat', $event)"
              >
                <Upload :size="18" class="up-ico"/>
                <span class="up-title">上传原始聊天 / 通话记录截图（可多选）</span>
                <small class="up-sub">点击选择、直接拖拽，或 Ctrl+V 粘贴截图（保留原字节 + 自动算 SHA-256）</small>
                <input class="sr-file-input" type="file" multiple @change="addEvidenceFiles('chat', $event)">
              </label>
              <ul class="file-list" v-if="evidenceFiles.chat.length">
                <li v-for="(file, j) in evidenceFiles.chat" :key="j">
                  <div class="file-meta-row">
                    <img v-if="fileThumbUrl(file)" :src="fileThumbUrl(file)" :alt="file.name" class="file-thumb">
                    <span>{{ file.name }} <small>({{ (file.size / 1024).toFixed(1) }} KB · 原字节封存 + SHA-256)</small></span>
                  </div>
                  <button type="button" @click="evidenceFiles.chat.splice(j, 1)">移除</button>
                </li>
              </ul>
            </div>

            <!-- 步骤：转账凭证、交易订单号及收款方信息 -->
            <div v-if="currentEvStep.id === 'payment'" class="ev-pane">
              <div class="leak-group">
                <span class="leak-label">付款方式（点选即可）</span>
                <div class="leak-chips">
                  <button
                    v-for="opt in PAY_METHOD_OPTIONS"
                    :key="opt"
                    type="button"
                    class="org-chip"
                    :class="{ active: quickTags.payMethods.includes(opt) }"
                    @click="toggleTag('payMethods', opt)"
                  >
                    <Check v-if="quickTags.payMethods.includes(opt)" :size="13"/>{{ opt }}
                  </button>
                </div>
              </div>
              <details class="quick-parse-box">
                <summary><Sparkles :size="14"/>懒得逐格抄？点这里粘贴转账短信/回单文字，本机自动提取账号与单号</summary>
                <div class="qp-body">
                  <textarea v-model="receiptPasteText" rows="2" placeholder="直接粘贴银行动账短信或回单文字，本机离线识别其中的收款户名、卡号、金额与流水号"></textarea>
                  <div class="qp-foot">
                    <button type="button" class="tpl-chip tpl-auto" @click="parseReceiptText">一键自动填入下方</button>
                    <span v-if="receiptParseTip" class="qp-tip">{{ receiptParseTip }}</span>
                  </div>
                </div>
              </details>
              <div class="two-fields">
                <label>
                  <span>对方收款户名</span>
                  <input v-model="suspect.payeeName" type="text" maxlength="60" placeholder="例如：张某 / 某商贸有限公司">
                </label>
                <label>
                  <span>对方收款账号 / 卡号 / 支付 ID</span>
                  <input v-model="suspect.payeeAccount" type="text" maxlength="80" placeholder="银行卡号、支付宝账号或微信号">
                </label>
              </div>
              <label class="full-field">
                <span>交易订单号 / 银行流水号（可填多笔，选填）</span>
                <textarea v-model="evidenceNotes.payment" rows="2" maxlength="2000" placeholder="从手机银行、支付宝或微信账单详情中复制交易单号/流水号"></textarea>
              </label>
              <label
                class="upload-inline"
                :class="{ dragging: draggingZone === 'payment' }"
                @dragover.prevent="draggingZone = 'payment'"
                @dragenter.prevent="draggingZone = 'payment'"
                @dragleave="draggingZone = ''"
                @drop.prevent="dropEvidenceFiles('payment', $event)"
              >
                <Upload :size="18" class="up-ico"/>
                <span class="up-title">上传转账电子回单 / 账单详情截图（可多选）</span>
                <small class="up-sub">点击选择、直接拖拽，或 Ctrl+V 粘贴截图（保留原字节 + 自动算 SHA-256）</small>
                <input class="sr-file-input" type="file" multiple @change="addEvidenceFiles('payment', $event)">
              </label>
              <ul class="file-list" v-if="evidenceFiles.payment.length">
                <li v-for="(file, j) in evidenceFiles.payment" :key="j">
                  <div class="file-meta-row">
                    <img v-if="fileThumbUrl(file)" :src="fileThumbUrl(file)" :alt="file.name" class="file-thumb">
                    <span>{{ file.name }} <small>({{ (file.size / 1024).toFixed(1) }} KB · 原字节封存 + SHA-256)</small></span>
                  </div>
                  <button type="button" @click="evidenceFiles.payment.splice(j, 1)">移除</button>
                </li>
              </ul>
            </div>

            <!-- 步骤：账户异常通知、登录记录及客服受理记录 -->
            <div v-if="currentEvStep.id === 'account'" class="ev-pane">
              <div class="leak-group">
                <span class="leak-label">快速勾选已出现的异常或已办理的保护措施</span>
                <div class="leak-chips">
                  <button
                    v-for="opt in ACCOUNT_EVENT_OPTIONS"
                    :key="opt"
                    type="button"
                    class="org-chip"
                    :class="{ active: quickTags.accountEvents.includes(opt) }"
                    @click="toggleTag('accountEvents', opt)"
                  >
                    <Check v-if="quickTags.accountEvents.includes(opt)" :size="13"/>{{ opt }}
                  </button>
                </div>
              </div>
              <label class="full-field">
                <span>银行客服工单号 / 110 报警回执编号（如有，选填）</span>
                <input v-model="accountTicket" type="text" maxlength="120" placeholder="例如：95599 客服工单号 / 派出所接警回执编号">
              </label>
              <label class="full-field">
                <span>补充说明（选填）</span>
                <textarea v-model="evidenceNotes.account" rows="2" maxlength="2000" placeholder="例如：14:25 收到异地登录短信，已致电银行冻结名下卡片。"></textarea>
              </label>
              <label
                class="upload-inline"
                :class="{ dragging: draggingZone === 'account' }"
                @dragover.prevent="draggingZone = 'account'"
                @dragenter.prevent="draggingZone = 'account'"
                @dragleave="draggingZone = ''"
                @drop.prevent="dropEvidenceFiles('account', $event)"
              >
                <Upload :size="18" class="up-ico"/>
                <span class="up-title">上传异常通知 / 登录设备 / 客服受理截图（可多选）</span>
                <small class="up-sub">点击选择、直接拖拽，或 Ctrl+V 粘贴截图（保留原字节 + 自动算 SHA-256）</small>
                <input class="sr-file-input" type="file" multiple @change="addEvidenceFiles('account', $event)">
              </label>
              <ul class="file-list" v-if="evidenceFiles.account.length">
                <li v-for="(file, j) in evidenceFiles.account" :key="j">
                  <div class="file-meta-row">
                    <img v-if="fileThumbUrl(file)" :src="fileThumbUrl(file)" :alt="file.name" class="file-thumb">
                    <span>{{ file.name }} <small>({{ (file.size / 1024).toFixed(1) }} KB · 原字节封存 + SHA-256)</small></span>
                  </div>
                  <button type="button" @click="evidenceFiles.account.splice(j, 1)">移除</button>
                </li>
              </ul>
            </div>

            <!-- 步骤：相关软件名称、来源或链接的信息 -->
            <div v-if="currentEvStep.id === 'software'" class="ev-pane">
              <div class="leak-group">
                <span class="leak-label">常见涉诈软件一键填入（点击即可填入下方名称）</span>
                <div class="leak-chips">
                  <button
                    v-for="opt in SOFTWARE_PRESETS"
                    :key="opt"
                    type="button"
                    class="org-chip"
                    :class="{ active: suspect.channelOrUrl.includes(opt) }"
                    @click="suspect.channelOrUrl = suspect.channelOrUrl.includes(opt) ? '' : opt"
                  >
                    <Check v-if="suspect.channelOrUrl.includes(opt)" :size="13"/>{{ opt }}
                  </button>
                </div>
              </div>
              <label class="full-field">
                <span>涉案软件名称 / 下载网址 / 二维码来源</span>
                <input v-model="suspect.channelOrUrl" type="text" maxlength="160" placeholder="例如：“银联会议” App、对方发来的网址或安装包名称">
              </label>
              <div class="leak-group">
                <span class="leak-label">曾开启过哪些权限？（点选即可，切勿重新打开软件）</span>
                <div class="leak-chips">
                  <button
                    v-for="opt in SOFTWARE_PERM_OPTIONS"
                    :key="opt"
                    type="button"
                    class="org-chip"
                    :class="{ active: quickTags.softwarePerms.includes(opt) }"
                    @click="toggleTag('softwarePerms', opt)"
                  >
                    <Check v-if="quickTags.softwarePerms.includes(opt)" :size="13"/>{{ opt }}
                  </button>
                </div>
              </div>
              <label class="full-field">
                <span>补充说明（选填）</span>
                <textarea v-model="evidenceNotes.software" rows="2" maxlength="2000" placeholder="例如：目前涉事手机已开启飞行模式并断网隔离。"></textarea>
              </label>
              <label
                class="upload-inline"
                :class="{ dragging: draggingZone === 'software' }"
                @dragover.prevent="draggingZone = 'software'"
                @dragenter.prevent="draggingZone = 'software'"
                @dragleave="draggingZone = ''"
                @drop.prevent="dropEvidenceFiles('software', $event)"
              >
                <Upload :size="18" class="up-ico"/>
                <span class="up-title">上传下载链接页面或软件图标截图（可多选）</span>
                <small class="up-sub">点击选择、直接拖拽，或 Ctrl+V 粘贴截图（保留原字节 + 自动算 SHA-256）</small>
                <input class="sr-file-input" type="file" multiple @change="addEvidenceFiles('software', $event)">
              </label>
              <ul class="file-list" v-if="evidenceFiles.software.length">
                <li v-for="(file, j) in evidenceFiles.software" :key="j">
                  <div class="file-meta-row">
                    <img v-if="fileThumbUrl(file)" :src="fileThumbUrl(file)" :alt="file.name" class="file-thumb">
                    <span>{{ file.name }} <small>({{ (file.size / 1024).toFixed(1) }} KB · 原字节封存 + SHA-256)</small></span>
                  </div>
                  <button type="button" @click="evidenceFiles.software.splice(j, 1)">移除</button>
                </li>
              </ul>
            </div>

            <!-- 步骤：信息泄露的时间、渠道及涉及的信息种类 -->
            <div v-if="currentEvStep.id === 'identity'" class="ev-pane">
              <div class="leak-group">
                <span class="leak-label">快速勾选曾泄露的信息种类（无需抄录完整证件号或密码）</span>
                <div class="leak-chips">
                  <button
                    v-for="opt in LEAKED_TYPE_OPTIONS"
                    :key="opt"
                    type="button"
                    class="org-chip"
                    :class="{ active: quickTags.leakedTypes.includes(opt) }"
                    @click="toggleTag('leakedTypes', opt)"
                  >
                    <Check v-if="quickTags.leakedTypes.includes(opt)" :size="13"/>
                    {{ opt }}
                  </button>
                </div>
              </div>
              <div class="leak-group">
                <span class="leak-label">是通过什么渠道泄露的？（点选即可）</span>
                <div class="leak-chips">
                  <button
                    v-for="opt in LEAK_CHANNEL_OPTIONS"
                    :key="opt"
                    type="button"
                    class="org-chip"
                    :class="{ active: quickTags.leakChannels.includes(opt) }"
                    @click="toggleTag('leakChannels', opt)"
                  >
                    <Check v-if="quickTags.leakChannels.includes(opt)" :size="13"/>
                    {{ opt }}
                  </button>
                </div>
              </div>
              <label class="full-field">
                <span>补充说明（选填，切勿填写密码/验证码原文）</span>
                <textarea v-model="evidenceNotes.identity" rows="2" maxlength="2000" placeholder="例如：约 14:15 在虚假理赔网页中填写了姓名、农行卡号并做了人脸识别。"></textarea>
              </label>
              <label
                class="upload-inline"
                :class="{ dragging: draggingZone === 'identity' }"
                @dragover.prevent="draggingZone = 'identity'"
                @dragenter.prevent="draggingZone = 'identity'"
                @dragleave="draggingZone = ''"
                @drop.prevent="dropEvidenceFiles('identity', $event)"
              >
                <Upload :size="18" class="up-ico"/>
                <span class="up-title">上传涉诈网页或引导填写截图（如有，可多选）</span>
                <small class="up-sub">点击选择、直接拖拽，或 Ctrl+V 粘贴截图（保留原字节 + 自动算 SHA-256）</small>
                <input class="sr-file-input" type="file" multiple @change="addEvidenceFiles('identity', $event)">
              </label>
              <ul class="file-list" v-if="evidenceFiles.identity.length">
                <li v-for="(file, j) in evidenceFiles.identity" :key="j">
                  <div class="file-meta-row">
                    <img v-if="fileThumbUrl(file)" :src="fileThumbUrl(file)" :alt="file.name" class="file-thumb">
                    <span>{{ file.name }} <small>({{ (file.size / 1024).toFixed(1) }} KB · 原字节封存 + SHA-256)</small></span>
                  </div>
                  <button type="button" @click="evidenceFiles.identity.splice(j, 1)">移除</button>
                </li>
              </ul>
            </div>

            <!-- 分步底部导航 -->
            <div class="ev-step-foot">
              <label class="ev-done-check">
                <input type="checkbox" v-model="collected[currentEvStep.id]" :disabled="exporting">
                <span>我已准备好这项材料</span>
              </label>
              <div class="ev-nav-btns">
                <button v-if="evStepIdx > 0" type="button" class="ev-prev-btn" @click="evStepIdx -= 1">
                  <ArrowLeft :size="15"/>上一步
                </button>
                <button
                  v-if="evStepIdx < evidenceSteps.length - 1"
                  type="button"
                  class="tool-primary ev-next-btn"
                  @click="goNextEvidenceStep"
                >
                  标记已备齐，进入下一步 <ArrowRight :size="15"/>
                </button>
                <button
                  v-else
                  type="button"
                  class="tool-primary ev-next-btn"
                  @click="collected[currentEvStep.id] = true"
                >
                  <CheckCircle2 :size="15"/>全部清单已过完（可在右侧导出）
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 右侧实时取证汇总、导出按钮与时间线 -->
        <aside class="s3-right">
          <div class="summary-card">
            <div class="sum-head"><FileText :size="17"/><strong>报案材料实时汇总</strong></div>
            <p class="incident-stats">清单 {{ collectedCount }}/{{ evidenceSteps.length }} 项 · 事件 {{ used.length }} 条 · 涉及金额合计 {{ invalidTotal ? '金额过大' : formatCents(total) }} 元 · 附件 {{ attachments.length }} 个（{{ (bytes / 1024 / 1024).toFixed(2) }} MB / 32 MB）</p>
            <div class="cap-bar"><span :style="{ width: capacityPct + '%' }"></span></div>
            <div class="summary-actions">
              <button type="button" class="tool-primary export-btn" :disabled="!canExport" @click="exportNotes">
                <Download :size="16"/>导出材料包
              </button>
              <button type="button" class="preview-btn" :disabled="!canExport || previewBusy" @click="openReportPreview">
                <Eye :size="16"/>{{ previewBusy ? '正在生成预览…' : '预览 / 打印报案单' }}
              </button>
            </div>
            <ul class="pack-contents">
              <li><code>报案材料总览.html</code>（含涉案线索表，支持站内打印 / 另存 PDF）</li>
              <li><code>证据指纹校验-SHA256.txt</code>（证明原始附件未被篡改）</li>
              <li><code>事件经过.txt</code> / <code>应急处置记录.txt</code> / <code>证据清单.txt</code></li>
              <li><code>凭证/</code>（保留原始字节，不压缩不改图）</li>
            </ul>
          </div>

          <section v-if="ordered.length" class="timeline">
            <h3>事件时间线预览</h3>
            <ol>
              <li v-for="entry in ordered" :key="entry.id">
                <div class="tl-head">
                  <strong>{{ entry.time.replace('T', ' ') || '时间待补充' }}</strong>
                  <span v-if="amountCents(entry.amount) !== null && !Number.isNaN(amountCents(entry.amount))" class="tl-amt">
                    {{ formatCents(amountCents(entry.amount)!) }} 元
                  </span>
                </div>
                <p>{{ entry.what.trim() || '经过待补充' }}</p>
              </li>
            </ol>
          </section>
        </aside>
      </div>
    </section>

    <p v-if="status" role="status" class="tool-status-bar">{{ status }}</p>

    <!-- 报案材料总览站内预览 / 打印弹窗 -->
    <div v-if="previewOpen" class="preview-modal" role="dialog" aria-modal="true" aria-label="报案材料总览预览" @click.self="previewOpen = false">
      <div class="pm-card">
        <div class="pm-head">
          <div>
            <strong>报案材料总览（实时预览 · 本机离线生成）</strong>
            <small>可直接点击右侧「打印 / 另存 PDF」带去派出所，或下载含原始附件的 ZIP 材料包</small>
          </div>
          <div class="pm-actions">
            <button type="button" class="tool-primary pm-btn" @click="printReport">
              <Printer :size="14"/>打印 / 另存 PDF
            </button>
            <button type="button" class="pm-btn" :disabled="!canExport" @click="exportNotes">
              <Download :size="14"/>下载 ZIP 材料包
            </button>
            <button type="button" class="pm-close" aria-label="关闭预览" @click="previewOpen = false">
              <X :size="16"/>
            </button>
          </div>
        </div>
        <iframe ref="previewFrame" class="pm-frame" title="报案材料总览" :srcdoc="previewHtml"></iframe>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tool-head.compact { margin-bottom:12px; padding-bottom:10px; align-items:center; }
.head-right { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.reset-all-btn { display:inline-flex; align-items:center; gap:4px; padding:4px 10px; border-radius:999px; background:#fff; border:1px solid #cddbe0; color:#506a76; font-size:14px; font-weight:600; }
.reset-all-btn:hover { background:#fbeee9; border-color:#dfa994; color:#862d13; }
.draft-banner { display:flex; align-items:center; justify-content:space-between; gap:10px; margin:0 0 12px; padding:8px 12px; border-radius:9px; background:#eaf4f7; border:1px solid #bfd7df; color:#1f4858; font-size:14.5px; }
.mini-dismiss { flex:none; padding:2px 9px; border-radius:6px; background:#fff; border:1px solid #b5ced6; color:#1e4a5b; font-size:13px; font-weight:600; }

.urgent { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding:11px 14px; border-radius:11px; background:#fbeae5; border:1px solid #e0a795; color:#772912; margin:0 0 14px; }
.urgent-main { display:flex; align-items:flex-start; gap:9px; flex:1; min-width:240px; }
.urgent-main svg { flex:none; margin-top:2px; color:#b33b1d; }
.urgent-main p { margin:0; font-size:15.5px; line-height:1.5; }
.urgent-chips { display:flex; flex-wrap:wrap; gap:6px; }
.hot-pill { display:inline-flex; align-items:center; gap:5px; padding:5px 10px; border-radius:999px; background:#fff; border:1px solid #d99c88; color:#862b12; font-size:14.5px; font-weight:700; }
.hot-pill:hover { background:#fff5f2; }
.hot-pill span { font-size:13px; color:#1f5e3e; }

.incident-stages { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin:0 0 16px; padding:5px; border-radius:11px; background:#edf3f5; border:1px solid #d4e0e4; }
.incident-stages button { display:flex; align-items:center; justify-content:center; text-align:center; height:auto; padding:9px 8px; border:0; border-radius:8px; background:transparent; color:#31505e; font-size:15.5px; font-weight:600; }
.incident-stages button:hover { background:#ffffff9e; }
.incident-stages [aria-current] { background:#234a5a; color:#fff; box-shadow:0 2px 8px #18364226; }

.stage-box { display:grid; gap:14px; }
.sit-fieldset { border:0; padding:0; margin:0; display:grid; gap:10px; }
.sit-fieldset legend { font-size:16.5px; font-weight:700; color:#1d3e4b; margin-bottom:2px; }
.sit-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.sit-card { display:flex; align-items:flex-start; gap:10px; margin:0; padding:11px 12px; border-radius:11px; background:#f8fbfb; border:1.5px solid #d4e0e4; cursor:pointer; transition:all .15s; }
.sit-card:hover { border-color:#8cb0bc; background:#f2f8f9; }
.sit-card.checked { border-color:#234a5a; background:#ebf4f6; }
.sit-card.checked.tone-high { border-color:#b54428; background:#fef4f0; }
.sit-card input { flex:none; margin-top:4px; }
.sit-body { display:grid; gap:3px; min-width:0; flex:1; }
.sit-top { display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; }
.sit-name { font-size:16px; font-weight:700; color:#1c3844; }
.sit-tag { font-size:13px; font-weight:600; padding:1px 7px; border-radius:999px; background:#e5eef1; color:#3f5b68; }
.tone-high .sit-tag { background:#f8dfd7; color:#8d3116; }
.tone-mid .sit-tag { background:#f7ebd0; color:#77510e; }
.sit-body small { font-size:14px; color:#556e7a; line-height:1.45; }

.org-picker { padding:13px 14px; border-radius:11px; background:#f7fafa; border:1px solid #d5e2e6; display:grid; gap:9px; }
.org-picker-head { display:grid; gap:2px; }
.org-picker-head strong { display:inline-flex; align-items:center; gap:6px; font-size:15.5px; color:#1d3f4d; }
.org-picker-head small { font-size:14px; color:#5a727e; }
.org-chips { display:flex; flex-wrap:wrap; gap:6px; }
.org-chip { display:inline-flex; align-items:center; gap:5px; padding:6px 13px; border-radius:980px; font-size:14.5px; background:#fff; border:1px solid rgba(0,0,0,0.12); color:#1d1d1f; transition:none; }
.org-chip:hover { border-color:#0071e3; color:#0071e3; background:#f0f7ff !important; }
.org-chip.active, .org-chip.active:hover, .org-chip.active:focus { background:#0071e3 !important; border-color:#0071e3 !important; color:#fff !important; }
.org-search-wrap { position:relative; }
.org-search { display:flex; align-items:center; gap:7px; padding:6px 10px; border-radius:8px; background:#fff; border:1px solid #c8d7dc; margin:0; }
.org-search input { border:0; outline:0; width:100%; background:none; font-size:15px; padding:0; }
.org-suggest { margin-top:6px; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
.org-suggest button { display:flex; align-items:center; justify-content:space-between; gap:6px; padding:6px 10px; border-radius:8px; background:#fff; border:1px solid #d0dde2; font-size:14.5px; color:#1f414f; }
.org-suggest code { font-family:ui-monospace,Consolas,monospace; color:#1d583a; font-weight:700; }
.selected-orgs { display:flex; flex-wrap:wrap; align-items:center; gap:6px; padding-top:6px; border-top:1px dashed #cddde2; }
.so-label { font-size:14px; font-weight:600; color:#486370; }
.so-pill { display:inline-flex; align-items:center; gap:5px; padding:3px 9px; border-radius:999px; background:#e4f2eb; border:1px solid #a8d2bb; color:#184f33; font-size:14px; font-weight:600; }
.so-pill code { font-family:ui-monospace,Consolas,monospace; font-size:13px; color:#164a2f; }
.so-pill:hover { background:#fbece6; border-color:#dfa994; color:#7e2c14; }

.stage-foot { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; }
.next-btn { padding:9px 22px; font-size:16px; font-weight:600; }
.hint { margin:0; font-size:15px; color:#546d79; line-height:1.5; }

/* Stage 2 */
.stage2-grid { display:grid; grid-template-columns:minmax(0,1.1fr) minmax(380px,0.9fr); gap:18px; align-items:start; }
.s2-left { display:grid; gap:12px; min-width:0; }
.s2-right { position:sticky; top:12px; display:grid; gap:12px; min-width:0; }
.progress-card { padding:11px 13px; border-radius:10px; background:#f4f8f9; border:1px solid #d3e0e4; display:grid; gap:6px; }
.prog-row { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
.task-progress { margin:0; font-size:15.5px; font-weight:700; color:#1e4250; }
.urg-badge { font-size:13px; font-weight:700; padding:2px 8px; border-radius:999px; background:#fbe6df; color:#8f2f15; }
progress { width:100%; height:8px; accent-color:#234a5a; }

.task-cards { list-style:none; margin:0; padding:0; display:grid; gap:14px; }
.task-card { padding:18px 20px; border-radius:18px; background:#ffffff; border:0; box-shadow:0 2px 12px rgba(0,0,0,0.04); display:grid; gap:9px; }
.task-card.is-urgent { background:#ffffff; box-shadow:inset 4px 0 0 #ff3b30, 0 2px 12px rgba(0,0,0,0.04); }
.task-card.is-done { opacity:.76; background:#f7fbf8; box-shadow:inset 4px 0 0 #248a3d, 0 2px 10px rgba(0,0,0,0.03); }
.task-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.phase { font-size:14px; font-weight:600; padding:3px 10px; border-radius:980px; }
.ph-urg { background:#ff3b30; color:#fff; }
.ph-follow { background:rgba(0,113,227,0.10); color:#0071e3; }
.done-tag { display:inline-flex; align-items:center; gap:4px; font-size:14px; font-weight:600; color:#15622c; }
.task-check { display:flex; align-items:flex-start; gap:10px; margin:0; font-size:18px; font-weight:600; color:#1d1d1f; cursor:pointer; line-height:1.4; }
.task-check input { flex:none; margin-top:5px; width:17px; height:17px; }
.task-rem { padding-left:27px; font-size:16px; color:#515154; line-height:1.6; }
.how-fold { margin-left:27px; font-size:16px; }
.how-fold summary { display:inline-flex; align-items:center; gap:5px; padding:6px 14px; border-radius:980px; background:rgba(0,113,227,0.09); border:0; color:#0071e3; font-weight:600; cursor:pointer; font-size:15.5px; transition:background .15s ease; }
.how-fold summary:hover { background:rgba(0,113,227,0.16); }
.how-body { margin-top:12px; padding:16px 18px; border-radius:14px; background:#f5f5f7; border:0; display:grid; gap:12px; font-size:16.5px; line-height:1.75; color:#1d1d1f; }
.how-steps { margin:0; padding-left:22px; display:grid; gap:9px; color:#1d1d1f; font-size:16.5px; line-height:1.75; }
.how-meta { display:grid; gap:6px; padding:11px 14px; border-radius:11px; background:#ffffff; font-size:16px; line-height:1.65; color:#424245; }
.how-meta p { margin:0; }
.how-meta strong { color:#1d1d1f; }
.how-body p { margin:0; }
.avoid-line { padding:10px 14px; border-radius:11px; background:#fff2f2; color:#b91c1c; font-size:16px; line-height:1.65; }
.avoid-line strong { color:#991b1b; }
.tool-sources { font-size:14.5px; color:#6e6e73; }
.sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }

.empty-stage { display:flex; align-items:center; gap:9px; padding:18px; border-radius:14px; background:#f5f5f7; border:0; color:#515154; }
.empty-stage p { margin:0; font-size:16px; }
.stage-nav-btns { display:flex; flex-wrap:wrap; gap:10px; }

.cmd-card { padding:18px; border-radius:18px; background:#f5f5f7; border:0; display:grid; gap:12px; }
.cmd-head { display:flex; align-items:center; gap:7px; font-size:17.5px; font-weight:600; color:#1d1d1f; }
.cmd-head svg { color:#0071e3; }
.hotline-list { display:grid; gap:9px; }
.hotline-item { padding:11px 13px; border-radius:13px; background:#ffffff; border:0; box-shadow:0 1px 4px rgba(0,0,0,0.04); display:grid; gap:5px; }
.hl-top { display:flex; align-items:center; justify-content:space-between; gap:6px; }
.hl-top b { font-size:16px; color:#1d1d1f; }
.hl-copy { display:inline-flex; align-items:center; gap:4px; padding:4px 10px; border-radius:980px; background:#eefbf1; border:0; color:#15622c; font-size:15px; font-weight:600; }
.hotline-item p { margin:0; display:flex; align-items:flex-start; gap:5px; font-size:14.5px; line-height:1.5; color:#515154; }
.hotline-item p svg { flex:none; margin-top:2px; }
.cmd-empty { margin:0; font-size:15.5px; line-height:1.6; color:#6e6e73; }

.script-tabs { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:4px; padding:4px; border-radius:12px; background:#e8e8ed; }
.script-tabs button { padding:7px 8px; border:0; border-radius:9px; background:transparent; color:#515154; font-size:15px; font-weight:500; }
.script-tabs button[aria-selected=true] { background:#ffffff; color:#1d1d1f; font-weight:600; box-shadow:0 2px 6px rgba(0,0,0,0.08); }

.call-script { margin:0; padding:16px 18px; border-radius:14px; background:#ffffff; border:0; box-shadow:0 1px 6px rgba(0,0,0,0.04); font-family:inherit; font-size:16.5px; line-height:1.8; white-space:pre-wrap; color:#1d1d1f; }
.copy-script-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:10px 14px; border-radius:980px; background:#0071e3 !important; border:0 !important; color:#ffffff !important; font-size:16px; font-weight:600; }
.copy-script-btn:hover { background:#0077ed !important; }

/* Stage 3 */
.stage3-grid { display:grid; grid-template-columns:minmax(0,1.25fr) minmax(330px,0.75fr); gap:18px; align-items:start; }
.s3-left { display:grid; gap:14px; min-width:0; }
.s3-right { position:sticky; top:12px; display:grid; gap:14px; min-width:0; }

.ev-stepper { padding:16px 18px; border-radius:18px; background:#f5f5f7; border:0; display:grid; gap:12px; }
.ev-stepper-head { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
.ev-stepper-head h3 { margin:0; display:inline-flex; align-items:center; gap:7px; font-size:17px; font-weight:600; color:#1d1d1f; }
.ev-stepper-head h3 svg { color:#0071e3; }
.ev-prog-badge { padding:4px 12px; border-radius:980px; background:#eefbf1; color:#15622c; font-size:14px; font-weight:600; }
.ev-step-pills { display:flex; flex-wrap:wrap; gap:8px; }
.ev-pill { display:inline-flex; align-items:center; gap:7px; padding:8px 14px; border-radius:980px; background:#ffffff; border:1px solid rgba(0,0,0,0.08); color:#424245; font-size:14.5px; font-weight:500; transition:all .15s ease; }
.ev-pill:hover { border-color:#0071e3; color:#0071e3; background:#f0f7ff !important; }
.ev-pill.done { background:#eefbf1 !important; border-color:rgba(36,138,61,0.28) !important; color:#15622c !important; }
.ev-pill.done:hover { background:#dff6e6 !important; color:#15622c !important; }
.ev-pill.active, .ev-pill.active:hover, .ev-pill.active:focus-visible { background:#0071e3 !important; border-color:#0071e3 !important; color:#ffffff !important; font-weight:600; box-shadow:0 3px 10px rgba(0,113,227,0.25); }
.ev-pill-num { width:22px; height:22px; border-radius:50%; display:inline-grid; place-items:center; background:rgba(0,0,0,0.07); font-size:13px; font-weight:700; flex:none; }
.ev-pill.done .ev-pill-num { background:#248a3d; color:#ffffff; }
.ev-pill.active .ev-pill-num { background:rgba(255,255,255,0.22); color:#ffffff; }
.ev-pill-cnt { padding:1px 7px; border-radius:980px; background:rgba(0,0,0,0.07); font-size:13px; font-weight:600; }
.ev-pill.active .ev-pill-cnt { background:rgba(255,255,255,0.22); color:#ffffff; }
.paste-toast { margin:0; padding:8px 12px; border-radius:10px; background:#eefbf1; color:#15622c; font-size:14.5px; font-weight:600; }

.ev-step-card { padding:20px 22px; border-radius:20px; background:#ffffff; border:1px solid rgba(0,0,0,0.07); box-shadow:0 2px 12px rgba(0,0,0,0.04); display:grid; gap:16px; }
.ev-card-head { display:grid; gap:6px; }
.ev-head-row { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
.ev-step-tag { padding:3px 11px; border-radius:980px; background:rgba(0,113,227,0.10); color:#0071e3; font-size:13.5px; font-weight:600; }
.ev-paste-hint { font-size:13.5px; color:#6e6e73; }
.ev-card-head h4 { margin:0; font-size:19px; font-weight:700; color:#1d1d1f; line-height:1.35; }
.ev-guide-box { padding:13px 16px; border-radius:14px; background:#f5f5f7; display:grid; gap:6px; }
.ev-guide-main { margin:0; font-size:15.5px; line-height:1.65; color:#1d1d1f; }
.ev-guide-tip { margin:0; font-size:14.5px; line-height:1.55; color:#6e6e73; }
.ev-pane { display:grid; gap:14px; }

.quick-parse-box { padding:12px 14px; border-radius:14px; background:#f5f5f7; border:1px dashed rgba(0,113,227,0.28); }
.quick-parse-box summary { display:inline-flex; align-items:center; gap:6px; font-size:14.5px; font-weight:600; color:#0071e3; cursor:pointer; }
.qp-body { margin-top:10px; display:grid; gap:9px; }
.qp-body textarea { width:100%; padding:10px 12px; border-radius:11px; border:1px solid rgba(0,0,0,0.14); font-size:15px; background:#ffffff; color:#1d1d1f; }
.qp-foot { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.qp-tip { font-size:14px; color:#15622c; font-weight:600; }

.time-label-row { display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; }
.time-quick-btns { display:inline-flex; gap:5px; }
.time-quick-btns button { padding:2px 8px; border-radius:980px; background:rgba(0,113,227,0.09); border:0; color:#0071e3; font-size:13px; font-weight:600; }
.time-quick-btns button:hover { background:rgba(0,113,227,0.18); }

.tpl-chip.tpl-auto { background:#0071e3 !important; color:#ffffff !important; }
.tpl-chip.tpl-auto:hover { background:#0077ed !important; }

.file-meta-row { display:flex; align-items:center; gap:10px; min-width:0; }
.file-thumb { width:40px; height:40px; border-radius:8px; object-fit:cover; border:1px solid rgba(0,0,0,0.08); flex:none; }

.leak-group { display:grid; gap:8px; }
.leak-label { font-size:15px; font-weight:600; color:#1d1d1f; }
.leak-chips { display:flex; flex-wrap:wrap; gap:8px; }

.ev-step-foot { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; padding-top:14px; border-top:1px solid rgba(0,0,0,0.07); }
.ev-done-check { display:inline-flex; align-items:center; gap:8px; margin:0; font-size:15.5px; font-weight:600; color:#1d1d1f; cursor:pointer; }
.ev-done-check input { width:18px; height:18px; margin:0; }
.ev-nav-btns { display:flex; flex-wrap:wrap; gap:10px; align-items:center; }
.ev-prev-btn { display:inline-flex; align-items:center; gap:5px; padding:9px 16px; border-radius:980px; background:#f5f5f7; border:0; color:#1d1d1f; font-size:15px; font-weight:600; }
.ev-prev-btn:hover { background:#e8e8ed; }
.ev-next-btn { display:inline-flex; align-items:center; gap:6px; padding:10px 18px; border-radius:980px; font-size:15.5px; font-weight:600; }

.tpl-bar { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.tpl-label { display:inline-flex; align-items:center; gap:5px; font-size:14.5px; font-weight:600; color:#515154; }
.tpl-chip { padding:5px 12px; border-radius:980px; background:rgba(0,113,227,0.09); border:0; color:#0071e3; font-size:14px; font-weight:600; }
.tpl-chip:hover { background:rgba(0,113,227,0.16); }

.alert-bar { display:flex; align-items:flex-start; gap:7px; margin:0; padding:10px 13px; border-radius:12px; background:#fff2f2; border:0; color:#b91c1c; font-size:15px; line-height:1.55; }
.alert-bar.warn { background:#fff8eb; color:#9a5b00; }
.alert-bar svg { flex:none; margin-top:3px; }

.entry-fields { border:0; padding:0; margin:0; display:grid; gap:12px; }
.record { padding:15px 16px; border-radius:14px; background:#f8f9fb; border:1px solid rgba(0,0,0,0.07); display:grid; gap:11px; }
.record-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.record-head h4 { margin:0; font-size:16.5px; color:#1d1d1f; }
.rm-btn { display:inline-flex; align-items:center; gap:4px; padding:4px 10px; font-size:14px; border-radius:980px; color:#b91c1c; background:#fff2f2; border:0; }
.two-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.two-fields label,.two-fields .field-group,.full-field { display:grid; gap:6px; margin:0; font-size:15px; font-weight:600; color:#1d1d1f; }
.time-label-row label { display:inline; gap:0; }
.two-fields input,.full-field input,.full-field textarea { width:100%; padding:10px 12px; border-radius:11px; border:1px solid rgba(0,0,0,0.14); font-size:15.5px; background:#ffffff; color:#1d1d1f; line-height:1.55; }
.upload-inline { position:relative; overflow:hidden; display:grid; justify-items:center; text-align:center; gap:5px; margin:0; padding:18px 16px; border-radius:14px; background:#f5f5f7; border:1.5px dashed rgba(0,113,227,0.35); color:#0071e3; cursor:pointer; transition:all .16s ease; }
.upload-inline:hover, .upload-inline.dragging { background:rgba(0,113,227,0.06); border-color:#0071e3; }
.up-ico { color:#0071e3; }
.up-title { font-size:15.5px; font-weight:600; color:#0071e3; }
.up-sub { font-size:14px; font-weight:400; color:#6e6e73; }
.mini-tip { font-size:14.5px; color:#9a5b00; }
.file-list { list-style:none; margin:0; padding:0; display:grid; gap:6px; }
.file-list li { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 12px; border-radius:10px; background:#ffffff; border:1px solid rgba(0,0,0,0.08); font-size:14.5px; color:#1d1d1f; }
.file-list small { color:#6e6e73; }
.file-list button { padding:4px 10px; font-size:13.5px; border-radius:980px; background:#fff2f2; color:#b91c1c; border:0; }

.tool-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.add-btn,.export-btn,.preview-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:10px 16px; font-size:15.5px; font-weight:600; border-radius:980px; }
.add-btn { background:#f5f5f7; border:0; color:#1d1d1f; }
.add-btn:hover { background:#e8e8ed; }
.preview-btn { background:#ffffff; border:1px solid rgba(0,0,0,0.12); color:#1d1d1f; }
.preview-btn:hover:not(:disabled) { background:#f5f5f7; }
.preview-btn:disabled { opacity:.55; cursor:not-allowed; }

.summary-card { padding:18px; border-radius:18px; background:#f5f5f7; border:0; display:grid; gap:12px; }
.sum-head { display:flex; align-items:center; gap:7px; font-size:17px; font-weight:600; color:#1d1d1f; }
.sum-head svg { color:#0071e3; }
.incident-stats { margin:0; font-size:15px; font-weight:600; color:#424245; line-height:1.6; }
.cap-bar { height:7px; border-radius:999px; background:#e2e2e7; overflow:hidden; }
.cap-bar span { display:block; height:100%; background:#0071e3; transition:width .2s; }
.summary-actions { display:grid; gap:8px; }
.pack-contents { margin:0; padding-left:18px; display:grid; gap:5px; font-size:14.5px; color:#515154; line-height:1.55; }
.pack-contents code { font-size:13.5px; color:#1d1d1f; }

.timeline { padding:16px 18px; border-radius:18px; background:#ffffff; border:1px solid rgba(0,0,0,0.07); display:grid; gap:10px; }
.timeline h3 { margin:0; font-size:16.5px; color:#1d1d1f; }
.timeline ol { margin:0; padding-left:20px; display:grid; gap:9px; }
.tl-head { display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; font-size:15px; color:#1d1d1f; }
.tl-amt { padding:2px 9px; border-radius:999px; background:#fff2f2; color:#b91c1c; font-weight:700; font-size:13.5px; }
.timeline p { margin:3px 0 0; font-size:15px; color:#515154; line-height:1.55; white-space:pre-wrap; word-break:break-word; }

.privacy-bridge { padding:12px; border-radius:11px; background:#eef6f3; border:1px solid #c0dccb; display:grid; gap:8px; }
.privacy-bridge p { margin:0; font-size:14px; color:#28553e; line-height:1.5; }
.bridge-btn { display:flex; align-items:center; justify-content:space-between; gap:6px; padding:7px 10px; border-radius:8px; background:#fff; border:1px solid #9cc7ae; color:#1a5236; font-size:14.5px; font-weight:600; }
.bridge-btn:hover { background:#e2f2e9; }

.tool-status-bar { margin:12px 0 0; padding:9px 12px; border-radius:9px; background:#eaf6ef; border:1px solid #b6d8c5; color:#1c5638; font-size:15px; font-weight:600; }

/* 报案总览站内预览弹窗 */
.preview-modal { position:fixed; inset:0; z-index:999; background:rgba(15, 28, 35, 0.72); display:grid; place-items:center; padding:20px; }
.pm-card { width:100%; max-width:960px; height:88vh; background:#fff; border-radius:12px; overflow:hidden; display:grid; grid-template-rows:auto minmax(0,1fr); box-shadow:0 20px 60px rgba(0,0,0,0.38); }
.pm-head { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; padding:11px 15px; background:#f2f7f8; border-bottom:1px solid #d4e0e4; }
.pm-head strong { display:block; font-size:16px; color:#193946; }
.pm-head small { font-size:14px; color:#546d7a; }
.pm-actions { display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
.pm-btn { display:inline-flex; align-items:center; gap:5px; padding:6px 12px; border-radius:7px; font-size:14.5px; font-weight:600; }
.pm-close { padding:5px; border-radius:7px; background:#fff; border:1px solid #c5d6dc; color:#486370; }
.pm-frame { width:100%; height:100%; border:0; background:#fff; }

@media(max-width:960px) {
  .stage2-grid,.stage3-grid { grid-template-columns:1fr; }
  .s2-right,.s3-right { position:static; }
}
@media(max-width:620px) {
  .sit-grid,.two-fields,.org-suggest { grid-template-columns:1fr; }
}
</style>
