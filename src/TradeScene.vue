<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowLeft, ArrowUpRight, ChevronRight, FileText, Landmark, MapPin, Pause, ShoppingBag, X } from 'lucide-vue-next'
import CourtyardArt from './CourtyardArt.vue'
import type { Session, OpenedTool } from './types'

const props = defineProps<{session:Session; busy:boolean; tool:OpenedTool|null; error:string}>()
const emit = defineEmits<{action:[id:string]; leave:[]; 'close-tool':[]}>()
const paused = ref(false)
const sheet = ref<HTMLDialogElement|null>(null)
watch(()=>Boolean(props.tool || paused.value), async open=>{
  await nextTick()
  if(open && !sheet.value?.open) sheet.value?.showModal()
})
const transcript = ref<HTMLElement|null>(null)
const outside = computed(()=>props.session.scene.surface === 'courtyard')
const thread = computed(()=>props.session.messages.filter(m=>m.channel === props.session.scene.channel && m.role !== 'system'))
const speech = computed(()=>thread.value[thread.value.length-1])
const speaker = computed(()=>props.session.actors[speech.value?.actor ?? 'self'])
const choices = computed(()=>props.session.actions.filter(a=>a.id !== 'stop'))
const stop = computed(()=>props.session.actions.find(a=>a.id === 'stop'))
watch(()=>props.session.revision, async ()=>{
  await nextTick()
  if (transcript.value) transcript.value.scrollTop = transcript.value.scrollHeight
})
</script>
<template>
<section class="trade" :class="{outside}">
  <header class="bar"><span><MapPin :size="18"/> {{session.scene.chapter}}</span><time>{{session.scene.clock}}</time><button @click="paused=true"><Pause :size="16"/>暂停</button></header>
  <div class="set">
    <div v-if="outside" class="landscape"><CourtyardArt :speaker="speech.actor ?? ''"/></div>
    <div v-else class="market-sign"><ShoppingBag :size="37"/><div><small>我的闲置</small><h2>自用手机</h2><strong>¥9,300</strong></div></div>
    <div class="panel" :class="{conversation:!outside}">
      <div v-if="!outside" class="channel"><span class="avatar">山</span><div><strong>山禾</strong><small>商品会话</small></div></div>
      <div v-if="!outside" class="messages" ref="transcript" role="log" aria-live="polite">
        <p v-for="m in thread" :key="m.id" :class="{mine:m.role==='user'}">{{m.text}}</p>
        <div v-if="session.tools.some(t=>t.id==='bank')" class="deposit"><Landmark :size="18"/><span>银行入账 <b>+10,000.00</b></span></div>
      </div>
      <div v-else :key="speech.id" class="speech" aria-live="polite"><b>{{speaker.name}}</b><p>{{speech.text}}</p></div>
      <div class="tools"><button v-for="t in session.tools" :key="t.id" :disabled="busy" @click="emit('action','tool:'+t.id)"><FileText :size="15"/>{{t.title}}</button></div>
      <div class="options"><button v-for="a in choices" :key="a.id" :disabled="busy" @click="emit('action',a.id)">{{a.label}}<ChevronRight :size="18"/></button></div>
      <button v-if="stop" class="hold" :disabled="busy" @click="emit('action',stop.id)">{{stop.label}}</button>
    </div>
  </div>
  <p v-if="error" role="alert" class="issue">{{error}}</p>
  <dialog v-if="tool || paused" ref="sheet" aria-label="现场面板" class="veil" @cancel.prevent="tool ? emit('close-tool') : paused=false">
    <article v-if="tool"><button class="close" autofocus aria-label="关闭资料" @click="emit('close-tool')"><X/></button><small>{{tool.source_label}}</small><h2>{{tool.title}}</h2><dl><template v-for="row in tool.rows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.value}}</dd></template></dl><p>{{tool.body}}</p><button class="resume" @click="emit('close-tool')"><ArrowLeft :size="17"/>回到现场</button></article>
    <article v-else><h2>暂停在这里</h2><button class="resume" autofocus @click="paused=false">继续体验 <ArrowUpRight :size="18"/></button><button class="quit" @click="emit('leave')">退出本次，回到首页</button></article>
  </dialog>
</section>
</template>
<style scoped>
.trade{background:#1e302e;color:#fff7e8;min-height:100dvh;font-family:system-ui,"Microsoft YaHei",sans-serif}.bar{display:flex;align-items:center;gap:1rem;padding:12px clamp(14px,4vw,70px);background:#182b29;color:#fff5e5;font-size:17px}.bar span,.bar button,.tools button,.resume{display:inline-flex;align-items:center;gap:7px}.bar time{color:#e0ccb0}.bar button{margin-left:auto;background:transparent;color:inherit;border:1px solid #78847a;border-radius:30px;padding:7px 15px}
.set{min-height:calc(100dvh - 65px);background:radial-gradient(ellipse at 18% 15%,#786249,#243937 64%);display:grid;grid-template-columns:minmax(160px,280px) minmax(290px,460px);justify-content:center;align-content:center;align-items:center;gap:clamp(24px,5vw,90px);padding:25px}.market-sign{display:flex;align-items:flex-start;gap:17px;color:#fff3db}.market-sign small,.channel small{display:block;font-size:16px}.market-sign h2{font-size:clamp(28px,4vw,52px);margin:8px 0}.market-sign strong{color:#eed4a7;font-size:26px}
.panel{color:#243935;background:#faf6ed;border:1px solid #d7cbb7;border-radius:18px;padding:clamp(16px,2vw,26px);box-shadow:0 12px 55px #15242133}.conversation{background:#f4f0e7}.channel{display:flex;align-items:center;gap:12px;padding-bottom:13px;border-bottom:1px solid #cfcbbf}.avatar{display:grid;place-items:center;width:44px;height:44px;border-radius:14px;background:#52746a;color:white}.channel strong{font-size:21px}.channel small{color:#596a60}.messages{min-height:144px;max-height:31dvh;overflow:auto;padding:14px 0;display:flex;flex-direction:column;gap:12px}.messages p{align-self:flex-start;margin:0;background:white;padding:10px 14px;border-radius:4px 14px 14px;font-size:18px;line-height:1.5;max-width:92%}.messages p.mine{align-self:flex-end;background:#d9e8d8}.deposit{background:#e8dec7;border-radius:9px;padding:12px;display:flex;align-items:center;gap:12px}.deposit b{margin-left:6px}
.tools{display:flex;gap:9px;flex-wrap:wrap;margin:12px 0}.tools button,.hold,.quit{font:inherit;font-size:16px;background:transparent;color:#4c6059;border:0}.tools button{padding:7px 10px;border:1px solid #b2b9a8;border-radius:18px}.options{display:grid;gap:7px}.options button,.resume,.quit{min-height:44px}.options button{display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;font:inherit;font-size:18px;border:1px solid #bdc8ba;border-radius:9px;background:#fffdf7;padding:9px 14px;color:#24493e}.options button:hover,.options button:focus-visible{background:#e0ebdc}.hold{margin-top:8px;padding:5px}.trade button{cursor:pointer}.trade button:disabled{opacity:.6}.outside .set{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:0;padding:0 0 24px;background:#293c39}.landscape{height:clamp(230px,49dvh,580px);background:#bac6ad;overflow:hidden}.outside .panel{position:relative;width:min(800px,calc(100% - 32px));margin:-30px auto 0}.outside .options{grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr))}.speech{animation:arrive .22s ease-out}.speech b{display:inline-block;background:#355b4c;color:white;border-radius:5px;padding:3px 12px;font-size:17px}.speech p{font-size:clamp(19px,2vw,24px);line-height:1.55;margin:8px 0}.veil{position:fixed;inset:0;width:100%;max-width:none;height:100%;max-height:none;background:#102420bb;border:0;padding:18px;display:grid;place-items:center;z-index:140}.veil article{position:relative;background:#fffaf0;color:#263c35;border-radius:17px;padding:28px;width:min(420px,100%)}.veil .close{position:absolute;right:12px;top:12px;border:0;background:none}.veil dl{display:grid;grid-template-columns:auto 1fr;gap:12px}.veil dd{text-align:right;margin:0}.veil p{line-height:1.65}.resume{background:#365c4d;color:white;border:0;border-radius:9px;padding:9px 16px}.quit{display:block;margin-top:10px}.issue{position:fixed;top:50px;right:12px;background:#fff1ca;color:#473820;padding:10px;z-index:145}@keyframes arrive{from{transform:translateY(4px)}}
@media(max-width:650px){.set{grid-template-columns:minmax(0,440px);gap:14px;padding:14px;align-content:start}.market-sign{align-items:center}.market-sign div{display:flex;align-items:baseline;gap:12px}.market-sign small{display:none}.market-sign h2{font-size:23px}.market-sign strong{font-size:17px}.market-sign svg{width:23px}.landscape{height:32dvh;min-height:185px}.outside .panel{width:calc(100% - 18px);margin-top:-14px}.bar{font-size:16px}.messages{max-height:30dvh}}
@media(prefers-reduced-motion:reduce){.speech{animation:none}}
</style>
