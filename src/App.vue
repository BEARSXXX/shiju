<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ArrowRight, Check, ChevronRight, Code2, Download, FileText, Fingerprint, FolderOpen, Info, Layers3, Menu, Plus, X } from 'lucide-vue-next'
import HomeScreen from './HomeScreen.vue'
import TradeScene from './TradeScene.vue'
import ImmersiveScene from './ImmersiveScene.vue'
import type { Authoring, CaseInfo, OpenedTool, Session, TrainingResult } from './types'
type View = 'home' | 'play' | 'result' | 'studio'
const view = ref<View>('home'), cases = ref<CaseInfo[]>([]), current = ref<Session|null>(null)
const consentCase = ref<CaseInfo|null>(null), authoring = ref<Authoring|null>(null)
const openedTool = ref<OpenedTool|null>(null), result = ref<TrainingResult|null>(null)
const busy = ref(false), loading = ref(true), error = ref(''), mobileMenu = ref(false)
const modalOpen = computed(() => Boolean(consentCase.value))
let previousFocus: HTMLElement|null = null
let attemptId = ''
type Step = {action_id:string; text:string}
const steps: Step[] = []
class HttpError extends Error {
  constructor(readonly status:number, message:string) { super(message) }
}
function missingSession(e:unknown) { return e instanceof HttpError && e.status===404 }
async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const controller = new AbortController(), timer = window.setTimeout(() => controller.abort(), 20000)
  try {
    const response = await fetch('/api' + path, {method, headers: {'Content-Type': 'application/json'}, body: body ? JSON.stringify(body) : undefined, signal: controller.signal})
    const data = await response.json()
    if (!response.ok) throw new HttpError(response.status, typeof data.detail === 'string' ? data.detail : '请求未能完成，请重试。')
    return data as T
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('请求超时，请再试一次。')
    throw e
  } finally { clearTimeout(timer) }
}

function discard() {
  if (attemptId) void fetch('/api/sessions/' + attemptId, {method:'DELETE',keepalive:true}).catch(() => {})
  attemptId = ''
  steps.length = 0
  current.value = null
  openedTool.value = null
}
function navigate(v: View) {
  if (v === 'home' || v === 'studio') { discard(); result.value = null }
  view.value = v; mobileMenu.value = false; error.value = ''
  window.scrollTo(0,0)
  if (v === 'studio') api<Authoring>('/authoring').then(data => authoring.value = data).catch(showError)
}
function showError(e: unknown) { error.value = e instanceof Error ? e.message : '操作失败，请重试。' }
async function start() {
  if (!consentCase.value || busy.value) return
  busy.value=true
  try {
    current.value=await api<Session>('/sessions','POST',{case_id:consentCase.value.id})
    attemptId=current.value.id; consentCase.value=null; navigate('play')
  } catch(e) { showError(e) } finally { busy.value=false }
}
type ResponseState = Session | {status:'completed'; result:TrainingResult}
function accept(response: ResponseState) {
  if ('result' in response) { result.value=response.result; discard(); navigate('result'); return }
  current.value=response
  if (response.opened_tool) openedTool.value=response.opened_tool
}
function sendStep(session:Session, step:Step) {
  return api<ResponseState>('/sessions/'+session.id+'/actions','POST',{
    ...step, expected_revision:session.revision, request_id:crypto.randomUUID()
  })
}

// Replay only this open page's confirmed inputs against the same version of the case.
async function recover(previous:Session):Promise<Session|null> {
  let restored:Session
  try { restored=await api<Session>('/sessions','POST',{case_id:previous.case_id}) }
  catch(e) {
    if (!missingSession(e) || attemptId!==previous.id) throw e
    navigate('home')
    const catalogue=await api<CaseInfo[]>('/cases')
    if (view.value==='home') { cases.value=catalogue; error.value='案例已更新，请从首页选择当前案例。' }
    return null
  }
  let adopted=false
  try {
    if (attemptId!==previous.id) return null
    if (restored.case_version!==previous.case_version || steps.length!==previous.revision) {
      navigate('home')
      error.value='原会话已失效，当前剧本或步骤与页面不一致。请重新进入案例。'
      return null
    }
    for (const step of steps) {
      const response=await sendStep(restored,step)
      if (attemptId!==previous.id) return null
      if ('result' in response) throw new Error('原有步骤无法恢复，请从首页重新进入。')
      restored=response
    }
    current.value=restored
    attemptId=restored.id
    adopted=true
    return restored
  } finally {
    if (!adopted) void fetch('/api/sessions/'+restored.id,{method:'DELETE'}).catch(()=>{})
  }
}
async function submit(actionId: string, text = '') {
  if (!current.value || busy.value) return
  busy.value=true; error.value=''
  const step={action_id:actionId,text}
  let session=current.value
  try {
    let response:ResponseState
    try { response=await sendStep(session,step) }
    catch(e) {
      if (!missingSession(e) || attemptId!==session.id) throw e
      const restored=await recover(session)
      if (!restored) return
      session=restored
      response=await sendStep(session,step)
    }
    if (attemptId===session.id) { steps.push(step); accept(response) }
  } catch(e) {
    if (attemptId!==session.id) return
    showError(e)
    try {
      const fresh=await api<ResponseState>('/sessions/'+session.id)
      if (attemptId!==session.id) return
      if (!(e instanceof HttpError) && ('result' in fresh || fresh.revision===session.revision+1)) {
        steps.push(step)
        error.value=''
      }
      accept(fresh)
    } catch { /* A transient outage can be retried from the same screen. */ }
  } finally { busy.value=false }
}
watch(modalOpen, async (open) => {
  if (open) previousFocus = document.activeElement as HTMLElement
  await nextTick()
  if (open) document.querySelector<HTMLElement>('[role="dialog"] button, [role="dialog"] input')?.focus()
  else previousFocus?.focus({preventScroll:true})
})
function modalKeys(event: KeyboardEvent) {
  if (!modalOpen.value) return
  if (event.key === 'Escape' && !busy.value) { consentCase.value = null; openedTool.value = null }
  if (event.key === 'Tab') {
    const elements = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"] button:not(:disabled), [role="dialog"] a, [role="dialog"] input'))
    const first = elements[0], last = elements[elements.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }
}

function leavePage() { navigate('home'); consentCase.value=null }
onMounted(async () => {
  window.addEventListener('keydown',modalKeys)
  window.addEventListener('pagehide',leavePage)
  try { localStorage.removeItem('shiju-history'); localStorage.removeItem('shiju-active') } catch {}
  if (location.hash) window.history.replaceState(null, '', location.pathname + location.search)
  try { cases.value=await api<CaseInfo[]>('/cases') } catch(e) { showError(e) } finally { loading.value=false }
})
onUnmounted(() => { window.removeEventListener('pagehide',leavePage); window.removeEventListener('keydown',modalKeys) })
</script>
<template>
  <div class="app-shell" :class="{'in-play':view==='play','at-home':view==='home'}">
    <aside class="sidebar" :class="{expanded:mobileMenu}">
      <button class="brand" @click="navigate('home')" aria-label="识局首页"><span class="brand-mark"><Fingerprint :size="29" /></span><span>识局<small>SHIJU</small></span></button>
      <div class="workspace-label">反诈情境实验室 <span>β</span></div>
      <nav aria-label="主导航">
        <button :class="{active:view==='home'||view==='play'}" @click="navigate('home')"><Layers3 :size="19"/><span>情境演练</span><span class="nav-dot" v-if="view==='home'||view==='play'"></span></button>
        <button :class="{active:view==='studio'}" @click="navigate('studio')"><FolderOpen :size="19"/><span>案例工作台</span></button>
      </nav>
      <div class="side-note"><span class="little-line"></span><p>先停一下，<br>再看清一点。</p><span>每一次查证，都是主动权。</span></div>
      <div class="team"><span class="team-avatar">16</span><div>反诈宣传队<small>软件结构设计 · 课程项目</small></div></div>
    </aside>
    <main class="main">
      <header class="topbar"><button class="mobile-toggle icon-btn" aria-label="展开导航" @click="mobileMenu=!mobileMenu"><Menu :size="22"/></button><div class="breadcrumb">识局实验室 <ChevronRight :size="14"/> <span>{{view==='home'?'情境演练':view==='play'?'正在演练':view==='result'?'本次成绩':'案例工作台'}}</span></div><span class="top-status"><i></i>安全模拟环境</span></header>
      <div class="error-banner" v-if="error" role="alert"><Info :size="18"/><span>{{error}}</span><button @click="error=''" aria-label="关闭提示"><X :size="18"/></button></div>
      <div v-if="loading" class="loading-page"><span class="spinner"></span><p>正在准备情境…</p></div>

      <HomeScreen v-else-if="view==='home'" :cases="cases" :busy="busy" @start="consentCase=$event" />
      <TradeScene v-else-if="view==='play' && current && ['market','courtyard'].includes(current.scene.surface)" :session="current" :busy="busy" :tool="openedTool" :error="error" @action="submit" @leave="navigate('home')" @close-tool="openedTool=null" />
      <ImmersiveScene v-else-if="view==='play' && current" :key="current.id" :session="current" :busy="busy" :tool="openedTool" :error="error" @action="submit" @leave="navigate('home')" @close-tool="openedTool=null" />

      <div v-else-if="view==='result' && result" class="page review-page">
        <section class="review-hero" :class="result.verdict">
          <span class="result-label">本次演练得分</span>
          <div class="score-value" v-if="result.score !== null">{{result.score}} <small>/ 100 分</small></div>
          <div class="score-value" v-else>未评分</div>
          <h1 v-if="result.verdict">{{ {success:'防骗成功', partial:'部分止损', failure:'防骗失败'}[result.verdict] }}</h1>
          <p><strong>{{result.headline}}</strong> {{result.consequence}}</p>
        </section>
        <section class="score-details">
          <h2>得分依据</h2>
          <p v-if="result.score_reason">{{result.score_reason}}</p>
          <ul v-else-if="result.deductions.length"><li v-for="item in result.deductions" :key="item.reason"><b>−{{item.points}} 分</b> {{item.reason}}</li></ul>
          <p v-else>这次处理避开了本题的风险操作，保留全部 100 分。</p>
          <p v-if="result.score !== null">{{result.tip}}</p>
        </section>
        <section v-if="result.score !== null && result.sources?.length" class="score-details" aria-label="真实案例">
          <h2>真实案例</h2>
          <div v-for="s in result.sources" :key="s.url">
            <p v-if="s.summary">{{s.summary}}</p>
            <a :href="s.url" target="_blank" rel="noopener noreferrer">{{s.title}} ↗</a>
          </div>
        </section>
        <button class="primary" @click="navigate('home')">回到首页 <ArrowRight :size="18"/></button>
      </div>
      <div v-else-if="view==='studio'" class="page studio-page"><span class="eyebrow">CASE WORKSHOP</span><div class="simple-heading"><div><h1>一个框架，更多真实的思考。</h1><p>每位作者，把一个真实案例变成可以参与和查证的情境。</p></div><Code2 :size="48" :stroke-width="1.1"/></div><div class="studio-callout"><div><span class="tag">案例包机制</span><h2>从示范开始，写下你的情境。</h2><p>人物、节点、查证材料和评分规则独立配置。新增案例无需复制整套应用。</p></div><a class="primary" href="/api/authoring/example" download>下载示范配置 <Download :size="18"/></a></div><div class="section-line"><h2>已接入的案例</h2><span>启动时完成结构校验</span></div><div v-for="c in authoring?.cases" :key="c.id" class="case-health"><div class="health-title"><span class="tool-icon"><FileText :size="22"/></span><div><h3>{{c.title}}</h3><p>{{c.id}} · v{{c.version}}</p></div><span class="validated"><Check :size="15"/>结构校验通过</span></div><div class="health-metrics"><span><b>{{c.nodes}}</b>剧情节点</span><span><b>{{c.endings}}</b>不同结局</span><span><b>{{c.source_count}}</b>案例来源</span></div></div><div class="section-line"><h2>一份案例包，包含什么？</h2></div><div class="author-steps"><div v-for="(name,i) in authoring?.pack_fields" :key="name"><span>{{String(i+1).padStart(2,'0')}}</span><h3>{{name}}</h3><p>{{['写清原案事实与教学改编，保留可核对的来源。','角色说了什么、材料来自哪里，都要保持一致。','每个关键动作有后续，核实与退出都有有效路径。','允许使用者主动寻找不同来源的信息。','将评价关联到实际动作，帮助理解替代选择。'][i]}}</p></div></div><div class="developer-note"><Info :size="19"/><p>新增案例：复制 <code>cases/extra-700</code> 为独立目录，修改 <code>case.json</code> 中的唯一编号和内容，运行 <code>python validate_cases.py</code>，再重启服务。详细说明见项目中的 <code>案例开发指南.md</code>。</p></div></div>
    </main>

    <div class="modal-backdrop" v-if="consentCase" @click.self="!busy&&(consentCase=null)"><section class="modal start-modal" role="dialog" aria-modal="true" aria-labelledby="consent-title"><button class="modal-close icon-btn" aria-label="关闭" @click="consentCase=null" :disabled="busy"><X :size="21"/></button><span class="modal-symbol"><Fingerprint :size="31"/></span><span class="eyebrow">BEFORE YOU BEGIN</span><h2 id="consent-title">{{consentCase.title}}</h2><p>{{consentCase.brief}}</p><div class="consent-notes"><p><Check :size="16"/>你知道这是一次教学模拟，情节仍值得认真判断。</p><p><Check :size="16"/>所有操作发生在演练内，不使用真实个人信息。</p><p><Check :size="16"/>你可以随时暂停或退出，完成后立即查看本次得分。</p></div><button class="primary full" @click="start" :disabled="busy">{{busy?'正在准备…':'我已了解，进入情境'}}<ArrowRight :size="18"/></button><span class="modal-foot">{{consentCase.duration}} · 不计时催促你的操作</span></section></div>

  </div>
</template>
