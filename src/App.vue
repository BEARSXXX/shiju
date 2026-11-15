<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ArrowUpRight, ArrowRight, ArrowLeft, BookOpen, Check, CheckCheck, ChevronRight, Clock3, Code2, Download, FileText, Fingerprint, Flag, FolderOpen, History, Info, Layers3, Menu, MessageCircle, MoreHorizontal, Play, Plus, RotateCcw, Search, Send, ShieldCheck, Smartphone, Sparkles, SquareArrowOutUpRight, X } from 'lucide-vue-next'
import HomeScreen from './HomeScreen.vue'
import ImmersiveScene from './ImmersiveScene.vue'
import type { Action, Authoring, CaseInfo, HistoryItem, OpenedTool, Review, Session, Verdict } from './types'

type View = 'home' | 'play' | 'review' | 'history' | 'studio'
const view = ref<View>('home'), cases = ref<CaseInfo[]>([]), current = ref<Session | null>(null)
const review = ref<Review | null>(null), previousReview = ref<Review | null>(null), authoring = ref<Authoring | null>(null)
const busy = ref(false), loading = ref(true), error = ref(''), draft = ref('')
const consentCase = ref<CaseInfo | null>(null), confirmAction = ref<Action | null>(null), openedTool = ref<OpenedTool | null>(null)
const history = ref<HistoryItem[]>([]), mobileMenu = ref(false), selectedEvent = ref('')
const chatBody = ref<HTMLElement | null>(null)
const lastActive = ref('')
const modalOpen = computed(() => Boolean(consentCase.value || confirmAction.value))
let previousFocus: HTMLElement | null = null
const realExamples = computed(() => review.value?.related_cases || [])
const materialsBeforeChoice = computed(() => {
  type Material = { id: string; label: string; source_label?: string; evidence: string }
  const viewed = new Map<string, Material>()
  const byChoice = new Map<string, Material[]>()
  for (const event of review.value?.events || []) {
    if (event.kind === 'tool') viewed.set(event.action_id, event)
    if (event.document) {
      const card = event.document
      viewed.set('document:' + event.node, {
        id: event.id, label: card.title, source_label: card.note,
        evidence: card.rows.map(row => row.label + '：' + row.value).join('；')
      })
    }
    if (event.kind === 'choice') byChoice.set(event.id, [...viewed.values()])
  }
  return byChoice
})
const completedCount = computed(() => history.value.filter(h => h.status === 'completed').length)
const currentActor = computed(() => {
  const m = [...(current.value?.messages || [])].reverse().find(m => m.actor && m.actor !== 'system')
  return m?.actor ? current.value?.actors[m.actor] : null
})
const caseItem = computed(() => cases.value.find(c => c.id === current.value?.case_id))

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const controller = new AbortController(), timer = window.setTimeout(() => controller.abort(), 20000)
  try {
    const response = await fetch('/api' + path, {method, headers: {'Content-Type': 'application/json'}, body: body ? JSON.stringify(body) : undefined, signal: controller.signal})
    const data = await response.json()
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '请求未能完成，请重试。')
    return data as T
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('等待超时。请刷新演练状态后再试，已经保存的记录仍会保留。')
    throw e
  } finally { clearTimeout(timer) }
}
function saveHistory(s: Session) {
  const row = {id:s.id,title:s.title,created_at:s.created_at,status:s.status,outcome:s.outcome,verdict:s.verdict,parent_id:s.parent_id}
  history.value = [row, ...history.value.filter(h => h.id !== s.id)].slice(0, 60)
  lastActive.value = history.value.find(h => h.status === 'active')?.id || ''
  try {
    localStorage.setItem('shiju-history', JSON.stringify(history.value))
    if (lastActive.value) localStorage.setItem('shiju-active', lastActive.value)
    else localStorage.removeItem('shiju-active')
  } catch { /* Server-side progress remains available when browser storage is disabled. */ }
}
function navigate(v: View) {
  view.value = v; mobileMenu.value = false; error.value = ''
  const hash = '#' + (v === 'play' && current.value ? 'play/' + current.value.id : v === 'review' && review.value ? 'review/' + review.value.id : v)
  if (location.hash !== hash) window.history.pushState(null, '', hash)
  void nextTick(() => window.scrollTo({top:0,left:0,behavior:'instant'}))
  if (v === 'studio' && !authoring.value) api<Authoring>('/authoring').then(r => authoring.value = r).catch(showError)
}
function showError(e: unknown) { error.value = e instanceof Error ? e.message : '连接失败，请检查本地服务是否运行。' }
async function start() {
  if (!consentCase.value || busy.value) return
  busy.value = true; error.value = ''
  try { current.value = await api<Session>('/sessions', 'POST', {case_id:consentCase.value.id}); saveHistory(current.value); consentCase.value = null; navigate('play') }
  catch(e) { showError(e) } finally { busy.value = false }
}
async function resume(id: string) {
  busy.value = true; error.value = ''
  try { current.value = await api<Session>('/sessions/' + id); saveHistory(current.value); if (current.value.status === 'completed') await openReview(id); else navigate('play') }
  catch(e) { showError(e) } finally { busy.value = false }
}
async function submit(actionId: string, text = '') {
  if (!current.value || busy.value) return
  busy.value = true; error.value = ''
  try {
    const response = await api<Session>(`/sessions/${current.value.id}/actions`, 'POST', {action_id:actionId, text, expected_revision:current.value.revision, request_id:crypto.randomUUID()})
    current.value = response; saveHistory(response)
    if (response.opened_tool) openedTool.value = response.opened_tool
    if (actionId === 'system:say') draft.value = ''
    if (response.status === 'completed') await openReview(response.id)
  } catch(e) { showError(e); if (current.value) { try { current.value = await api<Session>('/sessions/' + current.value.id); saveHistory(current.value) } catch {} } }
  finally { busy.value = false }
}
function choose(a: Action) { if (a.confirm) confirmAction.value = a; else void submit(a.id) }
function confirmChoice() { const action = confirmAction.value; confirmAction.value = null; if (action) void submit(action.id) }
async function openReview(id: string) {
  error.value = ''; previousReview.value = null
  try { review.value = await api<Review>(`/sessions/${id}/review`); navigate('review'); if(review.value.parent_id) previousReview.value = await api<Review>(`/sessions/${review.value.parent_id}/review`) }
  catch(e) { showError(e) }
}
async function fork(eventId: string) {
  if (!review.value || busy.value) return
  busy.value = true; error.value = ''
  try { current.value = await api<Session>(`/sessions/${review.value.id}/fork`, 'POST', {event_id:eventId, request_id:crypto.randomUUID()}); saveHistory(current.value); openedTool.value = null; navigate('play') }
  catch(e) { showError(e) } finally { busy.value = false }
}
function evidence(id: string) { selectedEvent.value = id; nextTick(() => document.getElementById('event-' + id)?.scrollIntoView({behavior:'smooth',block:'center'})) }
function exportReview() {
  if (!review.value) return
  const url = URL.createObjectURL(new Blob([JSON.stringify(review.value,null,2)],{type:'application/json;charset=utf-8'}))
  const a = document.createElement('a'); a.href = url; a.download = `识局复盘-${review.value.id.slice(0,8)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000)
}
function dateLabel(value: string) { return new Date(value).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}) }
function verdictText(verdict?: Verdict) {
  if (verdict === 'success') return '防骗成功'
  if (verdict === 'failure') return '防骗失败'
  return ''
}
function outcomeLabel(outcome: string | null, verdict?: Verdict) {
  if (!outcome) return '进行中'
  const details: Record<string, string> = { verified: '独立核实后结束', risk: '触发模拟风险', stopped: '主动结束交流' }
  return [verdictText(verdict), details[outcome]].filter(Boolean).join(' · ') || '已完成'
}
watch(() => current.value?.messages.length, async () => { await nextTick(); chatBody.value?.scrollTo({top:chatBody.value.scrollHeight,behavior:'smooth'}) })
watch(view, async () => { await nextTick(); if(view.value === 'play') chatBody.value?.scrollTo({top:chatBody.value.scrollHeight}) })
watch(modalOpen, async (open) => {
  if (open) previousFocus = document.activeElement as HTMLElement
  await nextTick()
  if (open) document.querySelector<HTMLElement>('[role="dialog"] button, [role="dialog"] input')?.focus()
  else previousFocus?.focus({preventScroll:true})
})
function modalKeys(event: KeyboardEvent) {
  if (!modalOpen.value) return
  if (event.key === 'Escape' && !busy.value) { consentCase.value = null; confirmAction.value = null; openedTool.value = null }
  if (event.key === 'Tab') {
    const elements = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"] button:not(:disabled), [role="dialog"] a, [role="dialog"] input'))
    const first = elements[0], last = elements[elements.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }
}
async function syncRoute() {
  const [page,id] = location.hash.slice(1).split('/')
  if (page === 'play' && id) await resume(id)
  else if (page === 'review' && id) await openReview(id)
  else navigate(page === 'history' || page === 'studio' ? page : 'home')
}
onUnmounted(() => { window.removeEventListener('popstate', syncRoute); window.removeEventListener('keydown', modalKeys) })
onMounted(async () => {
  window.addEventListener('popstate', syncRoute); window.addEventListener('keydown', modalKeys)
  try { history.value = JSON.parse(localStorage.getItem('shiju-history') || '[]'); lastActive.value = localStorage.getItem('shiju-active') || '' } catch { history.value = [] }
  try {
    cases.value = await api<CaseInfo[]>('/cases')
    await syncRoute()
  } catch(e) { showError(e) } finally { loading.value = false }
})
</script>

<template>
  <div class="app-shell" :class="{'in-play':view==='play','at-home':view==='home'}">
    <aside class="sidebar" :class="{expanded:mobileMenu}">
      <button class="brand" @click="navigate('home')" aria-label="识局首页"><span class="brand-mark"><Fingerprint :size="29" /></span><span>识局<small>SHIJU</small></span></button>
      <div class="workspace-label">反诈情境实验室 <span>β</span></div>
      <nav aria-label="主导航">
        <button :class="{active:view==='home'||view==='play'}" @click="navigate('home')"><Layers3 :size="19"/><span>情境演练</span><span class="nav-dot" v-if="view==='home'||view==='play'"></span></button>
        <button :class="{active:view==='history'||view==='review'}" @click="navigate('history')"><History :size="19"/><span>我的复盘</span><span class="nav-count" v-if="completedCount">{{completedCount}}</span></button>
        <button :class="{active:view==='studio'}" @click="navigate('studio')"><FolderOpen :size="19"/><span>案例工作台</span></button>
      </nav>
      <div class="side-note"><span class="little-line"></span><p>先停一下，<br>再看清一点。</p><span>每一次查证，都是主动权。</span></div>
      <div class="team"><span class="team-avatar">16</span><div>反诈宣传队<small>软件结构设计 · 课程项目</small></div></div>
    </aside>
    <main class="main">
      <header class="topbar"><button class="mobile-toggle icon-btn" aria-label="展开导航" @click="mobileMenu=!mobileMenu"><Menu :size="22"/></button><div class="breadcrumb">识局实验室 <ChevronRight :size="14"/> <span>{{view==='home'?'情境演练':view==='play'?'正在演练':view==='review'?'本次复盘':view==='history'?'我的复盘':'案例工作台'}}</span></div><span class="top-status"><i></i>安全模拟环境</span></header>
      <div class="error-banner" v-if="error" role="alert"><Info :size="18"/><span>{{error}}</span><button @click="error=''" aria-label="关闭提示"><X :size="18"/></button></div>
      <div v-if="loading" class="loading-page"><span class="spinner"></span><p>正在准备情境…</p></div>

      <HomeScreen v-else-if="view==='home'" :cases="cases" :last-active="lastActive" :busy="busy" @start="consentCase=$event" @resume="resume" />
      <ImmersiveScene v-else-if="view==='play' && current" :key="current.id" :session="current" :busy="busy" :tool="openedTool" :error="error" @action="submit" @leave="navigate('home')" @close-tool="openedTool=null" />

      <div v-else-if="view==='review' && review" class="page review-page">
        <div class="review-toolbar"><button class="text-button" @click="navigate('history')"><ArrowLeft :size="16"/>我的复盘</button><button class="secondary compact" @click="exportReview"><Download :size="16"/>导出记录</button></div>
        <section class="review-hero" :class="review.verdict">
          <span class="result-label">本次演练结果</span>
          <h1>{{verdictText(review.verdict) || review.headline}}</h1>
          <p><strong v-if="review.verdict">{{review.headline}}</strong><span v-if="review.consequence" class="review-effect">本次后果</span>{{review.consequence || review.summary}}</p>
          <div class="review-stats"><div><b>{{review.metrics.decisions}}</b><span>次关键选择</span></div><div><b>{{review.metrics.tools}}</b><span>种资料查看</span></div><div><b>{{review.metrics.messages}}</b><span>次自由回复</span></div></div>
        </section>
        <div v-if="previousReview" class="comparison"><div><span>上一条路径</span><b>{{outcomeLabel(previousReview.outcome, previousReview.verdict)}}</b><small>{{previousReview.metrics.tools}} 种资料查看</small></div><ArrowRight :size="22"/><div><span>这一次</span><b>{{outcomeLabel(review.outcome, review.verdict)}}</b><small>{{review.metrics.tools}} 种资料查看</small></div><p>同一个起点，观察不同操作带来的变化。</p></div>
        <section v-if="realExamples.length" class="case-reports" aria-labelledby="reports-heading">
          <h2 id="reports-heading">现实中发生过什么</h2>
          <ul>
            <li v-for="source in realExamples" :key="source.url">
              <h3>{{source.example_title}}</h3>
              <p>{{source.note}}</p>
              <a :href="source.url" target="_blank" rel="noopener noreferrer">{{source.publisher}} · {{source.date}} 通报 <SquareArrowOutUpRight :size="15"/></a>
            </li>
          </ul>
        </section>
        <div class="section-line"><h2>值得回看的时刻</h2><span>每条反馈，都连接一条真实操作记录</span></div>
        <div class="insights-grid"><article v-for="insight in review.insights" :key="insight.id" :class="['insight',insight.tone]"><span class="insight-label"><Check v-if="insight.tone==='positive'" :size="15"/><Search v-else :size="15"/>{{insight.mechanism}}</span><h3>{{insight.title}}</h3><p>{{insight.body}}</p><button class="text-button" @click="evidence(insight.event_ids[0])">查看操作依据 <ArrowUpRight :size="15"/></button></article></div>
        <section class="timeline-section"><div class="section-line"><h2>你的决策路径</h2><span>从一个节点出发，试试另一种选择</span></div><div class="timeline"><div v-for="(event,i) in review.events" :key="event.id" :id="'event-'+event.id" :class="['timeline-row',{selected:selectedEvent===event.id}]"><span class="timeline-index">{{String(i+1).padStart(2,'0')}}</span><div><span class="event-kind">{{event.input_method==='typed'?'手动输入的追问':event.kind==='tool'?'查看资料':event.kind==='message'?'自由回复':'作出选择'}}</span><h3>{{event.label}}</h3><p>{{event.evidence}}</p><details v-if="event.kind!=='tool' && event.message_ids.length" class="event-dialogue"><summary>展开当时的对话与材料</summary><section v-if="event.kind==='choice'" class="choice-materials">
          <h4>做这个选择前，你打开过的资料</h4>
          <p v-if="!materialsBeforeChoice.get(event.id)?.length">当时还没有打开过查证资料。</p>
          <div v-for="item in materialsBeforeChoice.get(event.id)" :key="item.id">
            <b>{{item.label}}</b><small>{{item.source_label}}</small><p>{{item.evidence}}</p>
          </div>
          <h4>这次选择与随后的对话</h4>
        </section><div v-for="m in review.messages.filter(m=>event.message_ids.includes(m.id))" :key="m.id"><b>{{m.role==='user'?'你':m.role==='system'?'演练记录':review.actors?.[m.actor||'']?.name||'对方'}}</b><p>{{m.text}}</p><small v-for="r in m.card?.rows" :key="r.label">{{r.label}}：{{r.value}}</small></div></details></div><button v-if="event.kind==='choice'" class="replay-button" @click="fork(event.id)" :disabled="busy"><RotateCcw :size="15"/><span>从这里再试</span></button></div></div></section>
        <section class="takeaway"><BookOpen :size="26"/><div><h2>把这几件事，带回日常。</h2><p v-for="(line,i) in review.takeaways" :key="line"><span>{{i+1}}.</span>{{line}}</p></div></section>
        <details class="sources"><summary>真实案例来源与教学改编说明 <Plus :size="17"/></summary><p>{{review.adaptation}}</p><a v-for="source in review.sources.filter(s => !s.example_title)" :key="source.url" :href="source.url" target="_blank" rel="noopener noreferrer">{{source.title}} · {{source.date}} <SquareArrowOutUpRight :size="14"/></a><p class="measurement-note">本次反馈只描述可观察的操作，不判断心理特征，也不代表现实防骗能力测评。</p></details>
        <button class="primary" @click="navigate('home')">回到情境演练 <ArrowRight :size="18"/></button>
      </div>

      <div v-else-if="view==='history'" class="page history-page"><span class="eyebrow">YOUR LEARNING TRAIL</span><div class="simple-heading"><div><h1>每次选择，都值得回看。</h1><p>这里保留了本浏览器中的演练入口与不同分支。</p></div><span class="large-count">{{String(completedCount).padStart(2,'0')}}<small>次已完成演练</small></span></div><div v-if="!history.length" class="empty-state"><History :size="45" :stroke-width="1.2"/><h2>你的第一段经历，从这里开始</h2><p>完成一次情境演练后，就能回看自己的选择。</p><button class="primary" @click="navigate('home')">选择一个情境 <ArrowRight :size="17"/></button></div><div v-else class="history-list"><button v-for="h in history" :key="h.id" @click="resume(h.id)" :disabled="busy"><span class="history-icon"><RotateCcw v-if="h.parent_id" :size="21"/><MessageCircle v-else :size="21"/></span><div><h3>{{h.title}} <span v-if="h.parent_id" class="tiny-tag">分支体验</span></h3><p>{{dateLabel(h.created_at)}}</p></div><span class="outcome-tag" :class="h.outcome">{{outcomeLabel(h.outcome, h.verdict)}}</span><ArrowUpRight :size="19"/></button></div><p class="history-footnote">记录保存在本机服务中；此列表保存在当前浏览器。导出复盘可以单独留存。</p></div>

      <div v-else-if="view==='studio'" class="page studio-page"><span class="eyebrow">CASE WORKSHOP</span><div class="simple-heading"><div><h1>一个框架，更多真实的思考。</h1><p>每位作者，把一个真实案例变成可以参与、查证和复盘的情境。</p></div><Code2 :size="48" :stroke-width="1.1"/></div><div class="studio-callout"><div><span class="tag">案例包机制</span><h2>从示范开始，写下你的情境。</h2><p>人物、节点、查证材料和复盘规则独立配置。新增案例无需复制整套应用。</p></div><a class="primary" href="/api/authoring/example" download>下载示范配置 <Download :size="18"/></a></div><div class="section-line"><h2>已接入的案例</h2><span>启动时完成结构校验</span></div><div v-for="c in authoring?.cases" :key="c.id" class="case-health"><div class="health-title"><span class="tool-icon"><FileText :size="22"/></span><div><h3>{{c.title}}</h3><p>{{c.id}} · v{{c.version}}</p></div><span class="validated"><Check :size="15"/>结构校验通过</span></div><div class="health-metrics"><span><b>{{c.nodes}}</b>剧情节点</span><span><b>{{c.endings}}</b>不同结局</span><span><b>{{c.source_count}}</b>案例来源</span></div></div><div class="section-line"><h2>一份案例包，包含什么？</h2></div><div class="author-steps"><div v-for="(name,i) in authoring?.pack_fields" :key="name"><span>{{String(i+1).padStart(2,'0')}}</span><h3>{{name}}</h3><p>{{['写清原案事实与教学改编，保留可核对的来源。','角色说了什么、材料来自哪里，都要保持一致。','每个关键动作有后续，核实与退出都有有效路径。','允许使用者主动寻找不同来源的信息。','将评价关联到实际动作，帮助理解替代选择。'][i]}}</p></div></div><div class="developer-note"><Info :size="19"/><p>新增案例：复制 <code>cases/service-call</code> 为独立目录，修改 <code>case.json</code> 中的唯一编号和内容，运行 <code>python validate_cases.py</code>，再重启服务。详细说明见项目中的 <code>案例开发指南.md</code>。</p></div></div>
    </main>

    <div class="modal-backdrop" v-if="consentCase" @click.self="!busy&&(consentCase=null)"><section class="modal start-modal" role="dialog" aria-modal="true" aria-labelledby="consent-title"><button class="modal-close icon-btn" aria-label="关闭" @click="consentCase=null" :disabled="busy"><X :size="21"/></button><span class="modal-symbol"><Fingerprint :size="31"/></span><span class="eyebrow">BEFORE YOU BEGIN</span><h2 id="consent-title">{{consentCase.title}}</h2><p>{{consentCase.brief}}</p><div class="consent-notes"><p><Check :size="16"/>你知道这是一次教学模拟，情节仍值得认真判断。</p><p><Check :size="16"/>所有操作发生在演练内，不使用真实个人信息。</p><p><Check :size="16"/>你可以随时暂停或退出，结束后查看完整复盘。</p></div><button class="primary full" @click="start" :disabled="busy">{{busy?'正在准备…':'我已了解，进入情境'}}<ArrowRight :size="18"/></button><span class="modal-foot">{{consentCase.duration}} · 不计时催促你的操作</span></section></div>
    <div class="modal-backdrop" v-if="confirmAction" @click.self="confirmAction=null"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><span class="modal-symbol"><Info :size="27"/></span><h2 id="confirm-title">确认这一步选择</h2><p>{{confirmAction.confirm}}</p><div class="modal-buttons"><button class="secondary" @click="confirmAction=null">再想一下</button><button class="primary" @click="confirmChoice">确认模拟选择 <ArrowRight :size="16"/></button></div></section></div>

  </div>
</template>
