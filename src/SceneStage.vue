<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CourtyardArt from './CourtyardArt.vue'
import { createStage, type StageMode, type StageState, type StageReport } from './three/stage'
const props=withDefaults(defineProps<{mode:StageMode; speaker?:string; received?:boolean; showHandset?:boolean; packed?:boolean; paused?:boolean; phoneOpen?:boolean; exploring?:boolean; canLeave?:boolean}>(),{speaker:'',received:false,showHandset:false,packed:false,paused:false,phoneOpen:false,exploring:false,canLeave:false})
const emit=defineEmits<{'pick-phone':[]; 'return-talk':[]; door:[]; availability:[enabled:boolean]}>()
const canvas=ref<HTMLCanvasElement|null>(null)
const renderer=ref<'loading'|'three'|'fallback'>('loading')
const info=ref<StageReport>({holder:props.received?'friend':'seller',handset:false,frames:0,sellerX:31.5,friendX:68.5,friendVisible:false,yaw:0,pitch:0,cameraX:0,cameraY:0,cameraZ:0,lookLocked:false,dragOnly:false,playerX:0,playerZ:0,moving:false,nearDesk:false,nearDoor:false,nearFriend:false})
watch(renderer,value=>emit('availability',value==='three'))
let stage:ReturnType<typeof createStage>|undefined
const state=():StageState=>({speaker:props.speaker,received:props.received,showHandset:props.showHandset,packed:props.packed,paused:props.paused,phoneOpen:props.phoneOpen,exploring:props.exploring,canLeave:props.canLeave})
const description=computed(()=>props.mode==='room'?'家中，窗边的书桌上放着手机、原盒和纸袋。':props.received?'单元门口。取货人已接过装着手机和原盒的纸袋，你的手已经松开。':props.showHandset?'你把手机拿在手里给对方看，原盒仍在你拎着的袋子里。':'单元门口。你拎着装有手机和原盒的纸袋，对面是山禾的朋友。')
onMounted(()=>{
  try {stage=createStage(canvas.value!,props.mode,state(),v=>{info.value=v},()=>{renderer.value='fallback'},()=>emit('pick-phone'),()=>emit('door'),()=>emit('return-talk'));renderer.value='three'}
  catch {stage?.dispose();renderer.value='fallback'}
})
watch(()=>[props.speaker,props.received,props.showHandset,props.packed,props.paused,props.phoneOpen,props.exploring,props.canLeave],()=>stage?.update(state()))
onBeforeUnmount(()=>stage?.dispose())
function direction(event:PointerEvent,key:string,down:boolean){
  if(down)(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  stage?.setDirection(key,down)
}
const directions=[{key:'w',label:'向前走',text:'↑'},{key:'a',label:'向左走',text:'←'},{key:'s',label:'向后走',text:'↓'},{key:'d',label:'向右走',text:'→'}]

</script>
<template>
  <div class="scene-stage" :class="[mode,{exploring}]" :data-renderer="renderer" :data-parcel-holder="renderer==='fallback'?(received?'friend':'seller'):info.holder" :data-handset-visible="renderer==='fallback'?showHandset&&!received:info.handset" :data-frames="info.frames" :data-player-x="info.playerX.toFixed(3)" :data-player-z="info.playerZ.toFixed(3)" :data-near-desk="info.nearDesk" :data-near-door="info.nearDoor" :data-moving="info.moving" :data-view="renderer==='three'?'first-person':'flat'" :data-look-locked="info.lookLocked" :data-yaw="info.yaw.toFixed(4)" :data-pitch="info.pitch.toFixed(4)" :data-camera-x="info.cameraX.toFixed(3)" :data-camera-y="info.cameraY.toFixed(3)" :data-camera-z="info.cameraZ.toFixed(3)">
    <div class="scene-visual" role="img" :aria-label="description">
      <canvas ref="canvas" v-show="renderer!=='fallback'" tabindex="0" aria-label="第一人称场景，点击后移动鼠标环顾，按 Esc 释放鼠标"/>
      <CourtyardArt v-if="renderer==='fallback'&&mode==='courtyard'" :speaker="speaker" :received="received" :show-handset="showHandset"/>
      <div v-if="renderer==='fallback'&&mode==='room'" class="room-fallback" aria-hidden="true"><div class="room-window"></div><div class="room-desk"><i></i><span></span><b></b></div></div>
    </div>
    <div v-if="mode==='courtyard'&&renderer==='fallback'" class="cast-labels" aria-hidden="true"><span :style="{left:info.sellerX+'%'}">你 · 卖家</span><span :style="{left:info.friendX+'%'}">浅夹克男子</span></div>
    <span v-if="mode==='courtyard'&&renderer==='three'&&!exploring&&info.friendVisible" class="person-caption" :style="{left:info.friendX+'%'}" aria-hidden="true">浅夹克男子</span>
    <div v-if="renderer==='three'&&!phoneOpen&&!paused" class="look-controls">
      <span class="look-help">{{info.lookLocked?'移动鼠标环顾 · Esc 释放鼠标':info.dragOnly?'按住画面拖动环顾': '点击画面后移动鼠标环顾 · Esc 释放鼠标'}}</span>
      <button v-if="!info.lookLocked" class="reset-look" @click="stage?.centerLook()">回正视角</button>
      <span v-if="info.lookLocked" class="crosshair" aria-hidden="true"></span>
    </div>
    <div v-if="renderer==='three'&&exploring&&!phoneOpen&&!paused" class="walk-controls">
      <span class="walk-help">WASD / 方向键移动 · E 互动</span>
      <div class="direction-pad" role="group" aria-label="行走方向">
        <button v-for="d in directions" :key="d.key" :class="'dir-'+d.key" :aria-label="d.label" @pointerdown.prevent="direction($event,d.key,true)" @pointerup="direction($event,d.key,false)" @pointercancel="direction($event,d.key,false)" @lostpointercapture="stage?.setDirection(d.key,false)" @keydown.space.prevent="stage?.setDirection(d.key,true)" @keyup.space.prevent="stage?.setDirection(d.key,false)" @keydown.enter.prevent="stage?.setDirection(d.key,true)" @keyup.enter.prevent="stage?.setDirection(d.key,false)" @blur="stage?.setDirection(d.key,false)">{{d.text}}</button>
      </div>
      <button v-if="mode==='courtyard'&&info.nearFriend" class="back-to-talk" @click="emit('return-talk')">E · 与取货人交谈</button>
      <button v-if="mode==='room'&&info.nearDoor&&canLeave" class="door-interact" @click="emit('door')">E · 带上纸袋，下楼</button>
      <span v-else-if="mode==='room'&&info.nearDesk" class="desk-interact">E · 拿起手机</span>
    </div>
  </div>
</template>
<style scoped>
.scene-stage{position:relative;width:100%;overflow:hidden;background:#ccd6c4}
.scene-visual{height:100%;width:100%}.scene-stage canvas{display:block;width:100%;height:100%;touch-action:pan-y}
.courtyard{height:clamp(290px,43vw,430px)}
.room{height:100%}.courtyard.exploring{height:calc(100dvh - 62px);min-height:420px}.room canvas{cursor:crosshair}.room canvas:active{cursor:crosshair}
.courtyard-art{height:100%;width:100%;object-fit:cover}
.cast-labels span{position:absolute;bottom:12px;transform:translateX(-50%);padding:4px 11px;border-radius:1em;background:#293e36e8;color:#fff8e7;font-size:clamp(13px,1.5vw,16px);white-space:nowrap;pointer-events:none}
.room-fallback{height:100%;background:linear-gradient(120deg,#a9b8a0,#e0d3b8);position:relative}
.room-window{position:absolute;left:15%;top:12%;width:28%;height:36%;background:linear-gradient(150deg,#e1eadc,#8eada0);border:12px solid #eae5d1;box-shadow:20px 12px 0 #8497814d}
.room-desk{position:absolute;left:20%;right:12%;top:55%;height:24%;background:#b28c61;transform:skewY(-5deg);border-bottom:20px solid #856f51;box-shadow:20px 70px 40px #52614e40}
.room-desk i{position:absolute;left:55%;top:25%;width:45px;height:80px;background:#315c57;border:5px solid #203e38;border-radius:9px;transform:rotate(-12deg)}
.room-desk span{position:absolute;left:20%;top:10%;width:60px;height:95px;background:#eee8d5;border:2px solid #bfb69d;transform:rotate(8deg)}
.room-desk b{position:absolute;left:32%;top:-40%;width:80px;height:95px;background:#bf9b66;border:3px solid #8c6f48}
@media(max-width:480px){.courtyard{height:300px}.cast-labels span{bottom:10px}}
.walk-controls{position:absolute;inset:0;pointer-events:none}
.walk-help{position:absolute;left:20px;bottom:166px;font-size:14px;background:#233d34cc;color:#fff6e5;border-radius:7px;padding:6px 10px}
.direction-pad{position:absolute;left:20px;bottom:24px;display:grid;grid-template-columns:repeat(3,42px);grid-template-rows:repeat(2,42px);gap:5px;pointer-events:auto;touch-action:none}
.direction-pad button{border:1px solid #ffffff75;border-radius:10px;background:#203e35ba;color:#fff9e6;font-size:24px;touch-action:none}
.direction-pad button:active{background:#d9c49b;color:#17392b}.dir-w{grid-column:2}.dir-a{grid-row:2;grid-column:1}.dir-s{grid-row:2;grid-column:2}.dir-d{grid-row:2;grid-column:3}
.back-to-talk{position:absolute;right:22px;bottom:30px;pointer-events:auto;font:inherit;font-size:18px;padding:13px 20px;border:1px solid #dfc99e;border-radius:12px;background:#fff6e3;color:#274b39}
.door-interact,.desk-interact{position:absolute;left:50%;top:48%;transform:translateX(-50%);border:1px solid #d9c8a6;border-radius:10px;background:#fff6e3ee;color:#274b39;font:inherit;font-size:17px;padding:10px 16px}.door-interact{pointer-events:auto}.desk-interact{pointer-events:none;top:39%;font-size:14px}.scene-stage canvas:focus-visible{outline:3px solid #deba7c;outline-offset:-3px}
@media(max-width:650px){.walk-help{font-size:12px;left:12px;bottom:126px;max-width:145px}.direction-pad{left:12px;bottom:18px;grid-template-columns:repeat(3,36px);grid-template-rows:repeat(2,40px)}.back-to-talk{right:12px;padding:10px 14px}}
.look-controls{position:absolute;inset:0;pointer-events:none}
.look-help{position:absolute;left:50%;top:12px;transform:translateX(-50%);padding:6px 12px;border-radius:8px;background:#243b32dc;color:#fff7e7;font-size:14px;white-space:nowrap;max-width:calc(100% - 24px)}
.reset-look{position:absolute;right:14px;top:48px;pointer-events:auto;background:#fff6e4e8;border:1px solid #c3cbb8;color:#2b493b;font:inherit;font-size:14px;border-radius:8px;padding:7px 12px}
.room .look-help{top:78px}.room .reset-look{top:116px}
.crosshair{position:absolute;left:50%;top:50%;width:6px;height:6px;transform:translate(-50%,-50%);border:1px solid #263e35;border-radius:50%;background:#fff9e5;box-shadow:0 0 3px #21372c}
.person-caption{position:absolute;bottom:12px;transform:translateX(-50%);padding:4px 11px;border-radius:1em;background:#293e36e8;color:#fff8e7;font-size:16px;white-space:nowrap;pointer-events:none}
@media(max-width:650px){.look-help{font-size:12px}.room .look-help{top:39px}.room .reset-look{top:195px}}
@media(pointer:coarse){.look-help{display:none}.scene-stage canvas{touch-action:none}}
</style>
