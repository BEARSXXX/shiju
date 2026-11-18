<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowLeft, ChevronRight, ClipboardList, CreditCard, Landmark, MapPin, MessageCircle, ShoppingBag, X } from 'lucide-vue-next'
import PhoneFrame from './PhoneFrame.vue'
import SceneStage from './SceneStage.vue'
import type { OpenedTool, Session } from './types'

type Pane = 'home' | 'thread' | 'market' | 'bank' | 'detail'
const props = defineProps<{session:Session; paused:boolean; tool:OpenedTool|null; busy:boolean; error:string; field:boolean; noticeDismissed:boolean}>()
const emit = defineEmits<{action:[id:string]; homeScene:[]; pause:[]; 'close-tool':[]; 'dismiss-notice':[]}>()
const outsideReply = computed(()=>props.session.scene.chapter.startsWith('一楼'))
const inRoom = computed(()=>!outsideReply.value && !props.field)
const phoneOpen = ref(!inRoom.value)
const packed = computed(()=>props.session.phase==='friend_enroute' || Boolean(bankNotice.value))
const downstairs = computed(()=>props.session.actions.find(a=>['door','go_check','go_unpaid'].includes(a.id)))
const pane = ref<Pane>(outsideReply.value && !props.field ? 'thread' : 'home')
const previous = ref<Pane>('home')
const requested = ref('')
const scroll = ref<HTMLElement|null>(null)
const messages = computed(()=>props.session.messages.filter(m=>m.channel==='market' && m.role!=='system'))
const lastBuyer = computed(()=>messages.value.filter(m=>m.role==='actor').at(-1)?.text)
const bankNotice = computed(()=>props.session.messages.filter(m=>m.channel==='bank_alert').at(-1))
const deposit = computed(()=>props.session.tools.find(t=>t.id==='bank'))
const showBankNotice = computed(()=>Boolean(bankNotice.value && deposit.value && !deposit.value.viewed && !props.noticeDismissed))
const price = computed(()=>props.session.tools.find(t=>t.id==='listing')?.preview)
const replies = computed(()=>props.session.actions.filter(a=>a.id!=='stop'))
const fieldMessage = computed(()=>replies.value.find(a=>a.kind==='message_buyer'))
const origin = computed(()=>props.tool?.source_label || '')
function go(to:Pane) {
  if(props.busy) return
  if(props.tool) emit('close-tool')
  pane.value=to
}
function read(id:string) {
  if(props.busy) return
  if(pane.value!=='detail') previous.value=pane.value
  requested.value=id
  pane.value='detail'
  emit('close-tool')
  emit('action','tool:'+id)
}
const recordTitle = computed(()=>props.session.tools.find(t=>t.id===requested.value)?.title)
watch([pane,()=>messages.value.length,showBankNotice],async ()=>{
  await nextTick()
  if(pane.value==='thread' && scroll.value) scroll.value.scrollTop=scroll.value.scrollHeight
},{immediate:true})
</script>
<template>
  <div class="world trade-world" :class="{'room-world':inRoom,'room-overview':inRoom&&!phoneOpen}">
    <div v-if="inRoom" class="room-stage-wrap"><SceneStage mode="room" exploring :can-leave="Boolean(downstairs)" @door="downstairs && emit('action',downstairs.id)" :packed="packed" :paused="paused || busy" :phone-open="phoneOpen" @pick-phone="phoneOpen=true"/></div>
    <template v-else><div class="world-grain"></div><div class="window-light"></div><div class="desk-edge"></div></template>
    <header class="world-nav"><button @click="emit('pause')"><ArrowLeft :size="17"/>暂停</button><span>{{session.scene.day}} · {{outsideReply || field?'单元门口':'家中'}}</span><button v-if="field" @click="emit('homeScene')">收起手机</button><button v-else-if="inRoom&&phoneOpen" @click="phoneOpen=false">放下手机</button><span v-else class="simulation-label">情境演练</span></header>
    <aside v-show="!inRoom || !phoneOpen" class="world-caption"><span class="scene-index">{{session.scene.clock}} · {{outsideReply || field?'单元门口':'家中'}}</span><h1>{{session.title}}</h1><p>{{outsideReply || field?'纸袋还在手里。':'把旧手机卖出去。'}}</p><span class="caption-line"></span><small>{{outsideReply || field?'取手机的人还在台阶旁等你。':'手机、原盒、充电线都在桌上。'}}</small></aside>
    <div v-if="inRoom&&!phoneOpen" class="room-action">
      <p>{{packed?'纸袋已经装好，看看山禾还有没有留言。':'桌上的手机亮了一下，有人发来了消息。'}}</p>
      <button @click="phoneOpen=true"><MessageCircle :size="22"/>拿起手机<ChevronRight :size="19"/></button>
      <button v-if="downstairs" class="leave-room" :disabled="busy" @click="emit('action',downstairs.id)"><MapPin :size="20"/>带上纸袋，下楼</button>
    </div>
    <PhoneFrame v-show="!inRoom || phoneOpen" :clock="session.scene.clock" :wallpaper="pane==='home'" :error="error" @home="go('home')">
      <Transition name="notice">
        <aside v-if="showBankNotice && bankNotice" class="ledger-notice" aria-label="银行通知">
          <button class="notice-open" aria-label="收款明细" :disabled="busy" @click="read('bank')">
            <span class="notice-icon"><Landmark :size="21"/></span>
            <span class="notice-copy" role="status"><strong>我的银行 <small>· 动账通知</small></strong><span>{{bankNotice.text}}</span></span>
          </button>
          <button class="notice-dismiss" aria-label="关闭到账通知" @click="emit('dismiss-notice')"><X :size="17"/></button>
        </aside>
      </Transition>
      <div v-if="pane==='home'" class="os-home">
        <div class="wallpaper-art" aria-hidden="true">
          <div class="wallpaper-ridge ridge-one"></div><div class="wallpaper-ridge ridge-two"></div><div class="wallpaper-ridge ridge-three"></div>
        </div>
        <div class="os-date">{{session.scene.day}} · 下午</div><div class="os-clock">{{session.scene.clock}}</div>
        <button class="notification-preview" aria-label="打开买家留言" @click="go('thread')"><span class="app-icon mini green"><MessageCircle :size="21"/></span><div><strong>山禾 <small>闲置集市</small></strong><p>{{lastBuyer}}</p></div></button>
        <div class="os-apps">
          <button @click="go('market')"><span class="app-icon amber"><ShoppingBag/></span>闲置集市</button>
          <button @click="go('thread')"><span class="app-icon green"><MessageCircle/></span>消息</button>
          <button @click="go('bank')"><span class="app-icon blue"><Landmark/></span>我的银行</button>
        </div>
        <button v-if="field" class="field-return" @click="emit('homeScene')">放回口袋，继续当面谈</button>
      </div>
      <template v-else-if="pane==='thread'">
        <header class="mobile-bar"><button aria-label="返回手机桌面" @click="go('home')"><ArrowLeft/></button><b>山禾</b><button @click="go('market')" aria-label="打开闲置集市"><ShoppingBag/></button></header>
        <button class="item-strip" @click="read('listing')"><span class="mini-handset"></span><span>自用手机 <strong>{{price}}</strong></span><ChevronRight :size="17"/></button>
        <div class="phone-scroll chat-log" ref="scroll" role="log" aria-label="交易消息"><template v-for="(m,index) in messages" :key="m.id"><div class="day" v-if="index===0 || m.day!==messages[index-1].day">{{m.day}} · 商品会话</div><div class="line" :class="{mine:m.role==='user'}"><i>{{m.role==='user'?'我':'山'}}</i><p>{{m.text}}</p></div></template></div>
        <div class="reply-tray">
          <div v-if="!field" class="quick-replies"><button v-for="a in replies" :key="a.id" :disabled="busy" @click="emit('action',a.id)"><span class="reply-label"><CreditCard v-if="a.kind==='receiving_card'" :size="21" aria-hidden="true"/>{{a.label}}</span><ChevronRight :size="16"/></button><button v-if="!session.scene.hide_stop" class="stop-trade" :disabled="busy" @click="emit('action','stop')">暂缓交易</button></div>
          <div v-else class="quick-replies">
            <button v-if="fieldMessage" :disabled="busy" @click="emit('action',fieldMessage.id)">给山禾发消息 <ChevronRight :size="16"/></button>
            <button @click="emit('homeScene')">收起手机，回到现场</button>
          </div>
        </div>
      </template>
      <template v-else-if="pane==='market' || pane==='bank'">
        <header class="mobile-bar"><button aria-label="返回手机桌面" @click="go('home')"><ArrowLeft/></button><b>{{pane==='market'?'闲置集市':'我的银行'}}</b><span></span></header>
        <div class="phone-scroll app-body">
          <template v-if="pane==='market'"><h2>我发布的</h2><button class="sale-card" @click="read('listing')"><div class="product-art"><span class="handset"></span></div><span>自用手机 <strong>{{price}}</strong><small>在售 · 同城自提</small></span></button><button class="row" @click="read('order')"><ClipboardList/>卖出订单<ChevronRight/></button><button class="row" @click="go('thread')"><MessageCircle/>买家消息<ChevronRight/></button></template>
          <template v-else><small>我的账户 · 交易记录</small><h2>今日明细</h2><button v-if="deposit" class="row bank-row" @click="read('bank')"><Landmark/><span>转账入账 <strong>{{deposit.preview}}</strong></span><ChevronRight/></button><p v-else class="empty">今日暂无入账记录</p></template>
        </div>
      </template>
      <template v-else>
        <header class="mobile-bar"><button aria-label="返回上一页" @click="go(previous)"><ArrowLeft/></button><b>{{recordTitle}}</b><span></span></header>
        <div class="phone-scroll app-body" v-if="tool"><small>{{origin}}</small><figure v-if="requested==='listing'" class="listing-photo" aria-label="手机正面示意，右上角有一道浅划痕"><div class="glass-corner"><i></i></div><figcaption>右上角 · 侧光近照示意</figcaption></figure>
          <h2>{{requested==='bank'?deposit?.preview:requested==='order'?'暂无已付款订单':'自用手机'}}</h2>
          <dl><div v-for="r in tool.rows" :key="r.label"><dt>{{r.label}}</dt><dd>{{r.value}}</dd></div></dl><p>{{tool.body}}</p>
          <button class="row" @click="go('thread')"><MessageCircle/>返回买家会话<ChevronRight/></button>
          <button v-if="field" class="row" @click="emit('homeScene')"><MapPin/>回到现场<ChevronRight/></button>
        </div><div v-else class="app-body"><p>{{busy?'正在读取…':'记录尚未打开。'}}</p><button v-if="!busy" class="row" @click="read(requested)">重新读取</button></div>
      </template>
    </PhoneFrame>
  </div>
</template>
<style scoped>
.room-stage-wrap{position:absolute;inset:0;z-index:0}
.room-world{background:#d4d4bc!important}
.room-world .world-nav{z-index:35;background:#24372fe8;box-shadow:0 1px 0 #ffffff20}
.room-world .world-caption{top:90px;left:4%;width:min(330px,40%);z-index:2;color:#284437;background:#fff9e4e8;border:1px solid #e2d7bf;border-radius:16px;padding:18px 22px;transform:none;pointer-events:none}
.room-world .world-caption .scene-index,.room-world .world-caption p,.room-world .world-caption small{color:#4d6656}
.trade-world.room-world .world-caption h1{color:#294738;font-size:clamp(24px,2.3vw,32px);letter-spacing:1px;margin:12px 0}
.room-world .world-caption p{margin-bottom:10px}.room-world .caption-line{display:none}
.room-action{position:absolute;z-index:3;bottom:28px;right:24px;left:auto;transform:none;width:min(330px,calc(100% - 190px));text-align:center;padding:16px 20px;border-radius:18px;background:#fff9e9ed;box-shadow:0 10px 40px #24372f25;color:#284437}
.room-action p{margin:0 0 12px;font-size:16px;line-height:1.5}
.room-action button{display:flex;gap:12px;align-items:center;justify-content:center;background:#345d4d;color:#fff8e9;border:1px solid #345d4d;border-radius:12px;min-height:52px;width:100%;font:inherit;font-size:19px}
.room-action .leave-room{margin-top:8px;background:#e7d6b6;color:#284437;border-color:#d8c29c}.room-world :deep(.phone-stage){z-index:5;position:relative}
.room-world:has(.phone-stage:not([style*="display: none"])) .room-stage-wrap{filter:brightness(.65)}
@media(max-width:790px){.room-overview .world-caption{display:block;top:65px;left:16px;width:calc(100% - 32px);max-width:340px;padding:12px 16px}.room-overview .world-caption h1{font-size:25px;margin:5px 0}.room-overview .world-caption p{display:none}.room-overview .world-caption small{font-size:15px}.room-action{bottom:20px;right:12px;padding:12px;width:min(280px,calc(100% - 160px))}.room-action p{font-size:14px}.room-action button{font-size:16px;gap:5px}}
@media(max-width:480px){.room-world .world-nav>button{font-size:14px;min-height:32px}.room-world{min-height:100dvh}}

.ledger-notice {
  flex:none; display:flex; align-items:center; margin:2px 9px 6px; border:1px solid #cad9d3;
  border-radius:17px; background:#f0f5f2; color:#233d32; box-shadow:0 3px 10px #162c271b;
}
.notice-open,.notice-dismiss {background:transparent;color:inherit;min-height:44px}
.notice-open {display:flex;flex:1;min-width:0;align-items:center;gap:10px;padding:9px 4px 9px 12px;text-align:left;border-radius:17px}
.notice-icon {display:grid;place-items:center;flex:none;width:32px;height:32px;border-radius:9px;background:#386781;color:white}
.notice-copy {display:grid;gap:2px;font-size:15px;line-height:1.4}
.notice-copy strong {font-size:16px}
.notice-copy small {font-size:14px;font-weight:500}
.notice-dismiss {width:44px;flex:none;display:grid;place-items:center;border-radius:50%;color:#50675c}
.notice-enter-active {transition:transform .22s ease-out,opacity .22s ease-out}
.notice-enter-from {transform:translateY(-12px);opacity:0}
@media(prefers-reduced-motion:reduce){.notice-enter-active{transition:none}}
.reply-label{display:inline-flex;gap:8px;align-items:center}.reply-label svg{flex:none}
.trade-world .os-apps{grid-template-columns:repeat(3,1fr)}
.trade-world .os-home{overflow-x:hidden;overflow-y:auto;scrollbar-width:none}
.trade-world .os-home::-webkit-scrollbar{display:none}
.wallpaper-art{position:absolute;inset:0;overflow:hidden;z-index:-1;pointer-events:none}
.trade-world .world-caption h1{font-size:clamp(25px,3vw,48px)}
.field-return{display:flex;align-items:center;justify-content:center;gap:6px;padding:7px 12px;border-radius:18px;font-size:15px}.field-return{background:#ffffffdd;color:#274641;margin:22px auto}.item-strip,.row,.sale-card{display:flex;align-items:center;gap:12px;background:#fff;width:100%;text-align:left;color:#233e3a}.item-strip{padding:8px 18px;border-bottom:1px solid #d9dfd6;font-size:16px}.item-strip strong{margin-left:6px}.item-strip svg,.row>svg:last-child{margin-left:auto;width:17px}.mini-handset,.handset{display:block;width:19px;height:30px;border-radius:5px;background:linear-gradient(135deg,#78948e,#364e49);border:1px solid #485c55}.chat-log{background:#f1f1eb;padding:14px 13px}.day{text-align:center;color:#66736c;font-size:15px;margin-bottom:15px}.line{display:flex;align-items:flex-start;gap:8px;margin:12px 0}.line.mine{flex-direction:row-reverse}.line i{background:#517267;color:white;font-size:15px;border-radius:8px;padding:6px;font-style:normal}.line p{background:white;color:#223730;padding:9px 12px;border-radius:3px 13px 13px;font-size:var(--message-size,18px);line-height:1.5;margin:0}.line.mine p{background:#d7ead4}.line.mine i{background:#707d87}.reply-tray{background:#fafbf8;border-top:1px solid #d2dbd2;padding:7px 10px;max-height:44%;overflow:auto;flex-shrink:0}.quick-replies .stop-trade{color:#526a62;background:transparent;min-height:34px;justify-content:center}
.app-body{padding:20px;color:#304741;background:#f9faf7}.app-body h2{font-size:26px;margin:14px 0}.app-body small,.app-body p,.app-body dt,.app-body dd{font-size:16px;line-height:1.55}.app-body dl{margin:18px 0}.app-body dl>div{display:flex;gap:10px;justify-content:space-between;padding:10px 0;border-bottom:1px solid #dae1d9}.app-body dd{margin:0;text-align:right}.row{margin-top:10px;padding:12px;border:1px solid #d4dfd6;border-radius:12px;font-size:17px}.row strong,.sale-card strong,.sale-card small{display:block}.bank-row strong{color:#2d7158}.sale-card{border-radius:14px;overflow:hidden;padding:12px;font-size:18px}.sale-card small{color:#617362}.product-art{display:grid;place-items:center;width:80px;height:90px;background:linear-gradient(145deg,#e6dcc4,#c3cdbf);border-radius:10px}.large{width:100%;height:120px;margin-top:12px}.handset{width:35px;height:65px;transform:rotate(-12deg);box-shadow:5px 5px 8px #35434038;position:relative}.handset:before{content:'';position:absolute;top:5px;left:5px;width:6px;height:6px;background:#202b29;border-radius:100%;box-shadow:0 8px #202b29}.large .handset{transform:rotate(-12deg) scale(1.35)}.empty{padding:24px 0;color:#66736d}
.listing-photo{height:135px;position:relative;overflow:hidden;margin:14px 0;background:linear-gradient(120deg,#d3c8ae,#b1c1b6);border-radius:12px}
.glass-corner{position:absolute;right:16%;top:22%;width:70%;height:135%;border:4px solid #4f5759;border-radius:24px;background:linear-gradient(123deg,#273238 28%,#566769 67%,#303b40 84%);transform:rotate(-9deg);box-shadow:3px 4px 7px #30383044}
.glass-corner i{position:absolute;right:12%;top:15%;width:24%;height:1.5px;transform:rotate(-36deg);background:linear-gradient(90deg,transparent,#cbd4cf,transparent)}
.listing-photo figcaption{position:absolute;left:10px;bottom:8px;padding:2px 8px;background:#23352fe6;color:white;font-size:14px;border-radius:4px}
</style>
