<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ArrowUpRight, ArrowRight, ArrowLeft, BookOpen, Check, CheckCheck, ChevronRight, Clock3, Code2, Download, FileText, Fingerprint, Flag, FolderOpen, History, Info, Layers3, Menu, MessageCircle, MoreHorizontal, Play, Plus, RotateCcw, Search, Send, ShieldCheck, Smartphone, Sparkles, SquareArrowOutUpRight, X } from 'lucide-vue-next'
import type { Action, Authoring, CaseInfo, HistoryItem, OpenedTool, Review, Session } from './types'

type View = 'home' | 'play' | 'review' | 'history' | 'studio'
const view = ref<View>('home'), cases = ref<CaseInfo[]>([]), current = ref<Session | null>(null)
const review = ref<Review | null>(null), previousReview = ref<Review | null>(null), authoring = ref<Authoring | null>(null)
const busy = ref(false), loading = ref(true), error = ref(''), draft = ref('')
const consentCase = ref<CaseInfo | null>(null), confirmAction = ref<Action | null>(null), openedTool = ref<OpenedTool | null>(null)
const history = ref<HistoryItem[]>([]), mobileMenu = ref(false), selectedEvent = ref('')
const chatBody = ref<HTMLElement | null>(null)
const lastActive = ref('')
const modalOpen = computed(() => Boolean(consentCase.value || confirmAction.value || openedTool.value))
let previousFocus: HTMLElement | null = null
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
  const row = {id:s.id,title:s.title,created_at:s.created_at,status:s.status,outcome:s.outcome,parent_id:s.parent_id}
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
function outcomeLabel(outcome: string | null) { return outcome === 'verified' ? '独立核实后结束' : outcome === 'risk' ? '触发模拟风险' : outcome === 'stopped' ? '主动暂停交流' : '进行中' }
watch(() => current.value?.messages.length, async () => { await nextTick(); chatBody.value?.scrollTo({top:chatBody.value.scrollHeight,behavior:'smooth'}) })
watch(view, async () => { await nextTick(); if(view.value === 'play') chatBody.value?.scrollTo({top:chatBody.value.scrollHeight}) })
watch(modalOpen, async (open) => {
  if (open) previousFocus = document.activeElement as HTMLElement
  await nextTick()
  if (open) document.querySelector<HTMLElement>('[role="dialog"] button, [role="dialog"] input')?.focus()
  else previousFocus?.focus()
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
  <div class="app-shell" :class="{'in-play':view==='play'}">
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

      <div v-else-if="view==='home'" class="page home-page">
        <div class="intro-line"><span class="eyebrow">LEARN BY EXPERIENCING</span><span class="edition">第 01 期 · 生活里的信息判断</span></div>
        <div class="page-heading"><div><h1>有些局，<br>亲历一次才看得清<span class="coral">。</span></h1><p>在一段看似平常的对话里，练习询问、查证和选择。<br>结束后，回到每个关键时刻，理解自己的判断。</p></div><div class="heading-stamp"><Fingerprint :size="49" :stroke-width="1.1"/><span>保持好奇<br>保持判断</span></div></div>
        <button v-if="lastActive" class="resume-bar" @click="resume(lastActive)" :disabled="busy"><span><span class="live-dot"></span>你还有一段未结束的演练</span><strong>继续上次 <ArrowRight :size="17"/></strong></button>
        <div class="section-line"><h2>进入一个情境 <span>{{String(cases.length).padStart(2,'0')}}</span></h2><span>虚构身份 · 真实的思考</span></div>
        <article v-for="item in cases" :key="item.id" class="scenario-card">
          <div class="scenario-copy"><div class="case-label"><span class="tag">本期示范</span><span>SCENARIO 01</span></div><h2>{{item.title}}</h2><p>{{item.summary}}</p><div class="case-tags"><span v-for="tag in item.tags" :key="tag">{{tag}}</span></div><div class="scenario-bottom"><button class="primary" @click="consentCase=item"><span>开始演练</span><ArrowUpRight :size="20"/></button><span class="duration"><Clock3 :size="16"/>{{item.duration}}</span></div></div>
          <div class="scenario-art" aria-hidden="true"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="art-caption">AN ORDINARY AFTERNOON.</div><div class="floating-note"><ShieldCheck :size="17"/><span>判断，从一次查证开始</span></div><div class="phone-illustration"><div class="phone-top"><span>15:40</span><span>••• ▰</span></div><div class="phone-notch"></div><div class="phone-wallpaper"><div class="phone-date">星期二 · 下午</div><div class="phone-time">15:40</div><div class="phone-notification"><span class="notification-icon"><MessageCircle :size="20"/></span><div><b>一条新消息 <small>现在</small></b><p>您好，关于您的账户保障服务…</p></div></div><div class="phone-notification second"><span class="notification-icon muted"><FileText :size="19"/></span><div><b>服务通知</b><p>有一项信息等待你确认</p></div></div></div><span class="phone-home"></span></div><div class="art-corner">你的下一步，会是什么？<ArrowUpRight :size="18"/></div></div>
        </article>
        <div class="experience-grid"><div><span class="step-number">01</span><MessageCircle/><h3>进入日常</h3><p>从一条消息开始，带着自己的判断参与情境。</p></div><div><span class="step-number">02</span><Search/><h3>亲自查证</h3><p>查看材料、切换信息来源，决定要不要继续。</p></div><div><span class="step-number">03</span><RotateCcw/><h3>回看选择</h3><p>沿着实际记录复盘，也可以换个选择再试一次。</p></div></div>
        <footer class="page-footer"><span>所有身份、金额与操作均为教学模拟。</span><span>识局 · 让每一步判断都有依据</span></footer>
      </div>

      <div v-else-if="view==='play' && current" class="play-page">
        <div class="play-top"><div><span class="eyebrow">IN THE SCENARIO</span><h1>{{current.title}}</h1></div><button class="text-button" @click="submit('stop')" :disabled="busy"><Flag :size="16"/>结束本次</button></div>
        <div class="play-grid">
          <section class="context-panel"><span class="small-heading">你的处境</span><p>{{caseItem?.brief}}</p><div v-if="current.parent_id" class="branch-note"><RotateCcw :size="17"/><div>另一种选择<small>你回到了一个决策之前。原记录已保留。</small></div></div><div class="context-divider"></div><span class="small-heading">我的工具</span><p class="tools-hint">随时离开当前对话，查看其他信息。</p><button v-for="tool in current.tools" :key="tool.id" class="tool-button" :disabled="busy" @click="submit('tool:'+tool.id)"><span class="tool-icon"><ShieldCheck v-if="tool.icon==='shield'" :size="19"/><FileText v-else :size="19"/></span><span><b>{{tool.title}}</b><small>{{tool.subtitle}}</small></span><Check v-if="tool.viewed" :size="15" class="tool-check"/><ChevronRight v-else :size="15"/></button><div class="privacy-note"><ShieldCheck :size="16"/><p>使用虚构资料体验。<br>无需填写真实身份或账户信息。</p></div></section>
          <section class="chat-window" aria-label="模拟聊天">
            <div class="chat-header"><div class="actor-avatar" :style="{background:currentActor?.color}">{{currentActor?.initial}}</div><div><h2>{{currentActor?.name}}</h2><span>{{currentActor?.role}}</span></div><span class="simulation-badge">模拟会话</span><MoreHorizontal :size="20"/></div>
            <div class="chat-messages" ref="chatBody" aria-live="polite"><div class="chat-date">今天 下午 · {{current.phase}}</div><template v-for="m in current.messages" :key="m.id"><div v-if="m.role==='system'" class="system-message"><CheckCheck :size="13"/>{{m.text}}</div><div v-else class="message-row" :class="m.role"><div v-if="m.role==='actor'" class="small-avatar" :style="{background:current.actors[m.actor!]?.color}">{{current.actors[m.actor!]?.initial}}</div><div class="message-content"><span v-if="m.role==='actor'" class="message-name">{{current.actors[m.actor!]?.name}}</span><div class="bubble">{{m.text}}</div><div class="chat-card" v-if="m.card"><span class="card-eyebrow">{{m.card.eyebrow}}</span><h3>{{m.card.title}}</h3><dl><div v-for="r in m.card.rows" :key="r.label"><dt>{{r.label}}</dt><dd>{{r.value}}</dd></div></dl><p>{{m.card.note}}</p></div></div></div></template><div v-if="busy" class="processing"><span></span><span></span><span></span><small>正在处理</small></div></div>
            <div class="chat-controls" v-if="current.status==='active'"><div class="actions-heading"><span>你可以这样做</span><small>选择会影响后续</small></div><div class="action-list"><button v-for="a in current.actions" :key="a.id" :disabled="busy" :class="['choice',a.kind]" @click="choose(a)">{{a.label}}<ArrowRight :size="14"/></button></div><form class="composer" @submit.prevent="submit('system:say',draft)"><input v-model="draft" maxlength="400" :disabled="busy" aria-label="自由回复" placeholder="也可以说说你的疑问…"/><button type="submit" :disabled="busy||!draft.trim()" aria-label="发送回复"><Send :size="18"/></button></form><div class="composer-note">回复用于对话；查看资料、核实和授权请使用对应操作。</div></div>
            <div v-else class="chat-controls"><button class="primary" @click="openReview(current.id)">查看本次复盘 <ArrowRight :size="18"/></button></div>
          </section>
        </div>
      </div>

      <div v-else-if="view==='review' && review" class="page review-page">
        <div class="review-toolbar"><button class="text-button" @click="navigate('history')"><ArrowLeft :size="16"/>我的复盘</button><button class="secondary compact" @click="exportReview"><Download :size="16"/>导出记录</button></div>
        <section class="review-hero" :class="review.outcome"><div class="review-symbol"><ShieldCheck v-if="review.outcome==='verified'" :size="35" :stroke-width="1.5"/><Fingerprint v-else :size="35" :stroke-width="1.5"/></div><span class="eyebrow">A MOMENT TO REFLECT</span><h1>{{review.headline}}</h1><p>{{review.summary}}</p><div class="review-stats"><div><b>{{review.metrics.decisions}}</b><span>次关键选择</span></div><div><b>{{review.metrics.tools}}</b><span>种资料查看</span></div><div><b>{{review.metrics.messages}}</b><span>次自由回复</span></div></div></section>
        <div v-if="previousReview" class="comparison"><div><span>上一条路径</span><b>{{outcomeLabel(previousReview.outcome)}}</b><small>{{previousReview.metrics.tools}} 种资料查看</small></div><ArrowRight :size="22"/><div><span>这一次</span><b>{{outcomeLabel(review.outcome)}}</b><small>{{review.metrics.tools}} 种资料查看</small></div><p>同一个起点，观察不同操作带来的变化。</p></div>
        <div class="section-line"><h2>值得回看的时刻</h2><span>每条反馈，都连接一条真实操作记录</span></div>
        <div class="insights-grid"><article v-for="insight in review.insights" :key="insight.id" :class="['insight',insight.tone]"><span class="insight-label"><Check v-if="insight.tone==='positive'" :size="15"/><Search v-else :size="15"/>{{insight.mechanism}}</span><h3>{{insight.title}}</h3><p>{{insight.body}}</p><button class="text-button" @click="evidence(insight.event_ids[0])">查看操作依据 <ArrowUpRight :size="15"/></button></article></div>
        <section class="timeline-section"><div class="section-line"><h2>你的决策路径</h2><span>从一个节点出发，试试另一种选择</span></div><div class="timeline"><div v-for="(event,i) in review.events" :key="event.id" :id="'event-'+event.id" :class="['timeline-row',{selected:selectedEvent===event.id}]"><span class="timeline-index">{{String(i+1).padStart(2,'0')}}</span><div><span class="event-kind">{{event.kind==='tool'?'查看资料':event.kind==='message'?'自由回复':'作出选择'}}</span><h3>{{event.label}}</h3><p>{{event.evidence}}</p></div><button v-if="event.kind==='choice'" class="replay-button" @click="fork(event.id)" :disabled="busy"><RotateCcw :size="15"/><span>从这里再试</span></button></div></div></section>
        <section class="takeaway"><BookOpen :size="26"/><div><h2>把这几件事，带回日常。</h2><p v-for="(line,i) in review.takeaways" :key="line"><span>{{i+1}}.</span>{{line}}</p></div></section>
        <details class="sources"><summary>真实案例来源与教学改编说明 <Plus :size="17"/></summary><p>{{review.adaptation}}</p><a v-for="source in review.sources" :key="source.url" :href="source.url" target="_blank" rel="noopener noreferrer">{{source.title}} · {{source.date}} <SquareArrowOutUpRight :size="14"/></a><p class="measurement-note">本次反馈只描述可观察的操作，不判断心理特征，也不代表现实防骗能力测评。</p></details>
        <button class="primary" @click="navigate('home')">回到情境演练 <ArrowRight :size="18"/></button>
      </div>

      <div v-else-if="view==='history'" class="page history-page"><span class="eyebrow">YOUR LEARNING TRAIL</span><div class="simple-heading"><div><h1>每次选择，都值得回看。</h1><p>这里保留了本浏览器中的演练入口与不同分支。</p></div><span class="large-count">{{String(completedCount).padStart(2,'0')}}<small>次已完成演练</small></span></div><div v-if="!history.length" class="empty-state"><History :size="45" :stroke-width="1.2"/><h2>你的第一段经历，从这里开始</h2><p>完成一次情境演练后，就能回看自己的选择。</p><button class="primary" @click="navigate('home')">选择一个情境 <ArrowRight :size="17"/></button></div><div v-else class="history-list"><button v-for="h in history" :key="h.id" @click="resume(h.id)" :disabled="busy"><span class="history-icon"><RotateCcw v-if="h.parent_id" :size="21"/><MessageCircle v-else :size="21"/></span><div><h3>{{h.title}} <span v-if="h.parent_id" class="tiny-tag">分支体验</span></h3><p>{{dateLabel(h.created_at)}}</p></div><span class="outcome-tag" :class="h.outcome">{{outcomeLabel(h.outcome)}}</span><ArrowUpRight :size="19"/></button></div><p class="history-footnote">记录保存在本机服务中；此列表保存在当前浏览器。导出复盘可以单独留存。</p></div>

      <div v-else-if="view==='studio'" class="page studio-page"><span class="eyebrow">CASE WORKSHOP</span><div class="simple-heading"><div><h1>一个框架，更多真实的思考。</h1><p>每位作者，把一个真实案例变成可以参与、查证和复盘的情境。</p></div><Code2 :size="48" :stroke-width="1.1"/></div><div class="studio-callout"><div><span class="tag">案例包机制</span><h2>从示范开始，写下你的情境。</h2><p>人物、节点、查证材料和复盘规则独立配置。新增案例无需复制整套应用。</p></div><a class="primary" href="/api/authoring/example" download>下载示范配置 <Download :size="18"/></a></div><div class="section-line"><h2>已接入的案例</h2><span>启动时完成结构校验</span></div><div v-for="c in authoring?.cases" :key="c.id" class="case-health"><div class="health-title"><span class="tool-icon"><FileText :size="22"/></span><div><h3>{{c.title}}</h3><p>{{c.id}} · v{{c.version}}</p></div><span class="validated"><Check :size="15"/>结构校验通过</span></div><div class="health-metrics"><span><b>{{c.nodes}}</b>剧情节点</span><span><b>{{c.endings}}</b>不同结局</span><span><b>{{c.source_count}}</b>案例来源</span></div></div><div class="section-line"><h2>一份案例包，包含什么？</h2></div><div class="author-steps"><div v-for="(name,i) in authoring?.pack_fields" :key="name"><span>{{String(i+1).padStart(2,'0')}}</span><h3>{{name}}</h3><p>{{['写清原案事实与教学改编，保留可核对的来源。','角色说了什么、材料来自哪里，都要保持一致。','每个关键动作有后续，核实与退出都有有效路径。','允许使用者主动寻找不同来源的信息。','将评价关联到实际动作，帮助理解替代选择。'][i]}}</p></div></div><div class="developer-note"><Info :size="19"/><p>新增案例：复制 <code>cases/service-call</code> 为独立目录，修改 <code>case.json</code> 中的唯一编号和内容，运行 <code>python validate_cases.py</code>，再重启服务。详细说明见项目中的 <code>案例开发指南.md</code>。</p></div></div>
    </main>

    <div class="modal-backdrop" v-if="consentCase" @click.self="!busy&&(consentCase=null)"><section class="modal start-modal" role="dialog" aria-modal="true" aria-labelledby="consent-title"><button class="modal-close icon-btn" aria-label="关闭" @click="consentCase=null" :disabled="busy"><X :size="21"/></button><span class="modal-symbol"><Fingerprint :size="31"/></span><span class="eyebrow">BEFORE YOU BEGIN</span><h2 id="consent-title">把自己放进这个下午。</h2><p>{{consentCase.brief}}</p><div class="consent-notes"><p><Check :size="16"/>你知道这是一次教学模拟，情节仍值得认真判断。</p><p><Check :size="16"/>所有操作发生在演练内，不使用真实个人信息。</p><p><Check :size="16"/>你可以随时暂停或退出，结束后查看完整复盘。</p></div><button class="primary full" @click="start" :disabled="busy">{{busy?'正在准备…':'我已了解，进入情境'}}<ArrowRight :size="18"/></button><span class="modal-foot">{{consentCase.duration}} · 不计时催促你的操作</span></section></div>
    <div class="modal-backdrop" v-if="confirmAction" @click.self="confirmAction=null"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><span class="modal-symbol"><Info :size="27"/></span><h2 id="confirm-title">确认这一步选择</h2><p>{{confirmAction.confirm}}</p><div class="modal-buttons"><button class="secondary" @click="confirmAction=null">再想一下</button><button class="primary" @click="confirmChoice">确认模拟选择 <ArrowRight :size="16"/></button></div></section></div>
    <div class="modal-backdrop tool-backdrop" v-if="openedTool" @click.self="openedTool=null"><section class="modal tool-modal" role="dialog" aria-modal="true" aria-labelledby="tool-title"><button class="modal-close icon-btn" aria-label="关闭资料" @click="openedTool=null"><X :size="21"/></button><span class="eyebrow">ANOTHER SOURCE OF INFORMATION</span><h2 id="tool-title">{{openedTool.title}}</h2><div class="tool-source"><FolderOpen :size="16"/>{{openedTool.source_label}}</div><dl class="tool-details"><div v-for="r in openedTool.rows" :key="r.label"><dt>{{r.label}}</dt><dd>{{r.value}}</dd></div></dl><p class="tool-finding">{{openedTool.finding}}</p><p>{{openedTool.body}}</p><button class="primary full" @click="openedTool=null">带着信息，回到对话 <ArrowRight :size="18"/></button></section></div>
  </div>
</template>
