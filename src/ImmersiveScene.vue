<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, BatteryFull, Check, ChevronRight, Cloud, FileText, Home, LockKeyhole, MessageCircle, MoreHorizontal, Phone, PhoneOff, Search, Shield, Signal, Smartphone, Wifi, X } from 'lucide-vue-next'
import PhoneFrame from './PhoneFrame.vue'
import type { Action, OpenedTool, Session } from './types'
const props = defineProps<{ session: Session; busy: boolean; tool: OpenedTool | null; error: string }>()
const emit = defineEmits<{ action: [id: string, text?: string]; leave: []; 'close-tool': [] }>()
type Pane = 'story' | 'home' | 'messages' | 'thread' | 'service' | 'help' | 'tool' | 'notes' | 'calls'
type ThreadChannel = 'sms' | 'chat'
const archiveChannel = ref<ThreadChannel>('sms')
const hasServiceApp = computed(() => 'service' in props.session.actors)
const threadNames = computed(() => ({sms: hasServiceApp.value ? '澄云服务联络 · 短信' : '短信记录', chat: hasServiceApp.value ? '业务会话' : '会话记录'}))
const pane = ref<Pane>('story'), toolId = ref(''), previousPane = ref<Pane>('service'), draft = ref('')
const pause = ref(false), consent = ref<Action | null>(null), captions = ref(true), serviceTab = ref('home')
const chat = ref<HTMLElement | null>(null), visibleCount = ref(props.session.messages.length), typing = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
const scene = computed(() => props.session.scene || {surface:'chat',channel:'chat',clock:'16:42',chapter:'故事进行中'})
const actor = computed(() => { const m = [...props.session.messages].reverse().find(m => m.actor && !['system','self'].includes(m.actor)); return props.session.actors[m?.actor || 'service'] })
const surface = computed(() => scene.value.surface)
const isCall = computed(() => ['incoming','call'].includes(surface.value))
const isPaper = computed(() => ['document','form','permission','receipt'].includes(surface.value))
const actions = computed(() => props.session.actions.filter(a => a.id !== 'stop' && a.id !== 'verified_stop'))
const toolChoices = computed(() => (props.session.scene?.quick_tools || [])
  .filter(choice => props.session.tools.some(tool => tool.id === choice.tool)))
const toolBackLabel = computed(() => {
  if (previousPane.value !== 'story') return '返回应用'
  return surface.value === 'sms' ? '返回短信' : '返回会话'
})
const callReplies = computed(() => actions.value.filter(a => a.kind !== 'hangup'))
const verified = computed(() => props.session.actions.find(a => a.id === 'verified_stop'))
const readingArchive = computed(() => pane.value === 'thread')
const displayChannel = computed(() => readingArchive.value ? archiveChannel.value : scene.value.channel)
const smsThread = computed(() => displayChannel.value === 'sms')
const delivered = computed(() => props.session.messages.slice(0, visibleCount.value))
const messages = computed(() => delivered.value.filter(m => m.role !== 'system' && (m.channel || 'chat') === displayChannel.value))
const inbox = computed(() => {
  const previews = new Map<ThreadChannel, string>()
  for (const message of delivered.value) {
    if (message.role !== 'actor') continue
    const channel = message.channel === 'notification' ? 'sms' : message.channel || 'chat'
    if (channel === 'sms' || channel === 'chat') {
      previews.delete(channel)
      previews.set(channel, message.text)
    }
  }
  return [...previews].reverse()
})
const notification = computed(() => props.session.messages.filter(m => m.channel === 'notification' && m.role === 'actor').at(-1))
const callTranscript = computed(() => props.session.messages
  .filter(m => m.channel === 'call' && m.role === 'actor')
  .filter((m, index) => m.surface ? m.surface === 'call' : index > 0))
const latestCard = computed(() => [...props.session.messages].reverse().find(m => m.card)?.card)
const ready = computed(() => !props.busy && !typing.value)
const selected = ref(false)
const modalOpen = computed(() => Boolean(pause.value || consent.value))
const pendingDraft = ref('')
const dialog = ref<HTMLElement | null>(null)
let previousFocus: HTMLElement | null = null
watch(modalOpen, async open => {
  if(open) previousFocus = document.activeElement as HTMLElement
  await nextTick()
  if(open) dialog.value?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({preventScroll:true})
  else previousFocus?.focus({preventScroll:true})
})
watch(() => props.busy, (busy,wasBusy) => {
  if(wasBusy && !busy && pendingDraft.value) {
    if(!props.error && draft.value === pendingDraft.value) draft.value=''
    pendingDraft.value=''
  }
})
async function scrollChat() { await nextTick(); chat.value?.scrollTo({top:chat.value.scrollHeight,behavior:'smooth'}) }
watch(() => props.session.messages.length, (count, old) => {
  clearTimeout(timer)
  if(count <= old) { visibleCount.value=count; typing.value=false; return }
  visibleCount.value=old; typing.value=true
  const reveal = () => { visibleCount.value++; void scrollChat(); if(visibleCount.value < count) timer=setTimeout(reveal,650); else typing.value=false }
  timer=setTimeout(reveal,350)
})
watch(() => [surface.value, props.session.phase], ([nextSurface, phase], previous) => {
  if (previous && previous[0] === nextSurface && previous[1] === phase) return
  if (props.session.scene?.entry_pane === 'services') {
    serviceTab.value = 'mine'
    pane.value = 'service'
  } else {
    pane.value = 'story'
  }
  selected.value = false
  void scrollChat()
}, {immediate:true})
watch(pane, scrollChat)
onUnmounted(() => clearTimeout(timer))
function choose(a: Action) { if(a.confirm) consent.value=a; else emit('action',a.id) }
function hangUp() {
  const ending = actions.value.find(action => action.kind === 'hangup')
  if (ending) choose(ending)
  else pause.value = true
}
function openTool(id: string, from: Pane = 'service') { if(props.busy) return; toolId.value=id; previousPane.value=from; pane.value='tool'; emit('close-tool'); emit('action','tool:'+id) }
function send() { if(draft.value.trim() && ready.value) { pendingDraft.value=draft.value; emit('action','system:say',draft.value) } }
function toStory() { pane.value='story'; void scrollChat() }
function openThread(channel: ThreadChannel) {
  if (channel === 'sms' && surface.value === 'sms_alert') {
    const read = actions.value.find(a => a.id === 'open_sms' || a.id === 'read_notice')
    if (read) choose(read)
    else toStory()
    return
  }
  if (channel === scene.value.channel && !isPaper.value) {
    toStory()
    return
  }
  archiveChannel.value = channel
  pane.value = 'thread'
}
function pauseKeys(e: KeyboardEvent) {
  if(!modalOpen.value) return
  if(e.key==='Escape') { pause.value=false; consent.value=null }
  if(e.key==='Tab') {
    const controls = Array.from(dialog.value?.querySelectorAll<HTMLElement>('button:not(:disabled)') || [])
    const first=controls[0], last=controls.at(-1)
    if(e.shiftKey && document.activeElement===first) {e.preventDefault();last?.focus()}
    else if(!e.shiftKey && document.activeElement===last) {e.preventDefault();first?.focus()}
  }
}
window.addEventListener('keydown',pauseKeys)
onUnmounted(() => window.removeEventListener('keydown',pauseKeys))
</script>

<template>
  <div class="world" :class="{'material-story':!hasServiceApp}">
    <div class="world-grain"></div><div class="window-light"></div><div class="desk-edge"></div>
    <header class="world-nav"><button @click="pause=true"><ArrowLeft :size="17"/> 暂停</button><span>识局 <i></i> 交互叙事</span><span class="simulation-label">虚构情境 · 教学模拟</span></header>
    <aside class="world-caption"><span class="scene-index">{{scene.chapter}}</span><h1>{{session.title}}</h1><p>只是想把一件小事<br>处理完。</p><span class="caption-line"></span><small>{{scene.day || '周二'}} · {{Number(scene.clock.split(':')[0]) < 12 ? '上午' : Number(scene.clock.split(':')[0]) >= 18 ? '傍晚' : '下午'}}<br>{{hasServiceApp?'你的手机亮了起来。':'你打开了当前会话。'}}</small></aside>
    <div class="desk-props" aria-hidden="true"><div class="coffee"><div></div><span></span></div><div class="notebook"><span>THIS AFTERNOON</span><p>一些尚未完成的小事。</p><i></i><i></i><i></i><b>{{scene.clock}}</b></div><div class="pen"></div></div>
    <PhoneFrame :clock="scene.clock" :error="error" :wallpaper="pane==='home'||(pane==='story'&&isCall)" :call-theme="pane==='story'&&isCall" @home="pane='home'">
      <div v-if="pane==='home'" class="os-home">
        <div class="wallpaper-ridge ridge-one"></div><div class="wallpaper-ridge ridge-two"></div><div class="wallpaper-ridge ridge-three"></div>
        <div class="os-date">{{hasServiceApp?'星期二，11 月 10 日':(scene.day || '今天')}}</div><div class="os-clock">{{scene.clock}}</div><div class="os-weather"><Cloud :size="18"/> 多云 · 18°</div>
        <button class="notification-preview" @click="toStory"><span class="app-icon mini green"><MessageCircle :size="20"/></span><div><strong>{{isCall?'电话':actor?.name}}<small>现在</small></strong><p>{{isCall?'有一通联系正在等待处理':session.messages.filter(m=>m.role==='actor').at(-1)?.text}}</p></div></button>
        <div class="os-apps"><button @click="pane='messages'"><span class="app-icon green"><MessageCircle/></span>消息</button><button @click="pane='service';serviceTab='home'"><span class="app-icon blue"><Cloud v-if="hasServiceApp"/><FileText v-else/></span>{{hasServiceApp?'澄云生活':'资料夹'}}</button><button @click="pane='notes'"><span class="app-icon amber"><FileText/></span>备忘录</button><button @click="pane='calls'"><span class="app-icon slate"><Phone/></span>电话</button></div>
        <div class="os-dock"><button @click="pane='calls'" aria-label="打开电话"><span class="app-icon green"><Phone/></span></button><button @click="pane='messages'" aria-label="打开消息"><span class="app-icon green"><MessageCircle/></span></button><button @click="pane='service';serviceTab='home'" :aria-label="hasServiceApp?'打开澄云生活':'打开资料夹'"><span class="app-icon blue"><Cloud v-if="hasServiceApp"/><FileText v-else/></span></button></div>
      </div>

      <template v-else-if="pane==='story' && isCall">
        <div class="call-view"><div class="call-source">{{surface==='incoming'?'来电':'通话中 · 文字字幕'}}</div><div class="caller-symbol"><Phone :size="36" :stroke-width="1.4"/></div><h2>澄云服务联络</h2><p>未存入通讯录</p><div v-if="surface==='incoming'" class="incoming-rings"><i></i><i></i><i></i></div>
          <div v-else class="call-transcript" ref="chat"><template v-if="captions"><div v-for="m in messages" :key="m.id" :class="m.role"><small>{{m.role==='user'?'你':'对方'}}</small><p>{{m.text}}</p></div><span v-if="typing" class="call-typing">···</span></template><p v-else class="caption-off">通话字幕已收起</p></div>
          <div v-if="surface==='incoming'" class="call-pickup"><button v-for="a in actions" :key="a.id" @click="choose(a)" :disabled="!ready" :class="a.id==='answer'?'answer':'decline'"><span><Phone v-if="a.id==='answer'" :size="28"/><PhoneOff v-else :size="28"/></span>{{a.label}}</button></div>
          <template v-else><div class="call-choices"><button v-for="a in callReplies" :key="a.id" @click="choose(a)" :disabled="!ready">{{a.label}}<ArrowRight :size="15"/></button></div><div class="call-tools"><button @click="captions=!captions">{{captions?'收起字幕':'显示字幕'}}</button><button class="hangup" @click="hangUp" :disabled="busy" aria-label="挂断电话"><PhoneOff :size="24"/></button><button @click="pane='home'">手机桌面</button></div></template>
        </div>
      </template>

      <template v-else-if="pane==='story' && surface==='sms_alert'">
        <section class="sms-arrival" aria-labelledby="call-ended-title">
          <header><PhoneOff :size="24"/><h2 id="call-ended-title">{{session.phase}}</h2></header>
          <div class="arrival-clock">{{scene.clock}}</div>
          <article class="arrival-card">
            <div class="arrival-sender"><MessageCircle :size="21"/>新短信</div>
            <h3>澄云服务联络</h3>
            <p>{{notification?.text}}</p>
            <div class="arrival-actions">
              <button v-for="a in actions" :key="a.id" @click="choose(a)" :disabled="busy">{{a.label}}</button>
            </div>
          </article>
        </section>
      </template>

      <template v-else-if="pane==='story' && isPaper">
        <div class="mobile-bar"><button @click="pane='messages'" aria-label="返回消息"><ArrowLeft :size="21"/></button><span>{{surface==='document'?'服务通知':'业务处理'}}</span><MoreHorizontal :size="20"/></div>
        <div class="phone-scroll portal-page"><div class="portal-origin"><LockKeyhole :size="12"/> {{surface==='document'?'会话中的附件':'会话内业务页面'}}</div><div class="portal-logo"><Cloud :size="26"/><span>澄云服务</span></div>
          <template v-if="surface==='receipt'"><div class="receipt-check"><Check :size="36"/></div><h2>意向已登记</h2><p>取消意向已提交，服务状态尚未变更。</p><div class="receipt-number">服务项目：账户保障服务<br>处理意向：不再保留</div></template>
          <template v-else><span class="portal-category">{{latestCard?.eyebrow}}</span><h2>{{latestCard?.title}}</h2><dl><div v-for="r in latestCard?.rows" :key="r.label"><dt>{{r.label}}</dt><dd>{{r.value}}</dd></div></dl><p class="portal-note">{{latestCard?.note}}</p><label v-if="surface==='form'" class="form-selection"><input type="checkbox" v-model="selected"/>我希望登记取消这项服务的意向</label></template>
          <div class="portal-actions"><button v-for="(a,i) in actions" :key="a.id" @click="choose(a)" :disabled="!ready||(surface==='form'&&a.kind!=='dismiss'&&!selected)" :class="{primary:i===0}">{{a.label}}</button></div>
        </div>
      </template>

      <template v-else-if="pane==='story' || readingArchive">
        <div class="mobile-bar" :class="{'sms-bar':smsThread}"><button @click="pane='messages'" aria-label="返回会话列表"><ArrowLeft :size="21"/></button><div><b>{{smsThread?'澄云服务联络':readingArchive ? threadNames.chat : actor?.name}}</b><small>{{smsThread?'短信':surface==='support'?'澄云生活 · 应用内':'消息'}}</small></div><MoreHorizontal :size="21"/></div>
        <div class="phone-chat" :class="{'sms-thread':smsThread}" ref="chat"><div v-if="!readingArchive" class="thread-time">{{scene.day || '周二'}} {{scene.clock}}</div><div v-if="!readingArchive && surface==='handoff'" class="contact-handoff"><span class="app-icon blue"><MessageCircle/></span><b>业务处理 · 周先生</b></div><div v-for="m in messages" :key="m.id" :class="['phone-message',m.role]"><span v-if="m.role==='actor' && !smsThread" class="phone-avatar" :style="{background:session.actors[m.actor!]?.color}">{{session.actors[m.actor!]?.initial}}</span><div><small v-if="m.role==='actor' && !smsThread">{{session.actors[m.actor!]?.name}}</small><p>{{m.text}}</p><div v-if="m.card" class="inline-document"><FileText :size="21"/><b>{{m.card.title}}</b><span v-for="r in m.card.rows" :key="r.label">{{r.label}}：{{r.value}}</span></div></div></div><div v-if="!readingArchive && (typing||busy)" class="phone-typing"><i></i><i></i><i></i></div></div>
        <div v-if="!readingArchive" class="reply-tray"><div class="quick-replies"><button v-for="a in actions" :key="a.id" @click="choose(a)" :disabled="!ready">{{a.label}}<ChevronRight :size="14"/></button><button v-for="choice in toolChoices" :key="choice.tool" @click="openTool(choice.tool,'story')" :disabled="!ready">{{choice.label}}<ChevronRight :size="14"/></button></div><form v-if="!['handoff','sms'].includes(surface)" @submit.prevent="send" class="phone-composer"><input v-model="draft" maxlength="400" placeholder="输入消息…" aria-label="输入消息" :disabled="!ready"/><button :disabled="!draft.trim()||!ready" aria-label="发送消息"><ArrowRight :size="19"/></button></form></div>
      </template>

      <template v-else-if="pane==='messages'">
        <div class="mobile-bar"><button @click="pane='home'" aria-label="返回桌面"><ArrowLeft :size="21"/></button><b>消息</b><MoreHorizontal :size="21"/></div>
        <div class="phone-scroll conversation-list">
          <button v-for="[channel, preview] in inbox" :key="channel" :aria-label="threadNames[channel]" @click="openThread(channel)" :disabled="busy">
            <span class="app-icon" :class="channel==='sms'?'green':'blue'"><MessageCircle/></span>
            <div><b>{{threadNames[channel]}}</b><p>{{preview}}</p></div>
          </button>
          <button v-if="isPaper" @click="toStory"><span class="app-icon slate"><FileText/></span><div><b>返回当前办理页面</b><p>{{session.phase}}</p></div></button>
          <button v-if="session.tools.some(t=>t.id==='receipt')" @click="openTool('receipt','messages')"><span class="app-icon slate"><FileText/></span><div><b>取消意向登记回执</b><p>业务处理会话</p></div></button>
          <button v-if="session.tools.some(t=>t.id==='friend')" @click="openTool('friend','messages')"><span class="friend-avatar">林</span><div><b>小林</b><p>晚点一起吃饭吗？</p></div><small>16:40</small></button>
          <button v-if="session.tools.some(t=>t.id==='attachment')" @click="openTool('attachment','messages')"><span class="app-icon slate"><FileText/></span><div><b>服务通知</b><p>账户保障服务周期提醒</p></div><small>今天</small></button>
        </div>
      </template>

      <template v-else-if="pane==='service' && hasServiceApp"><div class="mobile-bar cloud-bar"><button @click="pane='home'" aria-label="返回桌面"><ArrowLeft :size="21"/></button><b><Cloud :size="21"/> 澄云生活</b><MoreHorizontal :size="21"/></div><div class="phone-scroll service-app"><template v-if="serviceTab==='home'"><div class="service-greeting"><small>让日常，轻松一点。</small><h2>下午好，阿然</h2><span>今天也要照顾好自己。</span></div><div class="life-card"><span>城市生活</span><h3>慢一点，<br>去感受生活。</h3><div class="life-sun"></div><div class="life-hill"></div></div><div class="service-shortcuts"><button @click="serviceTab='mine'"><Shield/>我的服务</button><button @click="openTool('bill')" v-if="session.tools.some(t=>t.id==='bill')"><FileText/>账单</button><button @click="pane='help'"><MessageCircle/>帮助中心</button></div><div class="service-recent"><h3>最近使用</h3><p>城市通行 <span>昨天</span></p><p>生活缴费 <span>上周</span></p></div></template><template v-else><div class="account-profile"><span>然</span><div><h2>阿然</h2><p>普通账户 · 已登录</p></div></div><div class="service-menu"><button @click="openTool('account')"><Shield :size="20"/><span>账户保障</span><small>已开启</small><ChevronRight :size="17"/></button><button @click="openTool('bill')" v-if="session.tools.some(t=>t.id==='bill')"><FileText :size="20"/><span>账单与订阅</span><ChevronRight :size="17"/></button><button @click="pane='help'"><MessageCircle :size="20"/><span>帮助中心</span><ChevronRight :size="17"/></button></div></template></div><div class="service-tabs"><button :class="{active:serviceTab==='home'}" @click="serviceTab='home'"><Home :size="20"/>首页</button><button :class="{active:serviceTab==='mine'}" @click="serviceTab='mine'"><Smartphone :size="20"/>我的</button></div></template>

      <template v-else-if="pane==='service'"><div class="mobile-bar"><button @click="pane='home'" aria-label="返回桌面"><ArrowLeft :size="21"/></button><b>资料夹</b><FileText :size="20"/></div><div class="phone-scroll help-app"><h2>这次经历的材料</h2><p>这里只显示已经收到的资料。查看不会代你签约或付款。</p><button v-for="item in session.tools" :key="item.id" @click="openTool(item.id,'service')" :disabled="busy">{{item.title}}<ChevronRight :size="18"/></button><button class="support-entry" @click="toStory">回到当前会话</button></div></template>

      <template v-else-if="pane==='help'"><div class="mobile-bar"><button @click="pane='service'" aria-label="返回澄云生活"><ArrowLeft :size="21"/></button><b>帮助中心</b><span></span></div><div class="phone-scroll help-app"><h2>有什么可以帮你？</h2><div class="help-search"><Search :size="16"/>服务与账户常见问题</div><h3>账户与服务</h3><button @click="openTool('official','help')">账户保障是否收费？<ChevronRight :size="18"/></button><button @click="openTool('account','help')">查看我开通的服务<ChevronRight :size="18"/></button><button v-if="verified" class="support-entry" @click="emit('action',verified.id)"><MessageCircle :size="19"/>联系应用内客服</button><p>在本应用内核对你的账户与业务记录。</p></div></template>

      <template v-else-if="pane==='tool'"><div class="mobile-bar"><button @click="pane=previousPane" :aria-label="toolBackLabel"><ArrowLeft :size="21"/></button><b>{{tool?.title||'正在打开'}}</b><span></span></div><div class="phone-scroll record-page" :class="{friend:toolId==='friend'}"><template v-if="tool&&!busy"><div class="record-source">{{tool.source_label}}</div><template v-if="toolId==='friend'"><div class="friend-bubble">{{tool.body}}</div></template><template v-else><div class="record-symbol"><Shield v-if="toolId==='account'||toolId==='official'" :size="30"/><FileText v-else :size="30"/></div><h2>{{tool.title}}</h2><dl><div v-for="r in tool.rows" :key="r.label"><dt>{{r.label}}</dt><dd>{{r.value}}</dd></div></dl><p class="record-finding">{{tool.finding}}</p><p>{{tool.body}}</p><button v-if="toolId==='official'&&verified" class="support-entry" @click="emit('action',verified.id)"><MessageCircle :size="18"/>联系应用内客服</button></template></template><div v-else-if="error&&!busy" class="phone-loading tool-load-error"><p>资料暂时没有打开。</p><button class="support-entry" @click="openTool(toolId,previousPane)">重新读取</button><button @click="pane=previousPane">{{toolBackLabel}}</button></div><div v-else class="phone-loading" role="status">正在读取…</div></div></template>

      <template v-else-if="pane==='calls' && !hasServiceApp"><div class="mobile-bar"><button @click="pane='home'" aria-label="返回桌面"><ArrowLeft :size="21"/></button><b>电话</b><span></span></div><div class="phone-scroll call-history"><h2>最近通话</h2><p>这次经历没有电话记录。</p><button class="support-entry" @click="toStory">回到当前会话</button></div></template>

      <template v-else-if="pane==='calls'"><div class="mobile-bar"><button @click="pane='home'" aria-label="返回桌面"><ArrowLeft :size="21"/></button><b>电话</b><span></span></div><div class="phone-scroll call-history"><h2>最近通话</h2><div class="call-history-row"><span class="app-icon green"><Phone :size="22"/></span><div><b>澄云服务联络</b><p>{{surface==='incoming'?'来电中':surface==='call'?'通话中':callTranscript.length?'已接通':'未接通'}} · 今天 16:42</p></div></div><button class="support-entry" @click="toStory">{{isCall?'回到这通电话':'查看后续消息'}}</button><div class="history-transcript" v-if="!isCall && callTranscript.length"><h3>通话记录</h3><p v-for="m in callTranscript" :key="m.id">{{m.text}}</p></div></div></template>
      <template v-else-if="pane==='notes' && !hasServiceApp"><div class="mobile-bar"><button @click="pane='home'" aria-label="返回桌面"><ArrowLeft :size="21"/></button><b>备忘录</b><FileText :size="19"/></div><div class="phone-scroll notes-app"><small>{{scene.day}} {{scene.clock}}</small><h2>这次经历</h2><p>{{session.brief}}</p><button class="support-entry" @click="toStory">回到当前会话</button></div></template>

      <template v-else-if="pane==='notes'"><div class="mobile-bar"><button @click="pane='home'" aria-label="返回桌面"><ArrowLeft :size="21"/></button><b>备忘录</b><FileText :size="19"/></div><div class="phone-scroll notes-app"><small>今天 16:30</small><h2>今天的小事</h2><p>整理一下手机里的订阅和账单。</p><p>回小林的消息。</p><p>晚上记得把窗台上的植物浇水。</p><span>有空的时候，慢慢来。</span></div></template>

    </PhoneFrame>
    <div class="world-foot"><span>没有倒计时。按你的节奏来。</span><button @click="pause=true">暂停与退出</button></div>
    <div v-if="pause||consent" class="scene-overlay" @click.self="pause=false;consent=null"><section ref="dialog" role="dialog" aria-modal="true" aria-labelledby="scene-dialog-title"><span>{{consent?'本次模拟选择':'暂时离开这段经历'}}</span><h2 id="scene-dialog-title">{{consent?'确认模拟操作':'故事会停在这里。'}}</h2><p>{{consent?.confirm||'可以继续这次体验，也可以退出。退出后不保留进度。'}}</p><template v-if="pause"><button class="scene-primary" @click="pause=false">继续体验</button><button v-if="session.actions.some(a=>a.id==='stop')" @click="pause=false;emit('action','stop')" :disabled="busy">结束并查看结果</button><button @click="emit('leave')">退出本次，回到首页</button></template><template v-else><button class="scene-primary" @click="consent&&emit('action',consent.id);consent=null">确认模拟选择</button><button @click="consent=null">返回</button></template></section></div>
  </div>
</template>

<style scoped>
.material-story .world-caption h1{font-size:clamp(28px,2.8vw,40px);letter-spacing:1px}
.material-story .reply-tray{max-height:44%;min-height:0;display:flex;flex-direction:column}
.material-story .quick-replies{min-height:0;overflow-y:auto;scrollbar-width:thin}
.material-story .quick-replies>button,.material-story .phone-composer{flex-shrink:0}
</style>
