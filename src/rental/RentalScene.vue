<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import {BookOpen,Check,FileText,KeyRound,Map,MousePointer2,Pause,X} from 'lucide-vue-next'
import type {Action,OpenedTool,Session} from '../types'
import {passage,currentCard} from '../narrative'
import SceneDialog from '../SceneDialog.vue'
import {useDialogFocus} from '../useDialogFocus'
import {actionPlace,actionTarget,agentStage,atPlace,faceActor,FREE_WALK_NODES,nodeId,WALKING_NODES} from './story'
import {physicalKey} from './controls'
import {createRentalWorld,type Hotspot,type RentalWorld} from './world'
import {START,PLACES,distance,floorHeight,locationName,movePlayer,type Point} from './navigation'

const props=defineProps<{session:Session;busy:boolean;tool:OpenedTool|null;error:string}>()
const emit=defineEmits<{action:[id:string,text?:string];leave:[];'close-tool':[]}>()
const canvas=ref<HTMLCanvasElement|null>(null),viewport=ref<HTMLElement|null>(null)
const ready=ref(false),renderError=ref(''),canvasKey=ref(0),mode=ref<'3d'|'plan'>('3d')
const intro=ref(true),paused=ref(false),conversation=ref(false),bag=ref(false),file=ref(false),history=ref(false)
const consent=ref<Action|null>(null),locked=ref(false),controlHint=ref('')
const position=ref<Point>({...START}),heading=ref(-.45),doorOpen=ref(false),doorBusy=ref(false)
const nearby=ref<Hotspot[]>([]),aim=ref<Hotspot|null>(null),npc=ref({x:3.65,z:14.9}),npcVisible=ref(true),npcDeparted=ref(false),footClearance=ref<number|null>(null)
const status=ref('许明就在面前。走近后按 E，与他碰面。')
const node=computed(()=>nodeId(props.session)),lines=computed(()=>passage(props.session)),card=computed(()=>currentCard(props.session))
const actor=computed(()=>faceActor(node.value)),actions=computed(()=>props.session.actions.filter(a=>a.id!=='stop'))
const dialogActions=computed(()=>[
  ...actions.value.filter(a=>a.kind!=='secondary'&&a.kind!=='movement'),
  ...actions.value.filter(a=>a.kind==='secondary'),
])
const speaker=computed(()=>actor.value==='self'?'现场记录':actor.value==='lin'?'林女士 · 物业办公室通话':props.session.actors[actor.value]?.name||'现场交谈')
const place=computed(()=>locationName(position.value))
const hasKey=computed(()=>props.session.tools.some(t=>t.id==='handover'))
const signed=computed(()=>props.session.tools.some(t=>t.id==='signature'))
const paid=computed(()=>props.session.tools.some(t=>t.id==='full_payment')?3600:0)
const objective=computed(()=>({notice:'与楼下的许明碰面',price_ground:'与许明确认看房安排',walk_up:'正在抵达二楼203门口',door_chat:'在203门口接过钥匙',inspect_room:'试钥匙开门，走进房间看一看，再到交接桌前按 F 查看合同',walk_down:'和许明一起，沿原路下楼',farewell:'在一楼与许明告别',farewell_rights:'与许明道别',courtyard:'决定接下来的安排',tomorrow:'离开前，决定是否再办一件事',walk_property:'穿过院区，走进对面的物业办公室'} as Record<string,string>)[node.value]||'按自己的判断，继续这次办理')
const modal=computed(()=>intro.value||paused.value||conversation.value||bag.value||file.value||history.value||Boolean(consent.value))
useDialogFocus(()=>intro.value||paused.value||bag.value||file.value||history.value||Boolean(consent.value),'.rental-scene')
const labels=computed<Record<Hotspot,string>>(()=>({door:node.value==='walk_up'?'在203门口与许明碰面':'用钥匙打开 / 关好203房门',contract:'查看桌上的合同',agent:node.value==='walk_down'&&position.value.z>13.3?'在楼下与许明交谈':'与许明交谈',service:'与物业工作人员交谈'}))
let world:RentalWorld|null=null,observer:ResizeObserver|undefined,raf=0,last=0,published=0,disposed=false
let player:Point={...START},yaw=-.45,pitch=-.025,keys=new Set<string>()
let doorReady=0,doorTimer:ReturnType<typeof setTimeout>|undefined,lockExpected=false,lockFallback=false,unlockedMouse:{x:number;y:number}|null=null
let lastMoveAt=0,lastDx=0,lastDy=0
let escapePauseAt=-1000,waitingSpeaker=false,pendingContract=false,upstairsTransitioned=false
function clearInput(){keys.clear();unlockedMouse=null;lastMoveAt=0;lastDx=0;lastDy=0;last=performance.now()}
function unlock(){lockExpected=false;if(document.pointerLockElement===canvas.value)document.exitPointerLock();locked.value=false;clearInput()}
async function requestLock(el:HTMLCanvasElement){
  if(navigator.webdriver){await el.requestPointerLock();return}
  try{
    await (el as HTMLCanvasElement&{requestPointerLock(opts?:{unadjustedMovement?:boolean}):Promise<void>}).requestPointerLock({unadjustedMovement:true})
  }catch(err){
    if(err instanceof DOMException&&err.name==='NotSupportedError'||err instanceof TypeError)await el.requestPointerLock()
    else throw err
  }
}
async function takeControl(){
  if(modal.value||mode.value!=='3d'||!canvas.value)return
  canvas.value.focus({preventScroll:true});lockExpected=true
  try{await requestLock(canvas.value);lockFallback=false;controlHint.value=''}
  catch{lockExpected=false;if(!document.pointerLockElement){lockFallback=true;controlHint.value='点击画面重新锁定视角，或按住左键拖动观察。'}}
}
function begin(){intro.value=false;void takeControl()}
function lockChanged(){
  const was=locked.value;locked.value=document.pointerLockElement===canvas.value;clearInput()
  if(was&&!locked.value&&lockExpected&&!modal.value){paused.value=true;escapePauseAt=performance.now();lockExpected=false}
}
function onMouse(event:MouseEvent){
  if(modal.value||mode.value!=='3d')return
  if(locked.value){
    let dx=event.movementX,dy=event.movementY
    if(event.isTrusted){
      const now=performance.now()
      if(lastMoveAt&&now-lastMoveAt<50&&((Math.abs(dx)>120&&Math.abs(dx-lastDx)>130)||(Math.abs(dy)>120&&Math.abs(dy-lastDy)>130)))return
      dx=Math.max(-90,Math.min(90,dx));dy=Math.max(-90,Math.min(90,dy))
      lastMoveAt=now;lastDx=dx;lastDy=dy
    }
    yaw=Math.atan2(Math.sin(yaw-dx*.0022),Math.cos(yaw-dx*.0022))
    pitch=Math.max(-1.1,Math.min(.95,pitch-dy*.0022))
  }else if(lockFallback&&(event.buttons&1)===1&&event.target===canvas.value){
    if(unlockedMouse){yaw=Math.atan2(Math.sin(yaw-(event.clientX-unlockedMouse.x)*.0022),Math.cos(yaw-(event.clientX-unlockedMouse.x)*.0022));pitch=Math.max(-1.1,Math.min(.95,pitch-(event.clientY-unlockedMouse.y)*.0022))}
    unlockedMouse={x:event.clientX,y:event.clientY}
  }else unlockedMouse=null
}
function onKeyDown(event:KeyboardEvent){
  const key=physicalKey(event)
  if(key==='escape'){
    if(consent.value)return
    event.preventDefault()
    if(locked.value||document.pointerLockElement===canvas.value){paused.value=true;escapePauseAt=performance.now();unlock();return}
    if(paused.value&&performance.now()-escapePauseAt<250)return
    if(file.value){closeOverlay(false);return}
    if(bag.value||history.value){closeOverlay(false);return}
    if(conversation.value){closeConversation(false);return}
    if(intro.value)return
    paused.value=!paused.value;clearInput();return
  }
  if(event.target instanceof HTMLElement&&(event.target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)))return
  if(modal.value||props.busy)return
  if((key==='e'||key==='f')&&!event.repeat){
    event.preventDefault()
    const candidates=getNearby().filter(id=>key==='f'?id==='contract':id!=='contract')
    const aimed=centerTarget(),target=aimed&&candidates.includes(aimed)?aimed:candidates[0]
    if(target)interact(target)
    return
  }
  if(['w','a','s','d'].includes(key)){event.preventDefault();keys.add(key)}
}
function onKeyUp(event:KeyboardEvent){keys.delete(physicalKey(event))}
function face(target:Point,height=1.6){yaw=Math.atan2(-(target.x-player.x),-(target.z-player.z));pitch=Math.atan2(height-floorHeight(player)-1.64,Math.max(.1,distance(player,target)))}
function openConversation(){
  unlock()
  if(actor.value==='xu'&&world&&mode.value==='3d'&&distance(player,world.target('agent'))>3.1){waitingSpeaker=true;conversation.value=false;status.value='许明正在走近，稍等一下。';return}
  waitingSpeaker=false;conversation.value=true
  if(world&&actor.value!=='self'){const target=world.target(actor.value==='desk'||actor.value==='lin'?'service':'agent');face(target,target.y-.1)}
}
function toggleDoor(){
  if(doorBusy.value)return
  if(!hasKey.value){status.value='先与203门口的许明碰面。';return}
  if(doorOpen.value&&player.x>1.55&&player.x<3.65&&player.z>2.35&&player.z<4.65){status.value='先离开门扇附近，再关门。';return}
  doorOpen.value=!doorOpen.value;doorBusy.value=true;doorReady=performance.now()+520
  clearTimeout(doorTimer);doorTimer=setTimeout(()=>doorBusy.value=false,540);world?.door(doorOpen.value)
  status.value=doorOpen.value?'钥匙转动，203的门开了。':'门已关好，钥匙仍在手里。'
}
function movementAction(place:'entrance'|'contract'|'courtyard'|'property'){
  return actions.value.find(a=>actionPlace(a)===place)
}
function interact(id:Hotspot){
  if(modal.value||props.busy)return
  // A moving companion can cross the HUD's 90ms sampling boundary between
  // display and click. Preserve line-of-sight, with a small reach tolerance.
  if(!getNearby(id==='agent'?3.1:2.8).includes(id)){status.value=id==='contract'?'再走近交接桌一点，按 F 查看合同。':'再走近一点，按 E 交谈或开门。';return}
  if(id==='door'){
    const arrive=movementAction('entrance');if(arrive&&atPlace(player,'entrance'))send(arrive);else toggleDoor();return
  }
  if(id==='contract'){
    const receive=movementAction('contract');if(receive){pendingContract=true;file.value=true;emit('close-tool');send(receive);return}
    if(props.session.tools.some(t=>t.id==='agreement'))openTool('agreement');return
  }
  if(id==='service'){
    const enter=movementAction('property');if(enter&&player.z>20){send(enter);return}
    if(['desk_u','address_u','owner_u','identity_u','checked_u'].includes(node.value)){openConversation();return}
    status.value='陈师傅：下午好。这里办理住户事务，有需要的话可以进来登记。';unlock();return
  }
  if(node.value==='walk_up'){
    const arrive=movementAction('entrance');if(arrive&&atPlace(player,'entrance'))send(arrive)
    else status.value='许明：走这边，沿右侧楼梯上二楼。';return
  }
  if(node.value==='walk_down'){
    const arrive=movementAction('courtyard');if(arrive&&player.z>13.3&&atPlace(player,'courtyard'))send(arrive)
    else status.value='许明：咱们先下去，明天来之前联系我就行。';return
  }
  if(node.value==='inspect_room'){status.value='许明：你先看看房间，合同放在屋里的桌上。';return}
  if(agentStage(node.value)==='gone')return
  openConversation()
}
function centerTarget():Hotspot|null{
  if(!world||mode.value!=='3d'||!canvas.value)return null
  world.pose(player,yaw,pitch);const b=canvas.value.getBoundingClientRect();return world.pick(b.left+b.width/2,b.top+b.height/2)
}
function getNearby(range=2.8):Hotspot[]{
  if(world&&mode.value==='3d'){world.pose(player,yaw,pitch);return world.nearby(range)}
  const targets:Record<Hotspot,Point>={door:{x:2.65,z:4.1},contract:{x:1.45,z:-.85},agent:npc.value,service:{x:-1.65,z:23.75}}
  return (Object.keys(targets) as Hotspot[]).filter(id=>!(id==='agent'&&agentStage(node.value)==='gone')&&distance(player,targets[id])<range&&Math.abs(floorHeight(player)-floorHeight(targets[id]))<1)
}
function clickCanvas(){if(!modal.value){if(!locked.value)void takeControl();else{const id=centerTarget();if(id)interact(id)}}}
function choose(action:Action){
  if(props.busy)return
  const destination=actionPlace(action)
  if(destination&&!atPlace(player,destination)){conversation.value=false;status.value='请用WASD亲自走到'+PLACES[destination].label+'。';void takeControl();return}
  if(action.confirm){consent.value=action;unlock();return}
  const nextNode=actionTarget(node.value,action.id)
  send(action,Boolean(nextNode&&FREE_WALK_NODES.has(nextNode)))
}
function send(action:Action,resumeWalk=false){
  waitingSpeaker=false;conversation.value=false
  if(resumeWalk)void takeControl()
  else unlock()
  emit('action',action.id)
}
function confirm(){const action=consent.value;if(!action||props.busy)return;consent.value=null;send(action)}
function openTool(id:string){if(!props.busy){unlock();file.value=true;bag.value=false;conversation.value=false;emit('close-tool');emit('action','tool:'+id)}}
function closeFile(){pendingContract=false;file.value=false;emit('close-tool')}
function closeOverlay(resume=true){bag.value=false;history.value=false;closeFile();if(resume)void takeControl()}
function closeConversation(resume=true){conversation.value=false;if(resume)void takeControl()}
function showBag(){unlock();conversation.value=false;bag.value=true}
function pause(){unlock();paused.value=true}
function publish(){
  position.value={...player};heading.value=yaw
  if(world&&mode.value==='3d'){const p=world.target('agent');npc.value={x:p.x,z:p.z};npcVisible.value=world.agentVisible();npcDeparted.value=world.agentDeparted();footClearance.value=world.agentFootClearance()}
  else if(agentStage(node.value)==='room')npc.value={x:3.65,z:-1.7}
  else if(['door_chat','walk_up'].includes(node.value)&&player.z<7.1)npc.value={x:3.65,z:5.3}
  else if(agentStage(node.value)==='downstairs')npc.value={x:3.65,z:14.9}
  nearby.value=getNearby();aim.value=centerTarget()
}
async function setupWorld(){
  await nextTick();if(disposed||world||mode.value!=='3d'||!canvas.value)return
  let created:RentalWorld|null=null
  try{
    ready.value=false;world=createRentalWorld(canvas.value);created=world;world.pose(player,yaw,pitch);world.door(doorOpen.value)
    observer=new ResizeObserver(()=>{const b=viewport.value!.getBoundingClientRect();world?.resize(b.width,b.height)})
    observer.observe(viewport.value!);const b=viewport.value!.getBoundingClientRect();world.resize(b.width,b.height);world.render(.016)
    await created.ready;if(disposed||world!==created)return;ready.value=true;publish()
  }catch{
    if(disposed||(created&&world!==created))return
    observer?.disconnect();world?.dispose();world=null;mode.value='plan';ready.value=true;renderError.value='3D资源未完整载入。可在平面图中继续用WASD走动，E交谈或开门，F查看合同。'
  }
}
function contextLost(event:Event){
  event.preventDefault();if(disposed||!world)return
  unlock();const old=world;world=null;observer?.disconnect();old.dispose();mode.value='plan';ready.value=true;canvasKey.value++
  renderError.value='3D画面已中断，当前位置与办理记录仍保留。可以重试3D。'
  if(waitingSpeaker){waitingSpeaker=false;conversation.value=true}
}
function switchMode(){unlock();clearInput();mode.value=mode.value==='3d'?'plan':'3d';if(mode.value==='3d')renderError.value=''}
watch(mode,async value=>{
  if(value==='3d'){await setupWorld();if(conversation.value)openConversation()}
  else if(waitingSpeaker){waitingSpeaker=false;conversation.value=true}
  publish()
})
watch(modal,value=>{if(value){clearInput();unlock()}})
watch(()=>[node.value,props.busy,ready.value],()=>{
  if(node.value!=='walk_up'){upstairsTransitioned=false;return}
  if(props.busy||!ready.value||upstairsTransitioned)return
  const arrive=movementAction('entrance');if(!arrive)return
  upstairsTransitioned=true;unlock()
  player={...PLACES.entrance.position};yaw=Math.atan2(-(3.65-player.x),-(5.3-player.z));pitch=-.05
  world?.arriveUpstairs(player);world?.pose(player,yaw,pitch);publish()
  send(arrive)
})
watch(()=>[props.busy,props.session,props.error],()=>{
  if(!pendingContract||props.busy)return
  pendingContract=false
  if(props.session.tools.some(t=>t.id==='agreement'))openTool('agreement')
  else file.value=false
})
watch(node,async()=>{
  await nextTick();status.value=objective.value
  if(!file.value&&!bag.value){if(WALKING_NODES.has(node.value)){conversation.value=false;waitingSpeaker=false}else openConversation()}
})
function tick(time:number){
  if(disposed)return
  const dt=Math.max(0,Math.min((time-(last||time-16))/1000,.12));last=time
  if(!modal.value&&!document.hidden&&!props.busy){
    let forward=Number(keys.has('w'))-Number(keys.has('s')),side=Number(keys.has('d'))-Number(keys.has('a'))
    const length=Math.hypot(forward,side)
    if(length){forward/=length;side/=length;const angle=mode.value==='plan'?0:yaw;player=movePlayer(player,(-Math.sin(angle)*forward+Math.cos(angle)*side)*dt*2.65,(-Math.cos(angle)*forward-Math.sin(angle)*side)*dt*2.65,doorOpen.value&&performance.now()>=doorReady)}
  }
  world?.pose(player,yaw,pitch)
  world?.story({stage:agentStage(node.value),inside:doorOpen.value,talking:conversation.value?actor.value:null,paused:paused.value||intro.value||bag.value||file.value||history.value||document.hidden})
  if(world&&mode.value==='3d')world.render(dt)
  if(waitingSpeaker&&world&&distance(player,world.target('agent'))<3&&!paused.value&&!bag.value&&!file.value){waitingSpeaker=false;openConversation()}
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
  <section class="rental-scene" aria-label="租房三维现场" :data-renderer="mode==='3d'&&ready?'webgl':'plan'" :data-player-x="position.x.toFixed(2)" :data-player-z="position.z.toFixed(2)" :data-player-y="floorHeight(position).toFixed(2)" :data-heading="heading.toFixed(3)" :data-door-open="doorOpen" :data-door-moving="doorBusy" :data-node="node" :data-locked="locked" :data-npc-x="npc.x.toFixed(2)" :data-npc-z="npc.z.toFixed(2)" :data-npc-visible="npcVisible" :data-npc-departed="npcDeparted" :data-foot-clearance="footClearance?.toFixed(3)">
    <div ref="viewport" class="rental-viewport"><canvas :key="canvasKey" ref="canvas" v-show="mode==='3d'" tabindex="0" aria-label="公寓与院区三维现场" @click="clickCanvas" @webglcontextlost="contextLost"/><div v-if="!ready" class="rental-loading">正在抵达公寓楼下…</div>
      <div v-if="mode==='plan'" class="yard-plan"><div><h2>公寓与物业 · 方位图</h2><p>WASD走动，E交谈或开门，F查看合同。</p></div><svg viewBox="-7 -6 18 33" role="img" aria-label="二楼公寓、楼梯、一楼院区与独立物业位置"><rect x="-4.5" y="-4" width="9" height="11" fill="#d7c7a8" stroke="#74907c" stroke-width=".15"/><path d="M-4.5 4H1.9 M3.35 4H4.5" stroke="#627760" stroke-width=".2"/><text x="-2" y="-2">二楼 · 203室</text><text x="-2" y="6">二楼走廊</text><rect x="4.25" y="4.65" width="3.3" height="1.85" fill="#b8c5af"/><rect x="5.5" y="6.5" width="2.05" height="6.8" fill="#aab8a5"/><path v-for="n in 19" :key="n" :d="`M5.5 ${6.5+n*.34}H7.55`" stroke="#7d8e78" stroke-width=".04"/><text x="5.6" y="10">楼梯</text><text x="-2" y="16">一楼 · 院区</text><rect x="-4.5" y="20" width="9" height="5" fill="#c6d5c8" stroke="#74907c" stroke-width=".15"/><text x="-2" y="24">物业办公室</text><circle cx="2.65" cy="4.1" r=".2" :fill="doorOpen?'#609871':'#8e6652'"/><rect x=".55" y="-1.4" width="1.8" height="1.1" fill="#ae8e65"/><circle cx="-1.65" cy="23.75" r=".25" fill="#84704d"/><circle v-if="agentStage(node)!=='gone'" :cx="npc.x" :cy="npc.z" r=".22" fill="#637dae"/><circle :cx="position.x" :cy="position.z" r=".23" fill="#af583e" stroke="white" stroke-width=".1"/></svg><p>红点：你 · 蓝点：许明</p></div>
    </div>
    <header class="rental-top"><button @click="pause"><Pause :size="17"/>暂停</button><div><small>墨尔本 / 栖禾公寓203</small><h1>钥匙已经拿到了</h1></div><span>{{session.scene.day}} · {{session.scene.clock}}</span></header>
    <aside class="rental-status"><small>你在这里</small><h2>{{place}}</h2><p><KeyRound :size="16"/>{{hasKey?'随身物品：203房门钥匙':'还没有拿到房门钥匙'}}</p><div class="status-line"><span>合同</span><b>{{signed?'已签署':'尚未签署'}}</b></div><div class="status-line"><span>本次支付</span><b>{{paid}} 澳元</b></div><small>{{objective}}</small></aside>
    <div class="rental-toolbar"><button @click="showBag"><FileText :size="17"/>资料夹</button><button @click="history=true;unlock()"><BookOpen :size="17"/>现场记录</button><button @click="switchMode"><Map :size="17"/>{{mode==='3d'?'方位图':'返回3D'}}</button></div>
    <div v-if="renderError||error" class="rental-error" role="alert">{{error||renderError}}</div>
    <div v-if="locked&&!modal&&mode==='3d'" class="crosshair" :class="{target:aim}" aria-hidden="true"></div>
    <div v-if="!modal" class="explore-hud"><p class="location-note" role="status">{{status}}</p><div class="nearby-actions"><button v-for="id in nearby" :key="id" :aria-label="labels[id]" :aria-keyshortcuts="id==='contract'?'F':'E'" :disabled="busy||id==='door'&&doorBusy" @click="interact(id)"><kbd>{{id==='contract'?'F':'E'}}</kbd>{{labels[id]}}</button><button v-if="!locked&&mode==='3d'" class="resume-look" @click="takeControl"><MousePointer2 :size="16"/>继续走动</button></div><p class="controls-note">{{mode==='3d'?(locked?'移动鼠标观察 · ':'点击画面或「继续走动」锁定视角 · '):''}}WASD / 方向键走动 · E 交谈 / 开门 · F 查看合同 · Esc 暂停<span v-if="controlHint">{{controlHint}}</span></p></div>
    <section v-if="conversation&&!intro&&!paused&&!bag&&!file&&!history" class="conversation-panel" aria-label="现场交谈">
      <div class="speaker-line"><span class="speaker-dot"></span><b>{{speaker}}</b><span>{{session.phase}}</span><button aria-label="暂时收起交谈" @click="closeConversation(true)"><X :size="20"/></button></div>
      <div class="spoken-passage"><p v-for="line in lines" :key="line.id">{{line.text}}</p></div>
      <details v-if="card" class="passage-document"><summary><FileText :size="16"/>{{card.title}}</summary><dl><div v-for="row in card.rows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.value}}</dd></div></dl></details>
      <div class="conversation-choices"><button v-for="action in dialogActions" :key="action.id" :disabled="busy" @click="choose(action)">{{action.label}}</button></div>
      <button class="put-away" @click="closeConversation(true)">收起交谈，继续走动</button>
    </section>
    <div v-if="intro" class="rental-shade"><section class="arrival-card" role="dialog" aria-modal="true" aria-labelledby="arrival-title"><span>墨尔本 · 栖禾公寓楼下</span><h2 id="arrival-title">许明已经在楼下等你。</h2><p>下周就要开学，酒店一晚180澳元，明天就得续房。<br>昨晚你在社交平台联系了一套比周边便宜300澳元的公寓直租，线上房东陈志远（Kevin）称刚被外派去悉尼，已托当地代办人许明代取钥匙带看并把打印好的正式合同带来。</p><p>面前是约好看房的公寓楼，身后隔着院区小路，是物业办公室。<br>先与许明碰面，选择看房后到达二楼门口；进屋、看房、翻看合同和下楼走动均由你控制。</p><div><span><MousePointer2 :size="18"/>移动鼠标观察</span><span><kbd>W A S D</kbd>走动</span><span><kbd>E</kbd>交谈 / 开门</span><span><kbd>F</kbd>查看合同</span></div><button :disabled="!ready" @click="begin">{{ready?'开始看房':'正在准备现场…'}}</button><small>点击后接管鼠标，Esc可随时暂停。靠近人物或门锁按E，靠近桌上的合同按F；右上角「资料夹」可随时查看线上聊天与原帖。</small></section></div>
    <div v-if="bag||file||history" class="rental-shade"><section class="rental-file" :class="{'has-document':Boolean(!bag&&!history&&tool?.document)}" role="dialog" aria-modal="true" aria-labelledby="rental-file-title"><button class="file-close" aria-label="关闭资料" @click="closeOverlay(true)"><X/></button><small>{{history?'这次现场发生的事':'随身资料夹'}}</small><h2 id="rental-file-title">{{history?'现场记录':bag?'已取得的材料':tool?.title||'正在取出材料…'}}</h2><div v-if="bag" class="file-list"><button v-for="item in session.tools" :key="item.id" :aria-label="item.title" :disabled="busy" @click="openTool(item.id)"><FileText :size="21"/><span>{{item.title}}<small>{{item.subtitle}}</small></span><Check v-if="item.viewed" :size="17"/></button></div><div v-else-if="history" class="history-list"><article v-for="message in session.messages.filter(m=>m.role!=='system')" :key="message.id"><small>{{message.role==='user'?'你':session.actors[message.actor||'self']?.name}} · {{message.day}}</small><p>{{message.text}}</p></article></div><template v-else-if="tool&&tool.document"><div class="doc-sheet" :class="'doc-'+tool.document.kind"><header class="doc-head"><div class="doc-head-top"><div><h3 v-if="tool.document.header_org">{{tool.document.header_org}}</h3><p v-if="tool.document.subtitle_en" class="doc-en">{{tool.document.subtitle_en}}</p></div><span v-if="tool.document.badge" class="doc-badge">{{tool.document.badge}}</span></div><div v-if="tool.document.doc_no||tool.document.doc_date" class="doc-meta"><span v-if="tool.document.doc_no">{{tool.document.doc_no}}</span><span v-if="tool.document.doc_date">{{tool.document.doc_date}}</span></div><div v-if="tool.document.tags?.length" class="doc-tags"><span v-for="tag in tool.document.tags" :key="tag">{{tag}}</span></div></header><section v-if="tool.document.parties?.length" class="doc-parties"><div v-for="party in tool.document.parties" :key="party.role" class="doc-party"><span>{{party.role}}</span><strong>{{party.name}}</strong><small>{{party.detail}}</small></div></section><section v-if="tool.document.summary_grid?.length" class="doc-grid"><div v-for="cell in tool.document.summary_grid" :key="cell.label" class="doc-cell"><span>{{cell.label}}</span><strong>{{cell.value}}</strong></div></section><section v-if="tool.document.chat_log?.length" class="doc-chat"><div v-for="(item,idx) in tool.document.chat_log" :key="idx" class="doc-bubble" :class="item.side"><small>{{item.sender}} · {{item.time}}</small><p>{{item.text}}</p></div></section><table v-if="tool.document.checklist_items?.length" class="doc-checklist"><thead><tr><th>核验区域</th><th>交付物品与配套设施</th><th>现场状态</th></tr></thead><tbody><tr v-for="row in tool.document.checklist_items" :key="row.area"><td>{{row.area}}</td><td>{{row.item}}</td><td>{{row.status}}</td></tr></tbody></table><section v-if="tool.document.clauses?.length" class="doc-clauses"><article v-for="clause in tool.document.clauses" :key="clause.heading" class="doc-clause"><h4>{{clause.heading}}</h4><p v-for="(para,i) in clause.paragraphs" :key="i">{{para}}</p></article></section><section v-if="tool.document.payment_box" class="doc-payment"><h4>{{tool.document.payment_box.title}}</h4><dl><div v-for="row in tool.document.payment_box.rows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.value}}</dd></div></dl><p v-if="tool.document.payment_box.note" class="doc-pay-note">{{tool.document.payment_box.note}}</p></section><section v-if="tool.document.signatures?.length" class="doc-signatures"><div v-for="sig in tool.document.signatures" :key="sig.role" class="doc-sig"><span class="sig-role">{{sig.role}}</span><strong class="sig-name" :class="{signed:sig.stamped}">{{sig.name}}</strong><span v-if="sig.stamped" class="sig-stamp">经办核签</span><small>{{sig.status}}<template v-if="sig.date"> · {{sig.date}}</template></small></div></section><p v-if="tool.document.footnote" class="doc-footnote">{{tool.document.footnote}}</p></div><small class="doc-source">{{tool.source_label}}</small></template><template v-else-if="tool"><p>{{tool.body}}</p><dl><div v-for="row in tool.rows" :key="row.label"><dt>{{row.label}}</dt><dd>{{row.value}}</dd></div></dl><small>{{tool.source_label}}</small></template><button class="file-done" @click="closeOverlay(true)">放下材料，回到现场</button></section></div>
    <div v-if="paused" class="rental-shade"><section class="arrival-card pause-card" role="dialog" aria-modal="true" aria-labelledby="pause-title"><span>现场暂停</span><h2 id="pause-title">先在这里停一下。</h2><p>可以继续探索，也可以结束本次经历查看结果。<br>已经签署和支付的记录会保留。</p><button @click="paused=false;takeControl()">继续体验</button><button :disabled="busy" @click="paused=false;emit('action','stop')">结束并查看结果</button><button @click="emit('leave')">退出本次，回到首页</button></section></div>
    <SceneDialog v-if="consent" title="确认签约与付款" eyebrow="203室 · 合同与首期款" confirm-label="确认签约并付款" :description="consent.confirm!" :busy="busy" @cancel="consent=null" @confirm="confirm"/>
  </section>
</template>

<style scoped>
.rental-scene{position:fixed;inset:0;z-index:60;background:#293d41;color:#f7f5ec;font-family:var(--font-sans,system-ui,sans-serif);overflow:hidden}.rental-viewport{position:absolute;inset:0}.rental-viewport canvas{display:block;width:100%;height:100%;outline:none;cursor:pointer}.rental-loading{position:absolute;inset:0;display:grid;place-items:center;background:#263d38;font-size:20px}.rental-top{position:absolute;inset:0 0 auto;display:flex;align-items:center;gap:26px;padding:23px 30px;background:linear-gradient(#142c2ae6,transparent);pointer-events:none}.rental-top>*{pointer-events:auto}.rental-top>button,.rental-toolbar button{display:flex;gap:8px;align-items:center;padding:10px 13px;border:1px solid #ffffff40;border-radius:6px;background:#193c36c9;color:#f8f5e9;font-size:14px}.rental-top h1{font-size:23px;letter-spacing:.06em;font-weight:500;margin:5px 0}.rental-top small{font-size:12px;letter-spacing:.08em}.rental-top>span{margin-left:auto;font-size:15px}.rental-top>span small{display:block;text-align:right;margin-top:5px;font-size:11px;color:#d0dad1}.rental-status{position:absolute;left:30px;top:125px;width:220px;padding:20px;border:1px solid #ffffff30;border-radius:8px;background:#143930c9;backdrop-filter:blur(12px)}.rental-status>small{color:#d0dbcd;font-size:12px;line-height:1.7}.rental-status h2{font-size:21px;font-weight:500;margin:7px 0 18px}.rental-status p{font-size:13px;display:flex;align-items:center;gap:7px}.status-line{display:flex;justify-content:space-between;font-size:13px;margin:14px 0}.status-line b{font-weight:500}.rental-toolbar{position:absolute;top:125px;right:30px;display:flex;gap:6px}.rental-toolbar button{font-size:13px;padding:9px 11px}.rental-error{position:absolute;top:190px;right:30px;max-width:460px;padding:14px 18px;background:#f6e2b9;color:#4e3c27;border-radius:6px;font-size:14px;line-height:1.7}.crosshair{position:absolute;left:50%;top:50%;width:5px;height:5px;border:1px solid #fff;border-radius:50%;box-shadow:0 0 4px #0008;pointer-events:none;transform:translate(-50%,-50%)}.crosshair.target{width:9px;height:9px;box-shadow:0 0 0 4px #ebd6a340}.explore-hud{position:absolute;bottom:0;left:0;right:0;display:flex;align-items:center;flex-direction:column;padding:35px 20px 17px;background:linear-gradient(transparent,#142e2bdb);pointer-events:none}.explore-hud>*{pointer-events:auto}.location-note{padding:8px 16px;background:#173c35cc;border-radius:5px;font-size:13px;margin:0 0 10px;max-width:740px;text-align:center}.nearby-actions{display:flex;gap:9px;margin-bottom:13px;min-height:42px}.nearby-actions button{background:#f0e4c9;color:#2c4438;border:1px solid #fff1d5;border-radius:5px;padding:11px 15px;display:flex;align-items:center;gap:9px;font-size:14px}.nearby-actions .resume-look{background:#244b40d9;color:#fff;border-color:#93ac9c}kbd{font:inherit;font-size:11px;display:inline-block;border:1px solid currentColor;border-radius:3px;padding:1px 4px;opacity:.8}.place-navigation{display:flex;flex-direction:row;align-items:center;gap:4px;width:max-content;max-width:100%;padding:5px;border:1px solid #ffffff40;border-radius:7px;background:#193e36e6}.place-navigation>span{display:flex;align-items:center;gap:6px;white-space:nowrap;padding:0 12px;font-size:13px;color:#ccd5c3}.place-navigation>button{display:block;flex:none;width:auto;height:auto;min-height:39px;border-radius:4px;padding:9px 16px;white-space:nowrap;font-size:14px;color:#f2efe4}.place-navigation>button:hover{background:#eedebc;color:#304638}.controls-note{font-size:12px;margin:10px 0 0;color:#e1e6d7;line-height:1.5}.controls-note span{display:block;color:#f2dba6}.conversation-panel{position:absolute;bottom:24px;left:50%;transform:translateX(-50%);width:min(900px,calc(100% - 70px));max-height:68vh;overflow:auto;padding:23px 28px 19px;border:1px solid #fff4d640;border-radius:10px;background:#122e29f2;box-shadow:0 15px 60px #001b2544;backdrop-filter:blur(16px)}.speaker-line{display:flex;align-items:center;gap:10px;font-size:16px}.speaker-line>span:last-of-type{margin-left:auto;font-size:12px;color:#c2cebf}.speaker-dot{width:6px;height:6px;background:#d5bc82;border-radius:50%}.speaker-line b{font-weight:500}.speaker-line button{padding:0 0 0 12px;display:grid;place-items:center}.spoken-passage p{font-size:16px;line-height:1.85;margin:14px 0;color:#fff7e7}.conversation-choices{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:17px}.conversation-choices button{border:1px solid #cfdfc650;border-radius:5px;background:#ffffff09;text-align:left;color:#f5edda;font-size:14px;line-height:1.65;padding:11px 14px}.conversation-choices button:hover{background:#ebdabf;color:#263c30;border-color:#ebdabf}.spoken-question{display:flex;gap:8px;margin-top:14px;border-top:1px solid #ffffff25;padding-top:13px}.spoken-question input{flex:1;min-width:0;background:#0002;color:#fff;border:1px solid #ffffff35;border-radius:5px;padding:10px;font-size:14px;outline-offset:1px}.spoken-question button{font-size:13px;border:1px solid #ffffff35;padding:0 13px;border-radius:5px;white-space:nowrap}.passage-document{border:1px solid #d5dfca30;border-radius:5px;font-size:13px;padding:10px 14px}.passage-document summary{display:flex;align-items:center;gap:8px;cursor:pointer;color:#e3d6b9}.passage-document dl{font-size:13px;margin:12px 0}.passage-document dl>div,.rental-file dl>div{display:grid;grid-template-columns:130px 1fr;gap:18px;border-bottom:1px solid #ffffff20;padding:10px 0;line-height:1.7}.passage-document dt{color:#bdcaba}.rental-shade{position:absolute;inset:0;z-index:30;background:#132f2870;backdrop-filter:blur(5px);display:grid;place-items:center;padding:25px}.arrival-card{width:min(610px,100%);padding:38px 43px;background:#f7f3e8f5;color:#2b4339;border:1px solid #fff8e7;border-radius:10px;box-shadow:0 24px 100px #051c1e55}.arrival-card>span{font-size:13px;color:#70806e;letter-spacing:.08em}.arrival-card h2{font-size:33px;font-weight:500;letter-spacing:.06em;margin:17px 0 22px}.arrival-card p{font-size:16px;line-height:2}.arrival-card>div{display:flex;gap:20px;margin:26px 0;font-size:13px}.arrival-card>div span{display:flex;align-items:center;gap:6px}.arrival-card>button{display:block;width:100%;background:#335d4e;color:#fff;padding:15px 20px;border-radius:5px;font-size:16px}.arrival-card>small{display:block;font-size:12px;color:#7e8773;margin-top:14px;line-height:1.8}.pause-card>button+button{margin-top:10px;background:#e1e5d8;color:#3e594c}.rental-file{position:relative;width:min(720px,100%);max-height:85vh;overflow:auto;padding:34px 40px;background:#f8f4e9;color:#33483c;border-radius:9px;box-shadow:0 20px 100px #081b1d66}.rental-file>small{font-size:12px;color:#788373}.rental-file h2{font-size:26px;font-weight:500;margin:12px 0 24px}.rental-file p{font-size:15px;line-height:1.9}.file-close{position:absolute;right:18px;top:18px}.rental-file dl{margin:20px 0}.rental-file dl>div{border-color:#d5d5c7;font-size:15px}.rental-file dt{color:#7d8471}.file-done{margin-top:25px;width:100%;padding:14px 18px;background:#315747;color:#fff;border-radius:5px;font-size:15px}.file-list{display:grid;gap:9px}.file-list button{display:flex;gap:14px;text-align:left;align-items:center;padding:15px;border:1px solid #d9dbce;border-radius:6px;font-size:16px}.file-list button>span{flex:1}.file-list small{display:block;font-size:12px;margin-top:6px;color:#8a8d7a}.history-list article{border-bottom:1px solid #d9d9ca;padding:15px 0}.history-list small{font-size:12px;color:#77816e}.history-list p{margin:6px 0}.fallback-map{position:absolute;inset:20% 27% 25%;color:#2b4438;text-align:center;background:#dce3d4;padding:25px;border-radius:8px}.fallback-map h2{font-size:20px}.map-room{height:55%;padding:25px;background:#eadbc1;border:4px solid #708570;position:relative}.map-room>span{font-size:24px}.map-room b{position:absolute;bottom:0;right:20%;font-size:13px;background:#ad8e61;padding:7px 14px}.map-room b.open{background:#849a6d}.map-lobby{padding:20px;background:#b7c6b4}.rental-scene button:focus-visible{outline:3px solid #deb666;outline-offset:3px}.rental-scene button:disabled{opacity:.5;cursor:wait}
@media(max-height:760px){.rental-top{padding-top:16px}.rental-status,.rental-toolbar{top:105px}.rental-status{width:200px;padding:16px}.rental-status h2{font-size:18px}.conversation-panel{bottom:15px;max-height:66vh;padding:18px 24px}.spoken-passage p{margin:10px 0;font-size:15px}.conversation-choices button{padding:8px 12px}.arrival-card{padding:25px 35px}.arrival-card p{font-size:15px}.arrival-card h2{font-size:28px}}
.conversation-choices{grid-template-columns:1fr}.conversation-choices button{background:#e6d4b0;color:#273e33;border-color:#e6d4b0;font-weight:500;font-size:15px}.put-away{display:block;margin-top:14px;color:#c6d1c0;font-size:12px;text-decoration:underline;text-underline-offset:4px}.yard-plan{position:absolute;inset:105px 21% 125px 30%;display:flex;align-items:center;flex-direction:column;background:#e1e4d6;color:#334e40;border:1px solid #a4b39e;border-radius:9px;padding:10px}.yard-plan h2{font-size:17px;font-weight:500;text-align:center;margin:4px}.yard-plan p{font-size:12px;text-align:center;margin:4px}.yard-plan svg{flex:1;width:100%;min-height:0}.yard-plan svg text{font: .45px Microsoft YaHei,sans-serif}.rental-status>small:last-child{display:block;padding-top:10px;border-top:1px solid #ffffff25;margin-top:15px}.rental-status{width:232px}.rental-toolbar button{background:#163b32e8}
.rental-file.has-document{width:min(860px,100%);padding:28px 34px;background:#efeae0}
.rental-file.has-document h2{margin:8px 0 16px;font-size:21px;color:#2c4036}
.doc-sheet{background:#fffefb;color:#222c27;border:1px solid #d7d2c4;border-radius:4px;padding:30px 34px;box-shadow:0 4px 18px #1a282214}
.doc-sheet.doc-contract{border-top:4px solid #264339}
.doc-sheet.doc-official{border-top:4px solid #3c5468}
.doc-sheet.doc-receipt{border-top:4px solid #2f6a4f}
.doc-sheet.doc-checklist{border-top:4px solid #6b5d47}
.doc-sheet.doc-listing{border-top:4px solid #99653f}
.doc-sheet.doc-chat{background:#f7f6f1;padding:24px 26px}
.doc-head{padding-bottom:16px;margin-bottom:18px;border-bottom:2px double #b9b3a3}
.doc-head-top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
.doc-head h3{margin:0;font-size:22px;font-weight:600;letter-spacing:.04em;color:#1d2f28}
.doc-en{margin:5px 0 0;font-size:11px;letter-spacing:.12em;color:#6d7870;text-transform:uppercase}
.doc-badge{flex:none;font-size:12px;font-weight:500;padding:4px 10px;border-radius:3px;background:#e8efe9;color:#264a3b;border:1px solid #bfd1c4}
.doc-official .doc-badge{background:#e7eef4;color:#2b475d;border-color:#bdd0df}
.doc-meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 20px;margin-top:12px;font-size:12px;color:#5c665f;font-family:ui-monospace,Consolas,monospace}
.doc-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.doc-tags span{font-size:12px;padding:3px 9px;border-radius:999px;background:#f4ece1;color:#7a4f2d}
.doc-parties{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:18px}
.doc-party{padding:12px 14px;background:#faf8f2;border:1px solid #e0dacb;border-radius:4px}
.doc-party span{display:block;font-size:11px;color:#6c756c;margin-bottom:4px}
.doc-party strong{display:block;font-size:15px;font-weight:600;color:#1d2d26;margin-bottom:4px}
.doc-party small{display:block;font-size:12px;line-height:1.55;color:#59645c}
.doc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px;background:#ddd7c8;border:1px solid #ddd7c8;margin-bottom:20px}
.doc-cell{background:#fffefb;padding:11px 14px}
.doc-cell span{display:block;font-size:11px;color:#6f786f;margin-bottom:4px}
.doc-cell strong{display:block;font-size:14px;font-weight:500;line-height:1.55;color:#1f2e28}
.doc-clauses{display:grid;gap:14px;margin:18px 0}
.doc-clause h4{margin:0 0 6px;font-size:15px;font-weight:600;color:#1e352d;padding-left:9px;border-left:3px solid #3a5d4f}
.doc-clause p{margin:5px 0;font-size:14px;line-height:1.85;color:#2d3a34;text-align:justify}
.doc-payment{margin:20px 0;padding:16px 18px;background:#f6f9f6;border:1px solid #c4d3c8;border-radius:4px}
.doc-payment h4{margin:0 0 10px;font-size:14px;font-weight:600;color:#214034}
.doc-payment dl{margin:0}
.doc-payment dl>div{display:grid;grid-template-columns:190px 1fr;gap:14px;padding:7px 0;border-bottom:1px dashed #d0dcd3;font-size:13.5px}
.doc-payment dl>div:last-child{border-bottom:none}
.doc-payment dt{color:#58695f}
.doc-payment dd{margin:0;font-weight:500;color:#1b2c25;font-family:ui-monospace,Consolas,Microsoft YaHei,monospace}
.doc-pay-note{margin:10px 0 0;font-size:12.5px;line-height:1.65;color:#4f6257}
.doc-checklist{width:100%;border-collapse:collapse;margin:16px 0;font-size:13.5px}
.doc-checklist th,.doc-checklist td{border:1px solid #dcd6c7;padding:9px 12px;text-align:left;line-height:1.6}
.doc-checklist th{background:#f5f2e9;color:#4b574e;font-weight:600}
.doc-chat{display:grid;gap:12px;margin:14px 0}
.doc-bubble{max-width:86%;padding:11px 15px;border-radius:8px;border:1px solid #ddd9cc;background:#fff}
.doc-bubble.self{justify-self:end;background:#e4efe8;border-color:#c2d7ca}
.doc-bubble small{display:block;font-size:11.5px;color:#68746b;margin-bottom:4px}
.doc-bubble p{margin:0;font-size:14px;line-height:1.75;color:#22312a}
.doc-signatures{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;margin-top:22px;padding-top:18px;border-top:1px solid #d9d3c4}
.doc-sig{position:relative;padding:14px 16px;background:#faf8f2;border:1px dashed #c8c1b1;border-radius:4px}
.sig-role{display:block;font-size:12px;color:#667066;margin-bottom:8px}
.sig-name{display:block;font-size:16px;font-weight:600;color:#1e2f28;margin-bottom:6px;letter-spacing:.03em}
.sig-name.signed{font-family:KaiTi,STKaiti,Georgia,serif;font-size:18px;color:#233b31}
.sig-stamp{position:absolute;right:14px;top:14px;padding:3px 7px;border:1.5px solid #b6483e;color:#b6483e;border-radius:3px;font-size:11px;font-weight:600;letter-spacing:.08em;transform:rotate(-8deg);opacity:.85;background:#fff6f5cc}
.doc-sig small{display:block;font-size:12px;color:#6e786f}
.doc-footnote{margin:18px 0 0;padding-top:12px;border-top:1px solid #ebe6da;font-size:12px;line-height:1.7;color:#737c73}
.doc-source{display:block;margin-top:12px;font-size:12px;color:#6d786b}
@media(max-width:680px){.doc-sheet{padding:20px 18px}.doc-grid{grid-template-columns:1fr}.doc-payment dl>div{grid-template-columns:1fr;gap:4px}}

</style>
