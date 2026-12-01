<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import {BookOpen,Check,FileText,Footprints,KeyRound,Map,MessageSquare,MousePointer2,Pause,RotateCcw,X} from 'lucide-vue-next'
import type {Action,OpenedTool,Session} from '../types'
import {passage,currentCard} from '../narrative'
import SceneDialog from '../SceneDialog.vue'
import {useDialogFocus} from '../useDialogFocus'
import {actionPlace,faceActor,nodeId} from './story'
import {physicalKey} from './controls'
import {createRentalWorld,type Hotspot,type RentalWorld} from './world'
import {START,PLACES,distance,findPath,locationName,movePlayer,type Place,type Point} from './navigation'

const props=defineProps<{session:Session;busy:boolean;tool:OpenedTool|null;error:string}>()
const emit=defineEmits<{action:[id:string,text?:string];leave:[];'close-tool':[]}>()
const canvas=ref<HTMLCanvasElement|null>(null),viewport=ref<HTMLElement|null>(null)
const ready=ref(false),renderError=ref(''),canvasKey=ref(0),mode=ref<'3d'|'plan'>('3d')
const intro=ref(true),paused=ref(false),conversation=ref(false),bag=ref(false),file=ref(false),history=ref(false)
const consent=ref<Action|null>(null),locked=ref(false),controlHint=ref(''),draft=ref('')
const position=ref<Point>({...START}),heading=ref(0),doorOpen=ref(false),doorBusy=ref(false)
const nearby=ref<Hotspot[]>([]),aim=ref<Hotspot|null>(null),moving=ref<Place|null>(null)
const status=ref('许明在门口等你。先看看房子，再按自己的判断办理。')
const localKey=ref(false),localContract=ref(false),localDesk=ref(false)
const node=computed(()=>nodeId(props.session)),lines=computed(()=>passage(props.session)),card=computed(()=>currentCard(props.session))
const actor=computed(()=>faceActor(node.value)),actions=computed(()=>props.session.actions.filter(a=>a.id!=='stop'))
// The desk is discovered in the public space. Keep its engine transitions
// available to physical interaction, without advertising them in the dialogue.
const dialogActions=computed(()=>actions.value.filter(a=>!/_find_desk$/.test(a.id)||node.value==='hub_late'))
const speaker=computed(()=>actor.value==='self'?'现场记录':actor.value==='lin'?'林女士 · 服务台免提连线':props.session.actors[actor.value]?.name||'现场交谈')
const place=computed(()=>locationName(position.value))
const signed=computed(()=>props.session.tools.some(t=>t.id==='signature'))
const paid=computed(()=>props.session.tools.some(t=>t.id==='full_payment'||t.id==='balance')?3600:props.session.tools.some(t=>t.id==='deposit')?1800:0)
const modal=computed(()=>intro.value||paused.value||conversation.value||bag.value||file.value||history.value||Boolean(consent.value))
useDialogFocus(()=>intro.value||paused.value||bag.value||file.value||history.value||Boolean(consent.value),'.rental-scene')
const labels:Record<Hotspot,string>={door:'试钥匙 / 开关门',contract:'查看交接桌上的材料',agent:'与许明交谈',service:'与服务台工作人员交谈',notice:'查看楼栋公示'}
let world:RentalWorld|null=null,observer:ResizeObserver|undefined,raf=0,last=0,published=0,disposed=false
let player:Point={...START},yaw=-.45,pitch=-.025,route:Point[]=[],queued:Action|null=null
let keys=new Set<string>(),doorReady=0,doorTimer:ReturnType<typeof setTimeout>|undefined
let lockExpected=false,unlockedMouse:{x:number;y:number}|null=null
let greeted=false,waitingDoor:Action|null=null
let escapePauseAt=-1000
let waitingSpeaker=false

function clearInput(){keys.clear();unlockedMouse=null;last=performance.now()}
function stopWalking(){route=[];queued=null;waitingDoor=null;moving.value=null;clearInput()}
function unlock(){lockExpected=false;if(document.pointerLockElement===canvas.value)document.exitPointerLock();locked.value=false;clearInput()}
async function takeControl(){
  if(modal.value||mode.value!=='3d')return
  await nextTick();canvas.value?.focus({preventScroll:true})
  lockExpected=true
  try{await canvas.value?.requestPointerLock();controlHint.value=''}
  catch{lockExpected=false;controlHint.value='浏览器未接管鼠标；将鼠标移到画面中也能直接观察，WASD仍可移动。'}
}
function begin(){intro.value=false;void takeControl()}
function lockChanged(){
  const was=locked.value;locked.value=document.pointerLockElement===canvas.value
  clearInput()
  if(was&&!locked.value&&lockExpected&&!modal.value){paused.value=true;escapePauseAt=performance.now();lockExpected=false;stopWalking()}
}
function onMouse(event:MouseEvent){
  if(modal.value||mode.value!=='3d')return
  if(locked.value){yaw-=event.movementX*.0022;pitch=Math.max(-1.1,Math.min(.95,pitch-event.movementY*.0022))}
  else if(event.target===canvas.value){
    if(unlockedMouse){yaw-=(event.clientX-unlockedMouse.x)*.0022;pitch=Math.max(-1.1,Math.min(.95,pitch-(event.clientY-unlockedMouse.y)*.0022))}
    unlockedMouse={x:event.clientX,y:event.clientY}
  }else unlockedMouse=null
}
function onKeyDown(event:KeyboardEvent){
  const key=physicalKey(event)
  if(key==='escape'){
    if(consent.value)return
    event.preventDefault()
    // Chromium can deliver the native unlock before or after keydown. Open pause once.
    if(locked.value||document.pointerLockElement===canvas.value){paused.value=true;escapePauseAt=performance.now();unlock();stopWalking();return}
    if(paused.value&&performance.now()-escapePauseAt<250)return
    if(file.value){closeFile();return}
    if(bag.value||history.value){bag.value=false;history.value=false;return}
    if(conversation.value){conversation.value=false;return}
    if(intro.value)return
    paused.value=!paused.value;clearInput();return
  }
  if(event.target instanceof HTMLElement&&(event.target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)))return
  if(modal.value||props.busy)return
  if(key==='e'&&!event.repeat){
    event.preventDefault()
    const pointed=centerTarget(),currentNearby=world&&mode.value==='3d'?world.nearby():nearby.value
    const id=pointed||currentNearby[0];if(id)interact(id);return
  }
  if(['w','a','s','d'].includes(key)){
    event.preventDefault();keys.add(key);route=[];queued=null;waitingDoor=null;moving.value=null
  }
}
function onKeyUp(event:KeyboardEvent){keys.delete(physicalKey(event))}
function face(target:Point,height=1.6){
  yaw=Math.atan2(-(target.x-player.x),-(target.z-player.z))
  pitch=Math.atan2(height-1.64,Math.max(.1,distance(player,target)))
}
function openConversation(){
  stopWalking();unlock()
  if(mode.value==='3d'&&world&&actor.value==='xu'&&!['notice','look_back'].includes(node.value)&&!world.agentReady()){
    waitingSpeaker=true;conversation.value=false;status.value='许明走到桌边，拿好交接材料。';return
  }
  waitingSpeaker=false;conversation.value=true
    if(world&&actor.value!=='self'){const target=world.target(actor.value==='desk'||actor.value==='lin'?'service':'agent');face(target,target.y-.48)}
}
function toggleDoor(greet=true){
  if(doorBusy.value)return
  if(doorOpen.value&&player.x>1.55&&player.x<3.65&&player.z>2.35&&player.z<4.65){status.value='先离开门扇附近，再关门。';return}
  doorOpen.value=!doorOpen.value;doorBusy.value=true;doorReady=performance.now()+520
  clearTimeout(doorTimer);doorTimer=setTimeout(()=>{doorBusy.value=false;const action=waitingDoor;waitingDoor=null;if(action)choose(action)},540)
  world?.door(doorOpen.value)
  if(doorOpen.value){localKey.value=true;status.value='钥匙转动，门开了。许明招呼你进屋看看。'}else status.value='门已关好，钥匙仍在你手里。'
  if(greet&&doorOpen.value&&!greeted&&node.value==='notice'){greeted=true;openConversation()}
}
function interact(id:Hotspot){
  const currentNearby=world&&mode.value==='3d'?world.nearby():nearby.value
  if(modal.value||props.busy||!currentNearby.includes(id))return
  if(id==='door'){toggleDoor();return}
  if(id==='contract'){
    localContract.value=true
    const receive=actions.value.find(a=>/receive_contract/.test(a.id))
    if(receive){send(receive);return}
    if(props.session.tools.some(t=>t.id==='agreement')){openTool('agreement');return}
  }
  if(id==='service'){
    localDesk.value=true
    const entry=actions.value.find(a=>/find_desk/.test(a.id))
    if(entry){send(entry);return}
    if(node.value==='notice'||node.value==='look_back'){
      status.value='工作人员：你好，要办理哪间房的事务？可以带上交接桌上的合同，一起核对。';unlock();return
    }
  }
  if(id==='notice'){
    const tool=props.session.tools.find(t=>t.id==='directory')
    if(tool)openTool(tool.id)
    else{status.value='公示：栖禾公寓2栋 · 楼栋事务与入住交接，服务台在公共区。';unlock()}
    return
  }
  openConversation()
}
function centerTarget():Hotspot|null{
  if(!world||mode.value!=='3d'||!canvas.value)return null
  // The subtitle panel can close between animation frames. Refresh the pose
  // before picking instead of reusing the throttled HUD's previous target.
  world.pose(player,yaw,pitch)
  const bounds=canvas.value.getBoundingClientRect()
  return world.pick(bounds.left+bounds.width/2,bounds.top+bounds.height/2)
}
function clickCanvas(event:MouseEvent){
  if(modal.value)return
  if(!locked.value){void takeControl();return}
  const id=centerTarget()
  if(id)interact(id)
}
function navigate(place:Place,action:Action|null=null){
  const destination=PLACES[place]
  const path=findPath(player,destination.position,doorOpen.value&&performance.now()>=doorReady)
  if(!path.length){status.value='门还没有打开。先放下材料，走近门锁，按 E 试一下钥匙。';return false}
  conversation.value=false;clearInput();queued=action
  if(mode.value==='plan'){
    player={...destination.position};route=[];moving.value=null;face(destination.lookAt);publish()
    if(action)send(action)
  }else{route=path;moving.value=place;status.value='正在走向'+destination.label+'，按 WASD 可改为自己走动。'}
  return true
}
function choose(action:Action){
  if(props.busy)return
  const destination=actionPlace(action)
  if(destination==='contract'&&(!doorOpen.value||doorBusy.value)){
    stopWalking();conversation.value=false;unlock();waitingDoor=action
    if(!doorOpen.value)toggleDoor(false)
    status.value='你用手里的钥匙打开603，等门让开后走到交接桌。'
    return
  }
  if(destination&&distance(player,PLACES[destination].position)>1.2){navigate(destination,action);return}
  if(action.confirm){consent.value=action;unlock();return}
  send(action)
}
function send(action:Action){
  queued=null;waitingSpeaker=false;conversation.value=true;unlock();emit('action',action.id)
}
function confirm(){const action=consent.value;if(!action||props.busy)return;consent.value=null;send(action)}
function ask(){if(!draft.value.trim()||props.busy)return;emit('action','system:say',draft.value.trim());draft.value=''}
function openTool(id:string){
  if(props.busy)return
  unlock();stopWalking();file.value=true;bag.value=false;conversation.value=false
  emit('close-tool');emit('action','tool:'+id)
}
function closeFile(){file.value=false;emit('close-tool')}
function showBag(){unlock();stopWalking();conversation.value=false;bag.value=true}
function pause(){unlock();stopWalking();paused.value=true}
function resetView(){stopWalking();player={...START};yaw=0;pitch=-.025;publish();status.value='回到门口，已办理的事项和付款记录仍然保留。'}
function publish(){
  position.value={...player};heading.value=yaw
  if(world&&mode.value==='3d'){
    nearby.value=world.nearby()
    const bounds=canvas.value?.getBoundingClientRect()
    aim.value=bounds?world.pick(bounds.left+bounds.width/2,bounds.top+bounds.height/2):null
  }else{
    const targets:Record<Hotspot,Point>={door:{x:2.65,z:4},contract:{x:1.45,z:-.85},agent:{x:3.65,z:-1.15},service:{x:-1.65,z:7.06},notice:{x:4.25,z:6.4}}
    nearby.value=(Object.keys(targets) as Hotspot[]).filter(id=>!(id==='agent'&&props.session.scene.day==='周一')&&distance(player,targets[id])<2.8&&(id==='door'||(id==='contract'||id==='agent'?player.z<3.8:player.z>4.2)))
    aim.value=null
  }
}
async function setupWorld(){
  await nextTick();if(disposed||world||mode.value!=='3d'||!canvas.value)return
  let created:RentalWorld|null=null
  try{
    ready.value=false;world=createRentalWorld(canvas.value)
    created=world
    world.pose(player,yaw,pitch);world.door(doorOpen.value)
    observer=new ResizeObserver(()=>{const b=viewport.value!.getBoundingClientRect();world?.resize(b.width,b.height)})
    observer.observe(viewport.value!)
    const b=viewport.value!.getBoundingClientRect();world.resize(b.width,b.height);world.render(.016)
    await created.ready
    if(disposed||world!==created)return
    ready.value=true;publish()
  }catch{
    if(disposed||(created&&world!==created))return
    world?.dispose();world=null;mode.value='plan';ready.value=true;renderError.value='浏览器未能完整载入3D画面，可通过空间导航继续故事，或刷新页面后重试。'
  }
}
function contextLost(event:Event){
  event.preventDefault();if(disposed||!world)return
  unlock();stopWalking();const old=world;world=null;observer?.disconnect();old.dispose()
  mode.value='plan';ready.value=true;canvasKey.value++;renderError.value='3D画面已中断，剧情和付款记录仍保留。可以重试3D。'
  if(waitingSpeaker){waitingSpeaker=false;conversation.value=true}
}
function switchMode(){unlock();stopWalking();mode.value=mode.value==='3d'?'plan':'3d';if(mode.value==='3d')renderError.value=''}
watch(mode,async value=>{if(value==='3d'){await setupWorld();if(conversation.value)openConversation()}else{publish();if(waitingSpeaker){waitingSpeaker=false;conversation.value=true}}})
watch(modal,value=>{if(value){clearInput();unlock()}})
watch(node,async()=>{
  await nextTick()
  if(!file.value&&!bag.value){openConversation()}
  if(world&&conversation.value){const target=world.target(actor.value==='desk'||actor.value==='lin'?'service':'agent');if(actor.value!=='self')face(target,target.y-.48)}
})
function tick(time:number){
  if(disposed)return
  const dt=Math.max(0,Math.min((time-(last||time-16))/1000,.5));last=time
  if(!modal.value&&!document.hidden){
    if(route.length){
      const target=route[0]!,length=distance(player,target),amount=Math.min(length,dt*2.6)
      if(length<.045)route.shift()
      else if(amount>0){
        const before=player;player=movePlayer(player,(target.x-player.x)/length*amount,(target.z-player.z)/length*amount,doorOpen.value)
        if(distance(before,player)<.000001){route=[];queued=null;moving.value=null;status.value='前面有物品挡住了，请调整位置。'}
      }
      if(!route.length&&moving.value){
        const arrived=moving.value;moving.value=null;face(PLACES[arrived].lookAt,arrived==='contract'?.93:1.6)
        if(arrived==='contract')localContract.value=true
        if(arrived==='service')localDesk.value=true
        const action=queued;queued=null
        if(action){if(action.confirm){consent.value=action;unlock()}else send(action)}
        else status.value='已到达'+PLACES[arrived].label+'。'
      }
    }else if(mode.value==='3d'){
      let forward=Number(keys.has('w'))-Number(keys.has('s')),side=Number(keys.has('d'))-Number(keys.has('a'))
      const length=Math.hypot(forward,side)
      if(length){forward/=length;side/=length;player=movePlayer(player,(-Math.sin(yaw)*forward+Math.cos(yaw)*side)*dt*2.65,(-Math.cos(yaw)*forward-Math.sin(yaw)*side)*dt*2.65,doorOpen.value&&performance.now()>=doorReady)}
    }
  }
  world?.pose(player,yaw,pitch)
  world?.story({inside:doorOpen.value,talking:conversation.value?actor.value:null,monday:props.session.scene.day==='周一',handover:!['notice','look_back'].includes(node.value)})
  if(world&&mode.value==='3d')world.render(dt)
  if(waitingSpeaker&&world?.agentReady()&&!paused.value&&!bag.value&&!file.value){waitingSpeaker=false;openConversation()}
  if(time-published>90){publish();published=time}
  raf=requestAnimationFrame(tick)
}
onMounted(()=>{
  window.addEventListener('keydown',onKeyDown);window.addEventListener('keyup',onKeyUp);window.addEventListener('mousemove',onMouse)
  window.addEventListener('blur',clearInput);document.addEventListener('visibilitychange',clearInput);document.addEventListener('pointerlockchange',lockChanged)
  void setupWorld();raf=requestAnimationFrame(tick)
})
onBeforeUnmount(()=>{
  disposed=true;unlock();cancelAnimationFrame(raf);clearTimeout(doorTimer);observer?.disconnect()
  window.removeEventListener('keydown',onKeyDown);window.removeEventListener('keyup',onKeyUp);window.removeEventListener('mousemove',onMouse)
  window.removeEventListener('blur',clearInput);document.removeEventListener('visibilitychange',clearInput);document.removeEventListener('pointerlockchange',lockChanged)
  world?.dispose();world=null
})
</script>

<template>
  <section class="rental-scene" aria-label="租房三维现场" :data-renderer="mode==='3d'&&ready?'webgl':'plan'" :data-player-x="position.x.toFixed(2)" :data-player-z="position.z.toFixed(2)" :data-heading="heading.toFixed(3)" :data-door-open="doorOpen" :data-door-moving="doorBusy" :data-navigation="moving||''" :data-node="node" :data-locked="locked">
    <div ref="viewport" class="rental-viewport"><canvas :key="canvasKey" ref="canvas" v-show="mode==='3d'" tabindex="0" aria-label="公寓三维现场" @click="clickCanvas" @webglcontextlost="contextLost"/><div v-if="!ready" class="rental-loading">正在走进栖禾公寓…</div>
      <div v-if="mode==='plan'" class="fallback-map"><h2>栖禾公寓 · 空间导航</h2><div class="map-room"><span>603室</span><p>床 / 起居区 / 交接桌</p><b :class="{open:doorOpen}">公寓门 {{doorOpen?'已打开':'已关闭'}}</b></div><div class="map-lobby">公共区 · 楼栋服务台</div><p>当前位置：{{place}}</p></div>
    </div>
    <header class="rental-top"><button @click="pause"><Pause :size="17"/>暂停</button><div><small>栖禾公寓 / 2栋603</small><h1>钥匙已经拿到了</h1></div><span>{{session.scene.day}} · {{session.scene.clock}}<small>教学模拟</small></span></header>
    <aside class="rental-status"><small>你在这里</small><h2>{{place}}</h2><p><KeyRound :size="16"/>随身物品：房门钥匙</p><div class="status-line"><span>合同</span><b>{{signed?'已模拟签署':'尚未签署'}}</b></div><div class="status-line"><span>累计支付</span><b>{{paid}} 元</b></div><small>本次事项：{{session.phase}}</small></aside>
    <div class="rental-toolbar"><button @click="showBag"><FileText :size="17"/>资料夹</button><button @click="history=true;unlock()"><BookOpen :size="17"/>现场记录</button><button @click="switchMode"><Map :size="17"/>{{mode==='3d'?'空间导航':'返回3D'}}</button><button aria-label="回到门口" title="回到门口" @click="resetView"><RotateCcw :size="17"/></button></div>
    <div v-if="renderError||error" class="rental-error" role="alert">{{error||renderError}}</div>
    <div v-if="!modal&&mode==='3d'" class="crosshair" :class="{target:aim}" aria-hidden="true"></div>
    <div v-if="!modal" class="explore-hud">
      <p class="location-note" role="status">{{status}}</p>
      <div class="nearby-actions"><button v-for="id in nearby" :key="id" :aria-label="labels[id]" :disabled="busy||id==='door'&&doorBusy" @click="interact(id)"><kbd>E</kbd>{{labels[id]}}</button><button v-if="!locked&&mode==='3d'" class="resume-look" @click="takeControl"><MousePointer2 :size="16"/>继续走动</button></div>
      <nav class="place-navigation" aria-label="位置导航"><span><Footprints :size="16"/>前往</span><button v-for="(item,id) in PLACES" :key="id" :disabled="doorBusy||busy" @click="navigate(id)">{{item.label}}</button></nav>
      <p class="controls-note">鼠标直接转动视角 · WASD / 方向键走动 · E 交互 · Esc 释放鼠标<span v-if="controlHint">{{controlHint}}</span></p>
    </div>
    <section v-if="conversation&&!intro&&!paused&&!bag&&!file&&!history" class="conversation-panel" aria-label="现场交谈">
      <div class="speaker-line"><span class="speaker-dot"></span><b>{{speaker}}</b><span>{{session.phase}}</span><button aria-label="暂时收起交谈" @click="conversation=false"><X :size="20"/></button></div>
      <div class="spoken-passage"><p v-for="line in lines" :key="line.id">{{line.text}}</p></div>
      <details v-if="card" class="passage-document"><summary><FileText :size="16"/>{{card.title}}</summary><dl><div v-for="row in card.rows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.value}}</dd></div></dl></details>
      <div class="conversation-choices"><button v-for="action in dialogActions" :key="action.id" :disabled="busy" @click="choose(action)">{{action.label}}</button></div>
      <form class="spoken-question" @submit.prevent="ask"><input v-model="draft" maxlength="400" aria-label="向现场人物提问" placeholder="也可以问一句…" :disabled="busy"/><button :disabled="busy||!draft.trim()">提问</button><button type="button" @click="conversation=false">先四处看看</button></form>
    </section>
    <div v-if="intro" class="rental-shade"><section class="arrival-card" role="dialog" aria-modal="true" aria-labelledby="arrival-title"><span>周六下午 · 一次租房交接</span><h2 id="arrival-title">钥匙已经拿到了。</h2><p>周一开始三个月的实习，你想尽快安顿下来。<br>房子上午看过了，下午，许明把钥匙交到你手里。</p><p>现在你站在603门口。试试门锁，进屋看看，<br>和现场的人聊聊，再决定这份合同怎么办。</p><div><span><MousePointer2 :size="18"/>移动鼠标观察</span><span><kbd>W A S D</kbd>走动</span><span><kbd>E</kbd>交互</span></div><button :disabled="!ready" @click="begin">{{ready?'开始看房':'正在准备现场…'}}</button><small>点击后接管鼠标，Esc 可随时释放。所有签字与付款均为模拟。</small></section></div>
    <div v-if="bag||file||history" class="rental-shade"><section class="rental-file" role="dialog" aria-modal="true" aria-labelledby="rental-file-title"><button class="file-close" aria-label="关闭资料" @click="bag=false;history=false;closeFile()"><X/></button><small>{{history?'这次现场发生的事':'随身资料夹'}}</small><h2 id="rental-file-title">{{history?'现场记录':bag?'已取得的材料':tool?.title||'正在取出材料…'}}</h2>
      <div v-if="bag" class="file-list"><button v-for="item in session.tools" :key="item.id" :aria-label="item.title" :disabled="busy" @click="openTool(item.id)"><FileText :size="21"/><span>{{item.title}}<small>{{item.subtitle}}</small></span><Check v-if="item.viewed" :size="17"/></button></div>
      <div v-else-if="history" class="history-list"><article v-for="message in session.messages.filter(m=>m.role!=='system')" :key="message.id"><small>{{message.role==='user'?'你':session.actors[message.actor||'self']?.name}} · {{message.day}}</small><p>{{message.text}}</p></article></div>
      <template v-else-if="tool"><p>{{tool.body}}</p><dl><div v-for="row in tool.rows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.value}}</dd></div></dl><small>{{tool.source_label}}</small></template>
      <button class="file-done" @click="bag=false;history=false;closeFile()">放下材料，回到现场</button>
    </section></div>
    <div v-if="paused" class="rental-shade"><section class="arrival-card pause-card" role="dialog" aria-modal="true" aria-labelledby="pause-title"><span>现场暂停</span><h2 id="pause-title">先在这里停一下。</h2><p>可以继续探索，也可以结束本次经历查看结果。<br>已确认的签字和付款会如实保留在本次结果中。</p><button @click="paused=false;takeControl()">继续体验</button><button :disabled="busy" @click="paused=false;emit('action','stop')">结束并查看结果</button><button @click="emit('leave')">退出本次，回到首页</button></section></div>
    <SceneDialog v-if="consent" title="确认模拟操作" :description="consent.confirm!" :busy="busy" @cancel="consent=null" @confirm="confirm"/>
  </section>
</template>

<style scoped>
.rental-scene{position:fixed;inset:0;z-index:60;background:#293d41;color:#f7f5ec;font-family:var(--font-sans,system-ui,sans-serif);overflow:hidden}.rental-viewport{position:absolute;inset:0}.rental-viewport canvas{display:block;width:100%;height:100%;outline:none;cursor:crosshair}.rental-loading{position:absolute;inset:0;display:grid;place-items:center;background:#263d38;font-size:20px}.rental-top{position:absolute;inset:0 0 auto;display:flex;align-items:center;gap:26px;padding:23px 30px;background:linear-gradient(#142c2ae6,transparent);pointer-events:none}.rental-top>*{pointer-events:auto}.rental-top>button,.rental-toolbar button{display:flex;gap:8px;align-items:center;padding:10px 13px;border:1px solid #ffffff40;border-radius:6px;background:#193c36c9;color:#f8f5e9;font-size:14px}.rental-top h1{font-size:23px;letter-spacing:.06em;font-weight:500;margin:5px 0}.rental-top small{font-size:12px;letter-spacing:.08em}.rental-top>span{margin-left:auto;font-size:15px}.rental-top>span small{display:block;text-align:right;margin-top:5px;font-size:11px;color:#d0dad1}.rental-status{position:absolute;left:30px;top:125px;width:220px;padding:20px;border:1px solid #ffffff30;border-radius:8px;background:#143930c9;backdrop-filter:blur(12px)}.rental-status>small{color:#d0dbcd;font-size:12px;line-height:1.7}.rental-status h2{font-size:21px;font-weight:500;margin:7px 0 18px}.rental-status p{font-size:13px;display:flex;align-items:center;gap:7px}.status-line{display:flex;justify-content:space-between;font-size:13px;margin:14px 0}.status-line b{font-weight:500}.rental-toolbar{position:absolute;top:125px;right:30px;display:flex;gap:6px}.rental-toolbar button{font-size:13px;padding:9px 11px}.rental-error{position:absolute;top:190px;right:30px;max-width:460px;padding:14px 18px;background:#f6e2b9;color:#4e3c27;border-radius:6px;font-size:14px;line-height:1.7}.crosshair{position:absolute;left:50%;top:50%;width:5px;height:5px;border:1px solid #fff;border-radius:50%;box-shadow:0 0 4px #0008;pointer-events:none}.crosshair.target{width:9px;height:9px;margin:-2px;box-shadow:0 0 0 4px #ebd6a340}.explore-hud{position:absolute;bottom:0;left:0;right:0;display:flex;align-items:center;flex-direction:column;padding:35px 20px 17px;background:linear-gradient(transparent,#142e2bdb);pointer-events:none}.explore-hud>*{pointer-events:auto}.location-note{padding:8px 16px;background:#173c35cc;border-radius:5px;font-size:13px;margin:0 0 10px;max-width:740px;text-align:center}.nearby-actions{display:flex;gap:9px;margin-bottom:13px;min-height:42px}.nearby-actions button{background:#f0e4c9;color:#2c4438;border:1px solid #fff1d5;border-radius:5px;padding:11px 15px;display:flex;align-items:center;gap:9px;font-size:14px}.nearby-actions .resume-look{background:#244b40d9;color:#fff;border-color:#93ac9c}kbd{font:inherit;font-size:11px;display:inline-block;border:1px solid currentColor;border-radius:3px;padding:1px 4px;opacity:.8}.place-navigation{display:flex;flex-direction:row;align-items:center;gap:4px;width:max-content;max-width:100%;padding:5px;border:1px solid #ffffff40;border-radius:7px;background:#193e36e6}.place-navigation>span{display:flex;align-items:center;gap:6px;white-space:nowrap;padding:0 12px;font-size:13px;color:#ccd5c3}.place-navigation>button{display:block;flex:none;width:auto;height:auto;min-height:39px;border-radius:4px;padding:9px 16px;white-space:nowrap;font-size:14px;color:#f2efe4}.place-navigation>button:hover{background:#eedebc;color:#304638}.controls-note{font-size:12px;margin:10px 0 0;color:#e1e6d7;line-height:1.5}.controls-note span{display:block;color:#f2dba6}.conversation-panel{position:absolute;bottom:24px;left:50%;transform:translateX(-50%);width:min(900px,calc(100% - 70px));max-height:68vh;overflow:auto;padding:23px 28px 19px;border:1px solid #fff4d640;border-radius:10px;background:#122e29f2;box-shadow:0 15px 60px #001b2544;backdrop-filter:blur(16px)}.speaker-line{display:flex;align-items:center;gap:10px;font-size:16px}.speaker-line>span:last-of-type{margin-left:auto;font-size:12px;color:#c2cebf}.speaker-dot{width:6px;height:6px;background:#d5bc82;border-radius:50%}.speaker-line b{font-weight:500}.speaker-line button{padding:0 0 0 12px;display:grid;place-items:center}.spoken-passage p{font-size:16px;line-height:1.85;margin:14px 0;color:#fff7e7}.conversation-choices{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:17px}.conversation-choices button{border:1px solid #cfdfc650;border-radius:5px;background:#ffffff09;text-align:left;color:#f5edda;font-size:14px;line-height:1.65;padding:11px 14px}.conversation-choices button:hover{background:#ebdabf;color:#263c30;border-color:#ebdabf}.spoken-question{display:flex;gap:8px;margin-top:14px;border-top:1px solid #ffffff25;padding-top:13px}.spoken-question input{flex:1;min-width:0;background:#0002;color:#fff;border:1px solid #ffffff35;border-radius:5px;padding:10px;font-size:14px;outline-offset:1px}.spoken-question button{font-size:13px;border:1px solid #ffffff35;padding:0 13px;border-radius:5px;white-space:nowrap}.passage-document{border:1px solid #d5dfca30;border-radius:5px;font-size:13px;padding:10px 14px}.passage-document summary{display:flex;align-items:center;gap:8px;cursor:pointer;color:#e3d6b9}.passage-document dl{font-size:13px;margin:12px 0}.passage-document dl>div,.rental-file dl>div{display:grid;grid-template-columns:130px 1fr;gap:18px;border-bottom:1px solid #ffffff20;padding:10px 0;line-height:1.7}.passage-document dt{color:#bdcaba}.rental-shade{position:absolute;inset:0;z-index:30;background:#132f2870;backdrop-filter:blur(5px);display:grid;place-items:center;padding:25px}.arrival-card{width:min(610px,100%);padding:38px 43px;background:#f7f3e8f5;color:#2b4339;border:1px solid #fff8e7;border-radius:10px;box-shadow:0 24px 100px #051c1e55}.arrival-card>span{font-size:13px;color:#70806e;letter-spacing:.08em}.arrival-card h2{font-size:33px;font-weight:500;letter-spacing:.06em;margin:17px 0 22px}.arrival-card p{font-size:16px;line-height:2}.arrival-card>div{display:flex;gap:20px;margin:26px 0;font-size:13px}.arrival-card>div span{display:flex;align-items:center;gap:6px}.arrival-card>button{display:block;width:100%;background:#335d4e;color:#fff;padding:15px 20px;border-radius:5px;font-size:16px}.arrival-card>small{display:block;font-size:12px;color:#7e8773;margin-top:14px;line-height:1.8}.pause-card>button+button{margin-top:10px;background:#e1e5d8;color:#3e594c}.rental-file{position:relative;width:min(720px,100%);max-height:85vh;overflow:auto;padding:34px 40px;background:#f8f4e9;color:#33483c;border-radius:9px;box-shadow:0 20px 100px #081b1d66}.rental-file>small{font-size:12px;color:#788373}.rental-file h2{font-size:26px;font-weight:500;margin:12px 0 24px}.rental-file p{font-size:15px;line-height:1.9}.file-close{position:absolute;right:18px;top:18px}.rental-file dl{margin:20px 0}.rental-file dl>div{border-color:#d5d5c7;font-size:15px}.rental-file dt{color:#7d8471}.file-done{margin-top:25px;width:100%;padding:14px 18px;background:#315747;color:#fff;border-radius:5px;font-size:15px}.file-list{display:grid;gap:9px}.file-list button{display:flex;gap:14px;text-align:left;align-items:center;padding:15px;border:1px solid #d9dbce;border-radius:6px;font-size:16px}.file-list button>span{flex:1}.file-list small{display:block;font-size:12px;margin-top:6px;color:#8a8d7a}.history-list article{border-bottom:1px solid #d9d9ca;padding:15px 0}.history-list small{font-size:12px;color:#77816e}.history-list p{margin:6px 0}.fallback-map{position:absolute;inset:20% 27% 25%;color:#2b4438;text-align:center;background:#dce3d4;padding:25px;border-radius:8px}.fallback-map h2{font-size:20px}.map-room{height:55%;padding:25px;background:#eadbc1;border:4px solid #708570;position:relative}.map-room>span{font-size:24px}.map-room b{position:absolute;bottom:0;right:20%;font-size:13px;background:#ad8e61;padding:7px 14px}.map-room b.open{background:#849a6d}.map-lobby{padding:20px;background:#b7c6b4}.rental-scene button:focus-visible{outline:3px solid #deb666;outline-offset:3px}.rental-scene button:disabled{opacity:.5;cursor:wait}
@media(max-height:760px){.rental-top{padding-top:16px}.rental-status,.rental-toolbar{top:105px}.rental-status{width:200px;padding:16px}.rental-status h2{font-size:18px}.conversation-panel{bottom:15px;max-height:66vh;padding:18px 24px}.spoken-passage p{margin:10px 0;font-size:15px}.conversation-choices button{padding:8px 12px}.arrival-card{padding:25px 35px}.arrival-card p{font-size:15px}.arrival-card h2{font-size:28px}}
</style>
