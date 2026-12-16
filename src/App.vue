<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ArrowRight, Check, ChevronRight, Fingerprint, Info, Layers3, Menu, Wrench, X } from 'lucide-vue-next'
import HomeScreen from './HomeScreen.vue'
import ToolboxView from './toolbox/ToolboxView.vue'
import ScoreSummary from './ScoreSummary.vue'
import TradeScene from './TradeScene.vue'
import ImmersiveScene from './ImmersiveScene.vue'
import { api, HttpError, discardSession } from '@runtime'
import type { CaseInfo, OpenedTool, Session, TrainingResult } from './types'
const RentalScene = defineAsyncComponent(() => import('./rental/RentalScene.vue'))
const OnboardingDesk = defineAsyncComponent(() => import('./desktop/OnboardingDesk.vue'))
const OrderDesktop = defineAsyncComponent(() => import('./desktop/OrderDesktop.vue'))
type View = 'home' | 'play' | 'result' | 'toolbox'
const view = ref<View>('home'), cases = ref<CaseInfo[]>([]), current = ref<Session|null>(null)
const consentCase = ref<CaseInfo|null>(null)
const openedTool = ref<OpenedTool|null>(null), result = ref<TrainingResult|null>(null)
const reviewItems = computed(() => result.value?.review_points ?? result.value?.warning_signs ?? [])
const bestScores = ref<Record<string, number>>({})
const busy = ref(false), loading = ref(true), error = ref(''), mobileMenu = ref(false)
const modalOpen = computed(() => Boolean(consentCase.value))
let previousFocus: HTMLElement|null = null
let attemptId = ''
type Step = {action_id:string; text:string}
const steps: Step[] = []
function missingSession(e:unknown) { return e instanceof HttpError && e.status===404 }

function discard() {
  if (attemptId) void discardSession(attemptId)
  attemptId = ''
  steps.length = 0
  current.value = null
  openedTool.value = null
}
function navigate(v: View) {
  if (v === 'home') { discard(); result.value = null }
  view.value = v; mobileMenu.value = false; error.value = ''
  window.scrollTo(0,0)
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
  if ('result' in response) {
    result.value=response.result
    if (response.result.score !== null) {
      const {case_id, score} = response.result
      bestScores.value = {...bestScores.value, [case_id]:Math.max(bestScores.value[case_id] ?? 0, score)}
    }
    discard(); navigate('result'); return
  }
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
    if (!adopted) void discardSession(restored.id)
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
  <div class="app-shell" :class="{'in-play':view==='play','at-home':view==='home'||view==='result','at-toolbox':view==='toolbox'}">
    <aside class="sidebar" :class="{expanded:mobileMenu}">
      <button class="brand" @click="navigate('home')" aria-label="识局首页"><span class="brand-mark"><Fingerprint :size="29" /></span><span>识局<small>SHIJU</small></span></button>
      <div class="workspace-label">反诈情境实验室 <span>β</span></div>
      <nav aria-label="主导航" class="mode-switcher" :class="{ 'is-toolbox': view==='toolbox' }">
        <span class="nav-slider" :class="{ right: view==='toolbox' }" aria-hidden="true"></span>
        <button type="button" :aria-current="view==='home' ? 'page' : undefined" :class="{active:view==='home'||view==='play'||view==='result'}" @click="navigate('home')"><Layers3 :size="17"/><span>情境演练</span></button>
        <button type="button" :class="{active:view==='toolbox'}" :aria-current="view==='toolbox' ? 'page' : undefined" @click="navigate('toolbox')"><Wrench :size="17"/><span>反诈工具箱</span></button>
      </nav>
      <div class="side-note"><span class="little-line"></span><p>先停一下，<br>再看清一点。</p><span>每一次查证，都是主动权。</span></div>
      <div class="team"><span class="team-avatar">16</span><div>反诈宣传队<small>软件结构设计 · 课程项目</small></div></div>
    </aside>
    <main class="main">
      <header class="topbar"><button class="mobile-toggle icon-btn" aria-label="展开导航" @click="mobileMenu=!mobileMenu"><Menu :size="22"/></button><div class="breadcrumb">识局实验室 <ChevronRight :size="14"/> <span>{{view==='home'?'情境演练':view==='play'?'正在演练':view==='toolbox'?'反诈工具箱':'本次成绩'}}</span></div><span class="top-status"><i></i>{{view==='toolbox'?'本机工具':'安全模拟环境'}}</span></header>
      <div class="error-banner" v-if="error" role="alert"><Info :size="18"/><span>{{error}}</span><button @click="error=''" aria-label="关闭提示"><X :size="18"/></button></div>
      <Transition name="page-fade" mode="out-in">
        <div v-if="loading" key="loading" class="loading-page"><span class="spinner"></span><p>正在准备情境…</p></div>
        <HomeScreen v-else-if="view==='home'" key="home" :cases="cases" :busy="busy" :scores="bestScores" @start="consentCase=$event" />
        <ToolboxView v-else-if="view==='toolbox'" key="toolbox" @home="navigate('home')" />
        <RentalScene v-else-if="view==='play' && current?.case_id==='keys-in-hand'" :key="'play-' + current.id" :session="current" :busy="busy" :tool="openedTool" :error="error" @action="submit" @leave="navigate('home')" @close-tool="openedTool=null" />
        <OnboardingDesk v-else-if="view==='play' && current?.case_id==='onboarding-monday'" :key="'play-' + current.id" :session="current" :busy="busy" :tool="openedTool" :error="error" @action="submit" @leave="navigate('home')" @close-tool="openedTool=null" />
        <OrderDesktop v-else-if="view==='play' && current?.case_id==='order-from-last-year'" :key="'play-' + current.id" :session="current" :busy="busy" :tool="openedTool" :error="error" @action="submit" @leave="navigate('home')" @close-tool="openedTool=null" />
        <TradeScene v-else-if="view==='play' && current && ['market','courtyard'].includes(current.scene.surface)" :key="'play-' + current.id" :session="current" :busy="busy" :tool="openedTool" :error="error" @action="submit" @leave="navigate('home')" @close-tool="openedTool=null" />
        <ImmersiveScene v-else-if="view==='play' && current" :key="'play-' + current.id" :session="current" :busy="busy" :tool="openedTool" :error="error" @action="submit" @leave="navigate('home')" @close-tool="openedTool=null" />

        <div v-else-if="view==='result' && result" key="result" class="page review-page">
        <section class="review-hero" :class="result.verdict">
          <span class="result-label">本次演练得分</span>
          <div class="score-value" v-if="result.score !== null">{{result.score}} <small>/ 100 分</small></div>
          <div class="score-value" v-else>未评分</div>
          <h1 v-if="result.presentation?.status_label || result.verdict">{{ result.presentation?.status_label || (result.verdict ? {success:'防骗成功', partial:'部分止损', failure:'防骗失败'}[result.verdict] : '') }}</h1>
          <p><strong>{{result.headline}}</strong> {{result.consequence}}</p>
        </section>
        <section v-if="reviewItems.length" class="warning-signs" aria-labelledby="warning-title">
          <h2 id="warning-title">{{result.presentation?.review_title || '这次经历里，有哪些可疑点？'}}</h2>
          <p class="warning-intro">{{result.presentation?.review_intro || '有些信号出现在对话里，有些需要打开资料核对。单个细节未必说明是骗局，关键是它们是否能相互印证。'}}</p>
          <ol>
            <li v-for="(clue,i) in reviewItems" :key="clue.id">
              <span class="warning-index">{{String(i+1).padStart(2,'0')}}</span>
              <div><h3>{{clue.title}}</h3><p>{{clue.detail}}</p><p class="warning-source"><b>对应线索：</b>{{clue.source}}</p></div>
            </li>
          </ol>
        </section>
        <section class="score-details">
          <h2>得分依据</h2>
          <p v-if="result.score_reason">{{result.score_reason}}</p>
          <ul v-else-if="result.deductions.length"><li v-for="item in result.deductions" :key="item.reason"><b>−{{item.points}} 分</b> {{item.reason}}</li></ul>
          <p v-else>{{result.presentation?.score_fallback || '这次处理避开了本题的风险操作，保留全部 100 分。'}}</p>
          <p v-if="result.score !== null">{{result.tip}}</p>
        </section>
        <ScoreSummary :scores="bestScores" :available="cases.length" />
        <section v-if="result.sources?.length" class="score-details" :aria-label="result.presentation?.source_title || '真实案例'">
          <h2>{{result.presentation?.source_title || '真实案例'}}</h2>
          <div v-for="s in result.sources" :key="s.url">
            <p v-if="s.summary">{{s.summary}}</p>
            <a :href="s.url" target="_blank" rel="noopener noreferrer">{{s.title}} ↗</a>
          </div>
          <p v-if="result.adaptation"><strong>教学改编说明：</strong>{{result.adaptation}}</p>
        </section>
        <button class="primary" @click="navigate('home')">回到首页 <ArrowRight :size="18"/></button>
      </div>
      </Transition>
    </main>

    <Transition name="modal-fade">
      <div class="modal-backdrop" v-if="consentCase" @click.self="!busy&&(consentCase=null)"><section class="modal start-modal" role="dialog" aria-modal="true" aria-labelledby="consent-title"><button class="modal-close icon-btn" aria-label="关闭" @click="consentCase=null" :disabled="busy"><X :size="21"/></button><span class="modal-symbol"><Fingerprint :size="31"/></span><span class="eyebrow">{{consentCase.id==="keys-in-hand"?"墨尔本 · 新学期前":"BEFORE YOU BEGIN"}}</span><h2 id="consent-title">{{consentCase.title}}</h2><p>{{consentCase.brief}}</p><div v-if="consentCase.id==='keys-in-hand'" class="consent-notes"><p><Check :size="16"/>今天的安排：与带看人许明实地看房。</p><p><Check :size="16"/>见面地点：公寓楼下一楼，物业办公室的对面。</p><p><Check :size="16"/>你可以自己走动、观察，再决定是否签下这间房。</p></div><div v-else class="consent-notes"><p><Check :size="16"/>你知道这是一次教学模拟，情节仍值得认真判断。</p><p><Check :size="16"/>所有操作发生在演练内，不使用真实个人信息。</p><p><Check :size="16"/>你可以随时暂停或退出，完成后立即查看本次得分。</p></div><button class="primary full" @click="start" :disabled="busy">{{busy?'正在准备…':'我已了解，进入情境'}}<ArrowRight :size="18"/></button><span class="modal-foot">{{consentCase.duration}} · 不计时催促你的操作</span></section></div>
    </Transition>

  </div>
</template>
