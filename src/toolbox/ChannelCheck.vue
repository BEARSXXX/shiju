<script setup lang="ts">
import { computed, onActivated, ref } from 'vue'
import {
  ArrowRight, Building2, Check, CheckCircle2, ClipboardPaste, Copy, CreditCard, Globe,
  Info, LifeBuoy, LockKeyhole, PhoneCall, Search, ShieldAlert, ShieldCheck, Smartphone,
  Sparkles, Trash2
} from 'lucide-vue-next'
import { api } from '@runtime'
import {
  checkApp, checkNumber, checkSiteOrEmail, contacts, extractCluesFromText, findContact,
  findContactByNumber, findContactBySite, type Finding, type OrgCategory
} from './channelBook'
import { cardInfo, checkMaterial } from './materialRules'
import { appHandoff, channelCluesHandoff, siteHandoff } from './handoff'
import { sanitizeForCloud } from './textSanitizer'

interface Risk { title: string; level: '高' | '中' | '低'; evidence: string; advice: string }
interface Analysis { risks: Risk[]; summary: string }
interface UnifiedItem {
  severity: 'high' | 'mid' | 'ok' | 'info'
  badge: string
  category: string
  title: string
  detail: string
  advice?: string
  evidence?: string
}

const emit = defineEmits<{ 'open-tool': [id: string] }>()

const SEV_ORDER: Record<UnifiedItem['severity'], number> = { high: 0, mid: 1, ok: 2, info: 3 }
const ORG_CATEGORIES: ('全部' | OrgCategory)[] = ['全部', '银行与保险', '支付与电商', '快递物流', '出行与航空', '运营商与科技', '政务与反诈']

// 统一线索输入（联系渠道 + 转账收款一次录入、一次交叉对账）
const rawPaste = ref('')
const pasteOpen = ref(false)
const pasteFeedback = ref('')

const claimed = ref('')
const number = ref('')
const app = ref('')
const site = ref('')
const payee = ref('')
const account = ref('')
const bank = ref('')

const checked = ref(false)
const copiedNumber = ref('')

// 第二层：可选联网 AI 补充研判（与本地硬规则并存，绝不覆盖本地结果）
const aiBusy = ref(false)
const aiStatus = ref('')
const aiResult = ref<Analysis | null>(null)
let requestId = 0

// 官方渠道速查表筛选
const dirQuery = ref('')
const dirCategory = ref<'全部' | OrgCategory>('全部')

const hasInput = computed(() => Boolean(
  claimed.value.trim() || number.value.trim() || app.value.trim() ||
  site.value.trim() || payee.value.trim() || account.value.trim() || bank.value.trim()
))

// 实时卡号 BIN 码与 Luhn 算法解析（输入即出，零延迟、零幻觉）
const liveCard = computed(() => {
  const raw = account.value.normalize('NFKC').trim()
  if (!raw) return null
  const digits = raw.replace(/[\s\-\u200B-\u200D\uFEFF]/g, '')
  if (digits.length < 13) return null
  return cardInfo(raw)
})

// 识别对方自称/号码/网址对应的官方正牌档案（用于右侧亮出官方唯一核实渠道卡）
const officialMatch = computed(() => {
  return findContact(claimed.value)
    ?? findContactByNumber(number.value)
    ?? findContactBySite(site.value, claimed.value)
})

function mapFinding(f: Finding, fallbackCat: string): UnifiedItem {
  const severity: UnifiedItem['severity'] =
    f.level === '高' ? 'high' : f.level === '中' ? 'mid' : f.level === '官方' ? 'ok' : 'info'
  const badge = f.level === '官方' ? '官方' : `${f.level}风险`
  return {
    severity,
    badge,
    category: f.category || fallbackCat,
    title: f.title,
    detail: f.detail,
    advice: f.advice,
    evidence: f.evidence,
  }
}

// 统一交叉核验引擎（号码 × 软件 × 官网/邮箱 × 收款户名/BIN/Luhn）
const findings = computed<UnifiedItem[]>(() => {
  if (!checked.value) return []
  const list: UnifiedItem[] = []

  const numRes = checkNumber(number.value, claimed.value)
  if (numRes) list.push(mapFinding(numRes, '号码规则'))

  for (const item of checkApp(app.value)) {
    list.push(mapFinding(item, '高危软件'))
  }

  const siteRes = checkSiteOrEmail(site.value, claimed.value)
  if (siteRes) list.push(mapFinding(siteRes, '网址与邮箱'))

  if (payee.value.trim() || account.value.trim() || bank.value.trim()) {
    const payChecks = checkMaterial({
      claimed: claimed.value,
      payee: payee.value,
      account: account.value,
      bank: bank.value,
      phone: '',
    })
    for (const c of payChecks) {
      list.push({
        severity: c.level === 'bad' ? 'high' : c.level === 'ok' ? 'ok' : 'info',
        badge: c.level === 'bad' ? '硬性矛盾' : c.level === 'ok' ? 'BIN 核验' : '提示',
        category: '收款与 BIN 码',
        title: c.title,
        detail: c.detail,
      })
    }
  }

  return list.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity])
})

const highCount = computed(() => findings.value.filter(f => f.severity === 'high').length)
const midCount = computed(() => findings.value.filter(f => f.severity === 'mid').length)
const verdictState = computed<'high' | 'mid' | 'ok'>(() =>
  highCount.value > 0 ? 'high' : midCount.value > 0 ? 'mid' : 'ok'
)

const categoryCounts = computed(() => {
  const counts: Record<string, number> = { 全部: contacts.length }
  for (const c of contacts) counts[c.category] = (counts[c.category] ?? 0) + 1
  return counts
})

const filteredContacts = computed(() => {
  const q = dirQuery.value.normalize('NFKC').trim().toLowerCase()
  return contacts.filter(c => {
    if (dirCategory.value !== '全部' && c.category !== dirCategory.value) return false
    if (!q) return true
    return c.name.toLowerCase().includes(q)
      || c.number.includes(q)
      || Boolean(c.altNumbers?.some(n => n.includes(q)))
      || c.aliases.some(a => a.toLowerCase().includes(q))
      || c.domains.some(d => d.toLowerCase().includes(q))
  })
})

function resetAi() {
  requestId++
  aiBusy.value = false
  aiStatus.value = ''
  aiResult.value = null
}

function edited() {
  checked.value = false
  pasteFeedback.value = ''
  resetAi()
}

function check() {
  resetAi()
  checked.value = true
}

function runLocalExtract() {
  const parsed = extractCluesFromText(rawPaste.value)
  if (!parsed.hitCount) {
    pasteFeedback.value = '未从这段文字里识别出号码、域名、软件或银行卡号，可在下方手动填写。'
    return
  }
  claimed.value = parsed.claimed
  number.value = parsed.number
  app.value = parsed.app
  site.value = parsed.site
  payee.value = parsed.payee
  account.value = parsed.account
  bank.value = parsed.bank
  pasteFeedback.value = `本机已提取 ${parsed.hitCount} 项结构化线索并自动完成交叉核验。`
  check()
}

function clearAll() {
  rawPaste.value = ''
  pasteFeedback.value = ''
  claimed.value = ''
  number.value = ''
  app.value = ''
  site.value = ''
  payee.value = ''
  account.value = ''
  bank.value = ''
  edited()
}

async function copyHotline(num: string) {
  try {
    await navigator.clipboard.writeText(num)
    copiedNumber.value = num
    window.setTimeout(() => { if (copiedNumber.value === num) copiedNumber.value = '' }, 1800)
  } catch { /* ignore clipboard errors in restricted contexts */ }
}

// 联网前自动脱敏手机号与银行卡中间位，确保隐私不离端
function maskNumber(raw: string): string {
  const trimmed = raw.trim()
  const digits = trimmed.replace(/\D/g, '')
  if (digits.length === 11 && /^1\d{10}$/.test(digits)) {
    return `${digits.slice(0, 3)}****${digits.slice(-4)}`
  }
  return trimmed
}
function maskCard(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.length >= 13) {
    return `${digits.slice(0, 6)}****${digits.slice(-4)}`
  }
  return raw.trim()
}

async function askModel() {
  if (aiBusy.value || !hasInput.value) return
  if (!checked.value) checked.value = true
  const current = ++requestId
  aiBusy.value = true
  aiResult.value = null
  aiStatus.value = '正在脱敏后联网进行深度研判，通常需要数秒…'

  const ruleLines: string[] = []
  if (site.value.trim()) ruleLines.push(`对方给出的网址或邮箱：${site.value.trim()}`)
  if (payee.value.trim() || account.value.trim() || bank.value.trim()) {
    const paySummary = [
      payee.value.trim() ? `收款户名「${payee.value.trim().slice(0, 1)}*」` : '',
      account.value.trim() ? `脱敏账号 ${maskCard(account.value)}` : '',
      bank.value.trim() ? `声称开户行「${bank.value.trim()}」` : '',
      liveCard.value?.bank ? `本机 BIN 解析真实发卡行「${liveCard.value.bank}（${liveCard.value.type || ''}）」` : '',
    ].filter(Boolean).join('，')
    if (paySummary) ruleLines.push(`转账收款信息：${paySummary}`)
  }
  if (rawPaste.value.trim()) {
    const cleanPaste = sanitizeForCloud(rawPaste.value.trim()).sanitized.replace(/\s+/g, ' ').slice(0, 480)
    ruleLines.push(`原始消息上下文（已本机脱敏）：${cleanPaste}`)
  }
  const localTitles = findings.value.map(f => f.title).filter(Boolean)
  if (localTitles.length) {
    ruleLines.push(`本机已提示（请勿重复复述这几条，只输出新的套路拆解与语义补充）：${localTitles.join('、')}`)
  }

  try {
    const result = await api<Analysis>('/tools/channel-check', 'POST', {
      claimed: claimed.value.trim() || (officialMatch.value?.name ?? ''),
      number: maskNumber(number.value),
      app: app.value.trim(),
      rule: ruleLines.join('\n').slice(0, 2000),
    }, 60000)
    if (current !== requestId) return
    aiResult.value = result
    aiStatus.value = ''
  } catch (e) {
    if (current === requestId) aiStatus.value = e instanceof Error ? e.message : '联网研判没有完成，本地确定性结果仍有效。'
  } finally {
    if (current === requestId) aiBusy.value = false
  }
}

// 从消息疑点检查或安全预检跳过来时，自动填入线索并做一次本地核验
onActivated(() => {
  if (channelCluesHandoff.value) {
    const c = channelCluesHandoff.value
    channelCluesHandoff.value = null
    claimed.value = c.claimed || ''
    number.value = c.number || ''
    app.value = c.app || ''
    site.value = c.site || ''
    payee.value = c.payee || ''
    account.value = c.account || ''
    bank.value = c.bank || ''
    check()
    return
  }
  if (appHandoff.value) {
    claimed.value = ''
    number.value = ''
    site.value = ''
    payee.value = ''
    account.value = ''
    bank.value = ''
    app.value = appHandoff.value
    appHandoff.value = ''
    check()
    return
  }
  if (siteHandoff.value) {
    claimed.value = ''
    number.value = ''
    app.value = ''
    payee.value = ''
    account.value = ''
    bank.value = ''
    site.value = siteHandoff.value
    siteHandoff.value = ''
    check()
  }
})
</script>

<template>
  <section class="tool-panel channel-panel">
    <header class="tool-head compact">
      <div>
        <h2>官方渠道核验</h2>
        <p class="tool-head-sub">本机离线交叉比对号码、钓鱼域名/邮箱、远控软件与银行卡 BIN 码发卡行，零幻觉、卡号不离端。</p>
      </div>
      <div class="head-right">
        <span class="tool-privacy-pill"><LockKeyhole :size="14"/>本机确定性引擎 · 卡号与手机号不上传</span>
        <button v-if="hasInput || rawPaste" class="head-btn" @click="clearAll"><Trash2 :size="14"/>清空</button>
      </div>
    </header>

    <!-- 主体：左右双栏单屏工作台 -->
    <div class="ch-studio">
      <!-- 左栏：智能拆解 + 统一线索录入 -->
      <div class="ch-left">
        <!-- 特色功能 1：粘贴整段短信/聊天，本机离线毫秒级自动提取 7 项结构化线索 -->
        <div class="paste-box" :class="{ open: pasteOpen }">
          <div class="paste-head">
            <button type="button" class="paste-toggle" @click="pasteOpen = !pasteOpen">
              <ClipboardPaste :size="15"/>
              <span>懒得逐栏填？粘贴整段短信/聊天，本机一键提取线索</span>
            </button>
          </div>
          <div v-if="pasteOpen" class="paste-body">
            <textarea
              v-model="rawPaste"
              rows="3"
              placeholder="把对方发来的短信、客服话术或转账通知整段粘进来，系统在本机自动拆出机构、号码、网址、软件和卡号…"
            ></textarea>
            <div class="paste-actions">
              <button type="button" class="tool-primary" :disabled="!rawPaste.trim()" @click="runLocalExtract">本机提取并核验</button>
              <span v-if="pasteFeedback" class="paste-tip">{{ pasteFeedback }}</span>
            </div>
          </div>
        </div>

        <!-- 分组 A：联系渠道线索 -->
        <div class="form-card">
          <div class="card-title"><PhoneCall :size="15"/>一、联系渠道与网址线索</div>
          <div class="field-grid">
            <label>
              <span>对方自称</span>
              <input v-model="claimed" @input="edited" maxlength="60" placeholder="例如 工商银行客服、顺丰理赔、民警">
            </label>
            <label>
              <span>来电或短信号码</span>
              <input v-model="number" @input="edited" inputmode="tel" maxlength="40" placeholder="例如 95588、+1 95588 0123、170...">
            </label>
            <label>
              <span>对方让你安装的软件</span>
              <input v-model="app" @input="edited" maxlength="40" placeholder="例如 向日葵、ToDesk、腾讯会议">
            </label>
            <label>
              <span>对方给的网址或邮箱</span>
              <input v-model="site" @input="edited" maxlength="120" placeholder="例如 icbc-verify.cn、service@qq.com">
            </label>
          </div>
        </div>

        <!-- 分组 B：转账收款对账（含实时 BIN 码与 Luhn 解析） -->
        <div class="form-card">
          <div class="card-title"><CreditCard :size="15"/>二、转账收款对账（涉及转账时选填）</div>
          <div class="field-grid">
            <label>
              <span>收款户名</span>
              <input v-model="payee" @input="edited" maxlength="40" placeholder="转账页面显示的收款人姓名">
            </label>
            <label>
              <span>对方说的开户行</span>
              <input v-model="bank" @input="edited" maxlength="40" placeholder="例如 建设银行、工商银行">
            </label>
            <label class="span-2">
              <span>收款账号 / 银行卡号</span>
              <input v-model="account" @input="edited" inputmode="numeric" maxlength="40" placeholder="输入 16～19 位银行卡号，本机实时识别真实发卡行与 Luhn 校验">
            </label>
          </div>

          <!-- 实时 BIN 码识别条：输入卡号即出结果，直观展现确定性引擎优势 -->
          <div v-if="liveCard" class="bin-live" :class="liveCard.luhn ? 'bin-ok' : 'bin-bad'">
            <CheckCircle2 v-if="liveCard.luhn" :size="15"/>
            <ShieldAlert v-else :size="15"/>
            <span v-if="!liveCard.luhn">
              <b>Luhn 校验不通过</b>：这串卡号不符合银行卡校验算法，疑似抄错或编造。
            </span>
            <span v-else-if="liveCard.bank">
              <b>实时 BIN 解析</b>：{{ liveCard.bank }} · {{ liveCard.type || '银行卡' }}（{{ liveCard.network || '银联' }}） · Luhn 校验通过
            </span>
            <span v-else>
              <b>实时卡号识别</b>：{{ liveCard.network ? `${liveCard.network}卡` : '未知卡组织' }}（未收录国内发卡行） · Luhn 校验通过
            </span>
          </div>
        </div>

        <div class="submit-row">
          <button class="tool-primary submit-btn" :disabled="!hasInput" @click="check">核验</button>
          <span class="submit-note">一次完成全部交叉比对 · 全程离线毫秒级出结果</span>
        </div>
      </div>

      <!-- 右栏：固定交叉核验报告 + 官方正牌对照卡 + 可选 AI 深度研判 -->
      <aside class="ch-right" aria-live="polite">
        <div class="report-shell">
          <!-- 未核验空状态：突出本机确定性能力优势 -->
          <div v-if="!checked" class="empty-report">
            <div class="empty-head">
              <ShieldCheck :size="20"/>
              <div>
                <strong>多维度证据交叉对账台</strong>
                <p>填入左侧任意几项线索后点击「核验」，或展开上方文本框粘贴整段短信/聊天自动拆解。</p>
              </div>
            </div>
            <ul class="advantage-list">
              <li><b>零幻觉确定性校验：</b>内置数千条国内银联 BIN 码前缀与 Luhn 算法，一眼拆穿“自称建行却给工行卡”等硬伤。</li>
              <li><b>主域名与邮箱硬核对：</b>直接剥离真实主机名，抓出 `icbc-verify.cn` 高仿钓鱼站与个人免费邮箱冒充。</li>
              <li><b>隐私不离端：</b>银行卡号、户名与手机号默认不上传；如需联网 AI 补充研判，系统先自动脱敏再发送。</li>
            </ul>
          </div>

          <!-- 已核验状态 -->
          <template v-else>
            <!-- 1. 统一风险总评横幅 -->
            <div class="verdict-banner" :class="'v-' + verdictState">
              <ShieldAlert v-if="verdictState !== 'ok'" :size="22"/>
              <ShieldCheck v-else :size="22"/>
              <div>
                <strong v-if="highCount">发现 {{ highCount }} 处高危特征或硬性矛盾</strong>
                <strong v-else-if="midCount">存在 {{ midCount }} 项风险提示，请谨慎核实</strong>
                <strong v-else-if="findings.length">未发现明显矛盾，仍请主动回拨官方核实</strong>
                <strong v-else>仅填了对方身份，请补充号码、软件、网址或收款账号</strong>
                <p v-if="highCount">多项线索与正规官方渠道不符，请立即停止操作、切勿转账或透露验证码。</p>
                <p v-else-if="midCount">号码、域名或软件存在可疑特征，切勿直接回拨或点击对方链接。</p>
                <p v-else>来电显示与邮件发件人均可伪造，涉及钱款请务必通过下方官方入口自行核实。</p>
              </div>
            </div>

            <!-- 2. 官方正牌反查对照卡（只要识别出机构就展示，查完马上知道该打谁） -->
            <div v-if="officialMatch" class="official-card">
              <div class="official-top">
                <span class="official-tag"><Building2 :size="13"/>官方唯一核实渠道对照</span>
                <strong>{{ officialMatch.name }}</strong>
              </div>
              <div class="official-grid">
                <div class="official-item">
                  <small>官方全国热线</small>
                  <div class="hotline-row">
                    <b>{{ officialMatch.number }}</b>
                    <button type="button" class="copy-chip" @click="copyHotline(officialMatch.number)">
                      <Check v-if="copiedNumber === officialMatch.number" :size="12"/>
                      <Copy v-else :size="12"/>
                      {{ copiedNumber === officialMatch.number ? '已复制' : '复制' }}
                    </button>
                  </div>
                </div>
                <div class="official-item">
                  <small>官方主域名</small>
                  <div class="domain-row"><Globe :size="13"/><code>{{ officialMatch.domains.join(' / ') }}</code></div>
                </div>
              </div>
              <p class="official-portal"><Smartphone :size="13"/><span>{{ officialMatch.officialPortal }}</span></p>
            </div>

            <!-- 3. 交叉核验明细卡（疑点自动置顶） -->
            <div v-if="findings.length" class="findings-list">
              <h3 class="sub-label"><Sparkles :size="14"/>本机交叉核验明细（{{ findings.length }} 项）</h3>
              <article v-for="(item, i) in findings" :key="i" class="f-card" :class="'sev-' + item.severity">
                <div class="f-top">
                  <span class="f-cat">{{ item.category }}</span>
                  <span class="f-pill" :class="'pill-' + item.severity">{{ item.badge }}</span>
                </div>
                <h4>{{ item.title }}</h4>
                <code v-if="item.evidence" class="f-evidence">命中线索：{{ item.evidence }}</code>
                <p>{{ item.detail }}</p>
                <p v-if="item.advice" class="f-advice">{{ item.advice }}</p>
              </article>
            </div>

            <!-- 4. 工具箱联动条（高风险时给出下一步动作） -->
            <div v-if="highCount > 0" class="handoff-strip">
              <button type="button" class="handoff-btn danger" @click="emit('open-tool', 'help')">
                <LifeBuoy :size="14"/>已装远控或已转账？立即去应急止损<ArrowRight :size="13"/>
              </button>
              <button type="button" class="handoff-btn" @click="emit('open-tool', 'material')">
                <ShieldCheck :size="14"/>对方发了凭证截图？去核查真伪<ArrowRight :size="13"/>
              </button>
            </div>

            <!-- 5. 第二层：可选联网 AI 补充研判（自动脱敏，与本地结论并列展示） -->
            <div class="ai-addon">
              <div class="ai-addon-head">
                <div>
                  <strong>未收录小众机构或复杂套路？</strong>
                  <p>把已填线索与本机规则证据自动脱敏后发给大模型做补充研判，不覆盖上方本机结果。</p>
                </div>
                <button type="button" class="ai-btn" :disabled="aiBusy" @click="askModel">
                  <Sparkles :size="14"/>{{ aiBusy ? '研判中…' : aiResult ? '重新 AI 研判' : 'AI 补充研判' }}
                </button>
              </div>
              <p v-if="aiStatus" class="ai-status">{{ aiStatus }}</p>
              <div v-if="aiResult" class="ai-body">
                <p v-if="aiResult.summary" class="ai-summary">{{ aiResult.summary }}</p>
                <p v-if="!aiResult.risks.length" class="ai-empty">大模型未补充额外风险点。</p>
                <article v-for="r in aiResult.risks" :key="r.title + r.evidence" class="f-card sev-mid">
                  <div class="f-top">
                    <span class="f-cat">AI 深度研判</span>
                    <span class="f-pill" :class="r.level === '高' ? 'pill-high' : 'pill-mid'">{{ r.level }}风险</span>
                  </div>
                  <h4>{{ r.title }}</h4>
                  <code v-if="r.evidence" class="f-evidence">{{ r.evidence }}</code>
                  <p class="f-advice">{{ r.advice }}</p>
                </article>
                <p class="ai-disclaimer"><Info :size="12"/>以上为大模型补充研判，涉及号码与资金仍以本机规则和官方 App 为准。</p>
              </div>
            </div>
          </template>
        </div>
      </aside>
    </div>

    <!-- 底部：可实时搜索筛选的官方渠道速查目录 -->
    <details class="dir-box">
      <summary>官方渠道速查目录（已收录 {{ contacts.length }} 家银行、保险、电商、快递、航司、运营商与政务热线及官方主域名）</summary>
      <div class="dir-controls">
        <label class="dir-search">
          <Search :size="14"/>
          <input v-model="dirQuery" placeholder="搜机构名、热线号或域名（如 工商、95188、sf-express）">
        </label>
        <div class="dir-tabs">
          <button
            v-for="cat in ORG_CATEGORIES"
            :key="cat"
            type="button"
            :class="{ active: dirCategory === cat }"
            @click="dirCategory = cat"
          >{{ cat }} ({{ categoryCounts[cat] ?? 0 }})</button>
        </div>
      </div>
      <div class="dir-grid">
        <div v-for="c in filteredContacts" :key="c.name" class="dir-row">
          <div class="dir-main">
            <strong>{{ c.name }}</strong>
            <span class="dir-cat">{{ c.category }}</span>
          </div>
          <div class="dir-meta">
            <b class="dir-num">{{ c.number }}</b>
            <code>{{ c.domains[0] }}</code>
          </div>
        </div>
      </div>
    </details>
  </section>
</template>

<style scoped>
.tool-head.compact { margin-bottom:12px; padding-bottom:10px; align-items:center; }
.head-right { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.head-btn { display:inline-flex; align-items:center; gap:5px; padding:6px 11px; font-size:15.5px; }

/* 核心：左右双栏工作台 */
.ch-studio { display:grid; grid-template-columns:minmax(0,1.06fr) minmax(320px,0.94fr); gap:16px; align-items:start; }
.ch-left { display:grid; gap:12px; min-width:0; }
.ch-right { position:sticky; top:12px; min-width:0; }

/* 本机一键线索拆解条 */
.paste-box { border-radius:11px; border:1px dashed #9eb8c2; background:#f4f9fa; overflow:hidden; }
.paste-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; padding:8px 12px; }
.paste-toggle { display:inline-flex; align-items:center; gap:6px; border:0; background:none; padding:2px 0; font-size:15.5px; font-weight:600; color:#1f4b5c; cursor:pointer; }
.paste-demo { padding:3px 10px; font-size:14px; border-radius:999px; background:#fff; border:1px solid #bdd0d7; color:#2b5363; }
.paste-body { padding:0 12px 12px; display:grid; gap:8px; }
.paste-body textarea { width:100%; border-radius:8px; border:1px solid #c6d6dc; padding:8px 10px; font-size:15px; line-height:1.5; resize:vertical; background:#fff; }
.paste-actions { display:flex; flex-wrap:wrap; align-items:center; gap:10px; }
.paste-actions button { padding:6px 14px; font-size:15px; }
.paste-tip { font-size:14.5px; color:#29614a; font-weight:500; }

/* 左侧分组录入卡 */
.form-card { padding:13px 14px; border-radius:12px; background:#f8fbfb; border:1px solid #d6e2e6; display:grid; gap:10px; }
.card-title { display:flex; align-items:center; gap:6px; font-size:16px; font-weight:700; color:#1e3f4d; }
.field-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.field-grid label { display:grid; gap:4px; margin:0; font-size:14.5px; font-weight:600; color:#455e6a; }
.field-grid label.span-2 { grid-column:1 / -1; }
.field-grid input { width:100%; padding:8px 10px; border-radius:8px; border:1px solid #c8d7dc; background:#fff; font-size:15.5px; color:#1c323c; }
.field-grid input:focus { outline:2px solid #2b6476; border-color:#2b6476; }

/* 实时 BIN 码识别条 */
.bin-live { display:flex; align-items:center; gap:7px; padding:8px 11px; border-radius:8px; font-size:14.5px; line-height:1.45; }
.bin-live svg { flex:none; }
.bin-live.bin-ok { background:#ebf7f0; border:1px solid #b6dac5; color:#1d5438; }
.bin-live.bin-bad { background:#fdeee9; border:1px solid #e2ae9b; color:#8b2f17; }

.submit-row { display:flex; flex-wrap:wrap; align-items:center; gap:12px; }
.submit-btn { padding:9px 26px; font-size:16.5px; font-weight:600; }
.submit-note { font-size:14.5px; color:#5a727e; }

/* 右侧固定报告栏 */
.report-shell { display:grid; gap:11px; padding:14px; border-radius:12px; background:#f7fafa; border:1px solid #d5e0e3; max-height:78vh; overflow:auto; }
.empty-report { display:grid; gap:12px; }
.empty-head { display:flex; gap:10px; align-items:flex-start; color:#1f4857; }
.empty-head svg { flex:none; margin-top:2px; color:#2b6476; }
.empty-head strong { display:block; font-size:17.5px; margin-bottom:3px; }
.empty-head p { margin:0; font-size:15px; color:#526b77; line-height:1.5; }
.advantage-list { margin:0; padding-left:18px; display:grid; gap:8px; font-size:15px; line-height:1.6; color:#3d5662; }
.advantage-list b { color:#1d3b46; }

.verdict-banner { display:flex; gap:10px; align-items:flex-start; padding:11px 13px; border-radius:10px; border:1px solid; }
.verdict-banner svg { flex:none; margin-top:1px; }
.verdict-banner strong { display:block; font-size:17.5px; line-height:1.3; margin-bottom:3px; }
.verdict-banner p { margin:0; font-size:14.5px; line-height:1.5; }
.verdict-banner.v-high { background:#fbece6; border-color:#dfa994; color:#742e16; }
.verdict-banner.v-mid { background:#fdf6e6; border-color:#e2c68a; color:#6b4b12; }
.verdict-banner.v-ok { background:#ecf6f0; border-color:#b8d7c5; color:#1f4e37; }

/* 官方正牌反查对照卡 */
.official-card { padding:11px 13px; border-radius:10px; background:#eff8f3; border:1px solid #b5d7c4; display:grid; gap:8px; }
.official-top { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px; }
.official-tag { display:inline-flex; align-items:center; gap:4px; font-size:13px; font-weight:700; color:#1f5c3d; background:#d8efe2; padding:2px 8px; border-radius:999px; }
.official-top strong { font-size:16px; color:#163e2a; }
.official-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
.official-item { padding:7px 9px; border-radius:8px; background:#fff; border:1px solid #cde4d7; display:grid; gap:3px; }
.official-item small { font-size:13px; color:#557364; }
.hotline-row { display:flex; align-items:center; justify-content:space-between; gap:6px; }
.hotline-row b { font-size:17.5px; color:#174730; font-family:ui-monospace,Consolas,monospace; }
.copy-chip { display:inline-flex; align-items:center; gap:3px; padding:2px 7px; font-size:13px; border-radius:6px; background:#edf6f1; border:1px solid #bad7c7; color:#1e563a; }
.domain-row { display:flex; align-items:center; gap:4px; color:#1f5239; font-size:14px; word-break:break-all; }
.domain-row code { font-family:ui-monospace,Consolas,monospace; font-weight:600; }
.official-portal { margin:0; display:flex; align-items:flex-start; gap:5px; font-size:14px; line-height:1.5; color:#23523b; }
.official-portal svg { flex:none; margin-top:2px; }

/* 核验明细卡 */
.sub-label { display:flex; align-items:center; gap:5px; margin:2px 0 0; font-size:15.5px; color:#213e49; }
.findings-list { display:grid; gap:8px; }
.f-card { padding:10px 12px; border-radius:9px; border:1px solid #d5e0e3; background:#fff; display:grid; gap:4px; }
.f-card.sev-high { background:#fef6f2; border-color:#e2b39f; border-left:4px solid #b55233; }
.f-card.sev-mid { background:#fffdf5; border-color:#e2cf9f; border-left:4px solid #b98220; }
.f-card.sev-ok { background:#f8fcf9; border-color:#cde0d4; border-left:4px solid #3c7d5a; }
.f-card.sev-info { background:#fff; border-left:4px solid #8ea6b0; }
.f-top { display:flex; align-items:center; justify-content:space-between; gap:6px; }
.f-cat { font-size:13px; font-weight:600; color:#5a717d; }
.f-pill { padding:1px 7px; border-radius:999px; font-size:13px; font-weight:600; }
.pill-high { background:#b55233; color:#fff; }
.pill-mid { background:#f4e3bd; color:#78510d; }
.pill-ok { background:#e0f1e7; color:#1f583a; }
.pill-info { background:#e6eef1; color:#3c5866; }
.f-card h4 { margin:0; font-size:16px; color:#1d3a45; line-height:1.35; }
.f-evidence { display:inline-block; justify-self:start; padding:2px 7px; border-radius:5px; background:#edf3f5; color:#274654; font-family:ui-monospace,Consolas,monospace; font-size:13px; word-break:break-all; }
.f-card p { margin:0; font-size:14.5px; line-height:1.55; color:#4a626e; }
.f-advice { font-weight:600; color:#1f3f4c !important; }

/* 工具箱联动条 */
.handoff-strip { display:grid; gap:7px; }
.handoff-btn { display:flex; align-items:center; justify-content:space-between; gap:6px; padding:8px 11px; border-radius:8px; font-size:14.5px; font-weight:600; background:#fff; border:1px solid #c7d7dd; color:#214857; }
.handoff-btn.danger { background:#fff3ee; border-color:#dfb19f; color:#8e3217; }
.handoff-btn:hover { filter:brightness(0.97); }

/* 第二层 AI 补充研判 */
.ai-addon { padding:10px 12px; border-radius:10px; background:#fff; border:1px solid #d5e2e6; display:grid; gap:8px; }
.ai-addon-head { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.ai-addon-head strong { display:block; font-size:15px; color:#1f3e4b; }
.ai-addon-head p { margin:2px 0 0; font-size:14px; color:#5c7480; line-height:1.45; }
.ai-btn { flex:none; display:inline-flex; align-items:center; gap:5px; padding:6px 12px; font-size:14.5px; font-weight:600; border-radius:8px; background:#edf5f7; border:1px solid #9cbcc7; color:#1e4d5e; }
.ai-btn:hover:not(:disabled) { background:#dfeef2; }
.ai-status { margin:0; font-size:14.5px; color:#385d6b; }
.ai-body { display:grid; gap:8px; }
.ai-summary { margin:0; padding:8px 10px; border-radius:8px; background:#f5f9fa; font-size:14.5px; line-height:1.55; color:#233f4b; }
.ai-empty { margin:0; font-size:14.5px; color:#5a727e; }
.ai-disclaimer { margin:0; display:flex; align-items:center; gap:5px; font-size:13px; color:#637b87; }

/* 底部可搜索官方渠道速查表 */
.dir-box { margin-top:16px; padding:11px 14px; border-radius:11px; background:#f7fafa; border:1px solid #d5e0e3; }
.dir-box summary { cursor:pointer; font-size:15.5px; font-weight:600; color:#214350; }
.dir-controls { margin-top:10px; display:grid; gap:8px; }
.dir-search { display:flex; align-items:center; gap:7px; padding:6px 10px; border-radius:8px; background:#fff; border:1px solid #cbd9de; margin:0; }
.dir-search input { border:0; outline:0; width:100%; font-size:15px; background:none; padding:0; }
.dir-tabs { display:flex; flex-wrap:wrap; gap:6px; }
.dir-tabs button { padding:3px 10px; font-size:14px; border-radius:999px; background:#fff; border:1px solid #cbd9de; color:#3b5764; }
.dir-tabs button.active { background:#244c5c; color:#fff; border-color:#244c5c; }
.dir-grid { margin-top:10px; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; max-height:260px; overflow:auto; }
.dir-row { padding:8px 10px; border-radius:8px; background:#fff; border:1px solid #dde7ea; display:grid; gap:4px; }
.dir-main { display:flex; align-items:center; justify-content:space-between; gap:6px; }
.dir-main strong { font-size:15px; color:#1d3a45; }
.dir-cat { font-size:13px; padding:1px 6px; border-radius:999px; background:#edf3f5; color:#4f6874; }
.dir-meta { display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:14px; }
.dir-num { color:#1f583a; font-family:ui-monospace,Consolas,monospace; }
.dir-meta code { font-size:13px; color:#556f7c; font-family:ui-monospace,Consolas,monospace; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }

@media(max-width:980px) {
  .ch-studio { grid-template-columns:1fr; }
  .ch-right { position:static; }
  .report-shell { max-height:none; }
  .dir-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
@media(max-width:640px) {
  .field-grid,.official-grid,.dir-grid { grid-template-columns:1fr; }
}
</style>
