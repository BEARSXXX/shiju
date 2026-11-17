<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowUpRight, ChevronRight, MapPin, Pause, Smartphone } from 'lucide-vue-next'
import TradePhone from './TradePhone.vue'
import CourtyardArt from './CourtyardArt.vue'
import type { Session, OpenedTool } from './types'

const props = defineProps<{session:Session; busy:boolean; tool:OpenedTool|null; error:string}>()
const emit = defineEmits<{action:[id:string]; leave:[]; 'close-tool':[]}>()
const paused = ref(false)
const sheet = ref<HTMLDialogElement|null>(null)
watch(paused, async open=>{
  await nextTick()
  if(open && !sheet.value?.open) sheet.value?.showModal()
})
const pocketOpen = ref(false)
function putAway() {
  pocketOpen.value=false
  emit('close-tool')
}
const outside = computed(()=>props.session.scene.surface === 'courtyard')
const thread = computed(()=>props.session.messages.filter(m=>m.channel === props.session.scene.channel && m.role !== 'system'))
const speech = computed(()=>thread.value[thread.value.length-1])
const sellerReply = computed(()=>{
  const previous = thread.value.at(-2)
  return previous?.role === 'user' ? previous : null
})
const speaker = computed(()=>props.session.actors[speech.value?.actor ?? 'self'])
const handover = computed(()=>props.session.actions.find(a=>a.kind==='hand_over'))
const handed = computed(()=>props.session.scene.handset_holder==='friend')
const choices = computed(()=>props.session.actions.filter(a=>a.id !== 'stop' && a.kind!=='hand_over'))
const stop = computed(()=>props.session.actions.find(a=>a.id === 'stop'))
watch(outside, putAway)
</script>
<template>
<TradePhone v-if="!outside || pocketOpen" :session="session" :tool="tool" :field="outside" :busy="busy" :error="error" @pause="paused=true" @action="emit('action',$event)" @home-scene="putAway" @close-tool="emit('close-tool')"/>
<section v-else class="trade outside">
  <header class="bar"><span><MapPin :size="18"/> {{session.scene.chapter}}</span><time>{{session.scene.day}} {{session.scene.clock}}</time><button @click="paused=true"><Pause :size="16"/>暂停</button></header>
  <div class="set">
    <div class="landscape">
      <div class="exchange" aria-live="polite">
        <div v-if="sellerReply" :key="sellerReply.id" class="bubble seller-line"><b>你</b><p>{{sellerReply.text}}</p></div>
        <div v-if="speech.actor!=='self'" :key="speech.id" class="bubble speech" :class="speech.actor">
          <b>{{speaker.name}}</b><p>{{speech.text}}</p>
        </div>
        <p v-else class="stage-direction">{{speech.text}}</p>
      </div>
      <div class="meeting-picture">
        <div class="picture-art">
          <CourtyardArt :speaker="speech.actor ?? ''" :received="handed"/>
          <div class="cast-labels" aria-hidden="true"><span>你 · 卖家</span><span>{{session.actors.light.name}}</span></div>
        </div>
        <button v-if="handover" class="handset-action" :disabled="busy" @click="emit('action',handover.id)"><Smartphone :size="17"/>{{handover.label}}</button>
        <span v-else-if="handed" class="handset-status" role="status">手机已递给对方</span>
      </div>
    </div>
    <div class="panel">
      <section v-if="speech.card" class="shown-chat" :aria-label="speech.card.title">
        <small>{{speech.card.eyebrow}}</small>
        <h2>{{speech.card.title}}</h2>
        <dl><div v-for="row in speech.card.rows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.value}}</dd></div></dl>
      </section>
      <div v-if="!handed" class="tools"><button @click="pocketOpen=true"><Smartphone :size="16"/>掏出手机</button></div>
      <div class="options"><button v-for="a in choices" :key="a.id" :disabled="busy" @click="emit('action',a.id)">{{a.label}}<ChevronRight :size="18"/></button></div>
      <button v-if="stop && !session.scene.hide_stop" class="hold" :disabled="busy" @click="emit('action',stop.id)">{{stop.label}}</button>
    </div>
  </div>
  <p v-if="error" role="alert" class="issue">{{error}}</p>
</section>
<dialog v-if="paused" ref="sheet" aria-label="暂停" class="veil" @cancel.prevent="paused=false">
  <article><h2>暂停在这里</h2><button class="resume" autofocus @click="paused=false">继续体验 <ArrowUpRight :size="18"/></button><button class="quit" @click="emit('leave')">退出本次，回到首页</button></article>
</dialog>
</template>
<style scoped>
.shown-chat{background:#edf2ed;border:1px solid #c3d1c7;border-radius:14px;padding:14px 16px;max-width:34rem}
.shown-chat small,.shown-chat dt{color:#4b6357;font-size:1rem}
.shown-chat h2{font-size:1.2rem;margin:2px 0 10px}
.shown-chat dl{margin:0;display:grid;gap:9px}
.shown-chat dd{background:#fff;color:#233b30;border-radius:8px;margin:3px 0 0;padding:6px 10px;width:fit-content;font-size:1.05rem}
.trade{background:#1e302e;color:#fff7e8;min-height:100dvh;font-family:system-ui,"Microsoft YaHei",sans-serif}.bar{display:flex;align-items:center;gap:1rem;padding:12px clamp(14px,4vw,70px);background:#182b29;color:#fff5e5;font-size:17px}.bar span,.bar button,.tools button,.resume{display:inline-flex;align-items:center;gap:7px}.bar time{color:#e0ccb0}.bar button{margin-left:auto;background:transparent;color:inherit;border:1px solid #78847a;border-radius:30px;padding:7px 15px}
.set{min-height:calc(100dvh - 65px);background:radial-gradient(ellipse at 18% 15%,#786249,#243937 64%);display:grid;grid-template-columns:minmax(160px,280px) minmax(290px,460px);justify-content:center;align-content:center;align-items:center;gap:clamp(24px,5vw,90px);padding:25px}.panel{color:#243935;background:#faf6ed;border:1px solid #d7cbb7;border-radius:18px;padding:clamp(16px,2vw,26px);box-shadow:0 12px 55px #15242133}.tools{display:flex;gap:9px;flex-wrap:wrap;margin:12px 0}.tools button,.hold,.quit{font:inherit;font-size:16px;background:transparent;color:#4c6059;border:0}.tools button{padding:7px 10px;border:1px solid #b2b9a8;border-radius:18px}.options{display:grid;gap:7px}.options button,.resume,.quit{min-height:44px}.options button{display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;font:inherit;font-size:18px;border:1px solid #bdc8ba;border-radius:9px;background:#fffdf7;padding:9px 14px;color:#24493e}.options button:hover,.options button:focus-visible{background:#e0ebdc}.hold{margin-top:8px;padding:5px}.trade button{cursor:pointer}.trade button:disabled{opacity:.6}.outside .set{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:0;padding:0 0 24px;background:#293c39}.outside .panel{position:relative;width:min(980px,calc(100% - 32px));margin:10px auto 0}.outside .options{grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr))}.speech{animation:arrive .22s ease-out}.veil{position:fixed;inset:0;width:100%;max-width:none;height:100%;max-height:none;background:#102420bb;border:0;padding:18px;display:grid;place-items:center;z-index:140}.veil article{position:relative;background:#fffaf0;color:#263c35;border-radius:17px;padding:28px;width:min(420px,100%)}.veil .close{position:absolute;right:12px;top:12px;border:0;background:none}.veil dl{display:grid;grid-template-columns:auto 1fr;gap:12px}.veil dd{text-align:right;margin:0}.veil p{line-height:1.65}.resume{background:#365c4d;color:white;border:0;border-radius:9px;padding:9px 16px}.quit{display:block;margin-top:10px}.issue{position:fixed;top:50px;right:12px;background:#fff1ca;color:#473820;padding:10px;z-index:145}@keyframes arrive{from{transform:translateY(4px)}}
@media(max-width:650px){.set{grid-template-columns:minmax(0,440px);gap:14px;padding:14px;align-content:start}.market-sign{align-items:center}.market-sign div{display:flex;align-items:baseline;gap:12px}.market-sign small{display:none}.market-sign h2{font-size:23px}.market-sign strong{font-size:17px}.market-sign svg{width:23px}.outside .panel{width:calc(100% - 18px);margin-top:8px}.bar{font-size:16px}.messages{max-height:30dvh}}
@media(prefers-reduced-motion:reduce){.speech{animation:none}}

.landscape {
  position:relative;
  width:min(100%, 980px);
  margin:0 auto;
  background:linear-gradient(120deg,#c4d4c3,#eadab9);
}
.landscape .courtyard-art {width:100%;height:auto;aspect-ratio:1000/395}
.meeting-picture,.picture-art { position:relative }
.handset-action,.handset-status {
  position:absolute;top:65%;left:50%;transform:translate(-50%,-50%);
  display:inline-flex;align-items:center;gap:5px;white-space:nowrap;padding:7px 12px;
  border:1px solid #526654;border-radius:20px;background:#fffaf0;color:#203c32;font:inherit;
}
.handset-action {min-height:42px;box-shadow:0 2px 6px #26382c36}
.handset-action:hover,.handset-action:focus-visible {background:#e3efde}
.handset-status {background:#e2efdf;font-size:.94rem}
.exchange {
  display:grid;
  grid-template-columns:1fr 1fr;
  align-items:end;
  gap:3%;
  padding:clamp(12px,2vh,22px) 2% 0;
}
.bubble {
  --bubble-color:#fffaf0;
  position:relative;
  min-width:0;
  margin:0;
  padding:8px clamp(10px,1.4vw,17px);
  border-radius:15px;
  background:var(--bubble-color);
  color:#263b35;
  box-shadow:0 2px 5px #364a3924;
}
.bubble::after {
  content:'';
  position:absolute;
  bottom:-10px;
  left:var(--tail);
  border-style:solid;
  border-width:11px 10px 0 0;
  border-color:var(--bubble-color) transparent transparent transparent;
}
.bubble b {display:block;font-size:.9rem;color:#426453}
.bubble p {margin:2px 0 0;font-size:clamp(16px,1.8vw,21px);line-height:1.45}
.seller-line {grid-column:1;grid-row:1;--tail:63%;--bubble-color:#e2efdf}
.speech {grid-column:2;grid-row:1;--tail:36%}
.stage-direction {grid-column:1 / -1;margin:0;padding:6px 12px;color:#283d34;font-size:clamp(16px,1.7vw,20px);line-height:1.5}
.seller-line ~ .stage-direction {grid-column:2}
.cast-labels span {
  position:absolute;bottom:1%;transform:translateX(-50%);padding:2px 8px;
  border-radius:1em;background:#293e36eb;color:white;font-size:clamp(13px,1.5vw,16px);white-space:nowrap;
}
.cast-labels span:nth-child(1){left:31.5%}
.cast-labels span:nth-child(2){left:68.5%}
@media(max-width:650px){
  .meeting-picture {text-align:center;background:#b0aa92}
  .handset-action,.handset-status {position:static;transform:none;margin:5px auto 8px}
  .outside .bar{gap:8px;padding:8px 10px;font-size:15px;white-space:nowrap}
  .outside .bar button{width:auto;flex:none;gap:4px;padding:6px 10px}
}
</style>
