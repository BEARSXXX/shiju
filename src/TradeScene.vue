<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowUpRight, ChevronRight, Hand, List, MapPin, Pause, Smartphone } from 'lucide-vue-next'
import TradePhone from './TradePhone.vue'
import SceneStage from './SceneStage.vue'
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
const roaming = ref(false)
const canRoam = ref(false)
function sceneAvailability(enabled:boolean){canRoam.value=enabled;if(!enabled)roaming.value=false}
const bankNoticeDismissed = ref(false)
function putAway() {
  pocketOpen.value=false
  emit('close-tool')
}
const outside = computed(()=>props.session.scene.surface === 'courtyard')
const thread = computed(()=>props.session.messages.filter(m=>m.channel === props.session.scene.channel && m.role !== 'system'))
const speech = computed(()=>thread.value[thread.value.length-1])
const sellerReply = computed(()=>{
  const previous = thread.value.at(-2)
  return previous?.role === 'user' && previous.step === speech.value?.step ? previous : null
})
const speaker = computed(()=>props.session.actors[speech.value?.actor ?? 'self'])
const handed = computed(()=>props.session.scene.handset_holder==='friend')
const choices = computed(()=>props.session.actions.filter(a=>a.id !== 'stop'))
const stop = computed(()=>props.session.actions.find(a=>a.id === 'stop'))
watch(outside, putAway)
</script>
<template>
<TradePhone v-if="!outside || pocketOpen" :session="session" :paused="paused" :notice-dismissed="bankNoticeDismissed" @dismiss-notice="bankNoticeDismissed=true" :tool="tool" :field="outside" :busy="busy" :error="error" @pause="paused=true" @action="emit('action',$event)" @home-scene="putAway" @close-tool="emit('close-tool')"/>
<section v-else class="trade outside" :class="{roaming}">
  <header class="bar"><span><MapPin :size="18"/> {{session.scene.chapter}}</span><time>{{session.scene.day}} {{session.scene.clock}}</time><button v-if="canRoam" class="explore-button" @click="roaming=!roaming">{{roaming?'回到交谈':'四处走走'}}</button><button @click="paused=true"><Pause :size="16"/>暂停</button></header>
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
          <SceneStage mode="courtyard" @availability="sceneAvailability" :exploring="roaming" @return-talk="roaming=false" :speaker="speech.actor ?? ''" :received="handed" :show-handset="session.scene.show_handset" :paused="paused || busy"/>
        </div>
        <span v-if="handed" class="handset-status" role="status">对方已接过纸袋</span>
      </div>
    </div>
    <div class="panel">
      <section v-if="speech.card" class="shown-chat" :aria-label="speech.card.title">
        <small>{{speech.card.eyebrow}}</small>
        <h2>{{speech.card.title}}</h2>
        <dl><div v-for="row in speech.card.rows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.value}}</dd></div></dl>
      </section>
      <div class="choice-head">
        <h2 id="meeting-choices"><List :size="19"/>你接下来说</h2>
        <div class="secondary-actions" v-if="!handed || (stop && !session.scene.hide_stop)">
          <button v-if="!handed" @click="pocketOpen=true"><Smartphone :size="16"/>查看我的手机</button>
          <button v-if="stop && !session.scene.hide_stop" :disabled="busy" @click="emit('action',stop.id)"><Hand :size="16"/>{{stop.label}}</button>
        </div>
      </div>
      <div class="options" role="group" aria-labelledby="meeting-choices">
        <button v-for="a in choices" :key="a.id" :disabled="busy" @click="emit('action',a.id)"><span>{{a.label}}</span><ChevronRight :size="17"/></button>
      </div>
    </div>
  </div>
  <p v-if="error" role="alert" class="issue">{{error}}</p>
</section>
<dialog v-if="paused" ref="sheet" aria-label="暂停" class="veil" @cancel.prevent="paused=false">
  <article><h2>暂停在这里</h2><button class="resume" autofocus @click="paused=false">继续体验 <ArrowUpRight :size="18"/></button><button class="quit" @click="emit('leave')">退出本次，回到首页</button></article>
</dialog>
</template>
<style scoped>
.roaming .exchange,.roaming .panel{display:none}.roaming .landscape{width:100%;max-width:none}.roaming .handset-status{display:none}.bar .explore-button{margin-left:auto}.bar .explore-button+button{margin-left:0}
.shown-chat{background:#edf2ed;border:1px solid #c3d1c7;border-radius:14px;padding:14px 16px;max-width:34rem}
.shown-chat small,.shown-chat dt{color:#4b6357;font-size:1rem}
.shown-chat h2{font-size:1.2rem;margin:2px 0 10px}
.shown-chat dl{margin:0;display:grid;gap:9px}
.shown-chat dd{background:#fff;color:#233b30;border-radius:8px;margin:3px 0 0;padding:6px 10px;width:fit-content;font-size:1.05rem}
.trade{background:#1e302e;color:#fff7e8;min-height:100dvh;font-family:system-ui,"Microsoft YaHei",sans-serif}.bar{display:flex;align-items:center;gap:1rem;padding:12px clamp(14px,4vw,70px);background:#182b29;color:#fff5e5;font-size:17px}.bar span,.bar button,.resume{display:inline-flex;align-items:center;gap:7px}.bar time{color:#e0ccb0}.bar button{margin-left:auto;background:transparent;color:inherit;border:1px solid #78847a;border-radius:30px;padding:7px 15px}

.set {
  min-height:calc(100dvh - 65px);display:flex;flex-direction:column;align-items:center;
  padding:0 0 24px;background:#293c39;
}
.panel {
  width:min(100%,980px);padding:16px clamp(14px,3vw,34px) 20px;
  border-radius:0 0 16px 16px;background:#faf7ef;color:#294339;
}
.shown-chat {margin-bottom:14px}
.choice-head,.choice-head h2,.secondary-actions,.secondary-actions button {
  display:flex;align-items:center;
}
.choice-head {justify-content:space-between;flex-wrap:wrap;gap:4px 12px;margin-bottom:8px}
.choice-head h2 {margin:0;gap:8px;font-size:18px;font-weight:650}
.choice-head h2 svg {color:#65816e}
.secondary-actions {gap:4px}
.secondary-actions button {
  min-height:40px;gap:5px;padding:4px 9px;background:transparent;color:#49645a;
  border:0;border-radius:6px;font:inherit;font-size:15px;white-space:nowrap;
}
.secondary-actions button:hover {background:#eaf0e7}
.options {
  display:flex;flex-direction:column;overflow:hidden;
  border:1px solid #ced4c7;border-radius:11px;background:#fffdf7;
}
.options button {
  display:flex;align-items:center;justify-content:space-between;gap:16px;
  width:100%;min-height:48px;padding:10px 16px;border:0;border-radius:0;
  background:transparent;color:#234538;text-align:left;font:inherit;font-size:clamp(16px,1.6vw,19px);line-height:1.45;
}
.options button + button {border-top:1px solid #dce1d5}
.options button svg {flex:none;color:#688472}
.options button:hover,.options button:focus-visible {background:#eaf1e7}
.options button:focus-visible,.secondary-actions button:focus-visible {outline:2px solid #42725a;outline-offset:-3px}
.trade button{cursor:pointer}.trade button:disabled{opacity:.6}
.resume,.quit{min-height:44px}.quit{font:inherit}
.speech{animation:arrive .22s ease-out}.veil{position:fixed;inset:0;width:100%;max-width:none;height:100%;max-height:none;background:#102420bb;border:0;padding:18px;display:grid;place-items:center;z-index:140}.veil article{position:relative;background:#fffaf0;color:#263c35;border-radius:17px;padding:28px;width:min(420px,100%)}.veil .close{position:absolute;right:12px;top:12px;border:0;background:none}.veil dl{display:grid;grid-template-columns:auto 1fr;gap:12px}.veil dd{text-align:right;margin:0}.veil p{line-height:1.65}.resume{background:#365c4d;color:white;border:0;border-radius:9px;padding:9px 16px}.quit{display:block;margin-top:10px}.issue{position:fixed;top:50px;right:12px;background:#fff1ca;color:#473820;padding:10px;z-index:145}@keyframes arrive{from{transform:translateY(4px)}}
@media(prefers-reduced-motion:reduce){.speech{animation:none}}

.landscape {
  position:relative;
  width:min(100%, 980px);
  margin:0 auto;
  background:linear-gradient(120deg,#c4d4c3,#eadab9);
}
.landscape .courtyard-art {width:100%;height:auto;aspect-ratio:1000/395}
.meeting-picture,.picture-art { position:relative }
.handset-status {
  position:absolute;top:65%;left:50%;transform:translate(-50%,-50%);
  display:inline-flex;align-items:center;gap:5px;white-space:nowrap;padding:7px 12px;
  border:1px solid #526654;border-radius:20px;background:#fffaf0;color:#203c32;font:inherit;
}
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
  .panel {padding:9px 12px 14px;border-radius:0 0 12px 12px}
  .choice-head {margin-bottom:5px}
  .choice-head h2 {gap:4px;font-size:16px}
  .secondary-actions {gap:0}
  .secondary-actions button {min-height:44px;font-size:14px;padding-inline:5px}
  .options button {padding:9px 12px}
  .meeting-picture {text-align:center;background:#b0aa92}
  .handset-status {position:static;transform:none;margin:5px auto 8px}
  .outside .bar{gap:8px;padding:8px 10px;font-size:15px;white-space:nowrap}
  .outside .bar button{width:auto;flex:none;gap:4px;padding:6px 10px}
}
@media(max-width:520px){
  .outside .bar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px 10px;padding:8px 12px}
  .outside .bar span{min-width:0}.outside .bar time{text-align:right}
  .outside .bar .explore-button{grid-row:2;grid-column:1;margin:0;justify-self:start}
  .outside .bar button:last-child{grid-row:2;grid-column:2;margin:0;justify-self:end}
  .roaming :deep(.courtyard.exploring){height:calc(100dvh - 94px)}
}
</style>
