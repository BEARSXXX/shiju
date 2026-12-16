<script setup lang="ts">
import {nextTick,onBeforeUnmount,ref,watch} from 'vue'
const props=defineProps<{title:string;description:string;confirmLabel?:string;eyebrow?:string;busy?:boolean}>()
const emit=defineEmits<{confirm:[];cancel:[]}>()
const dialog=ref<HTMLElement|null>(null)
const previous=document.activeElement as HTMLElement|null
function keys(event:KeyboardEvent){
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(!props.busy)emit('cancel')}
  if(event.key!=='Tab')return
  const buttons=[...dialog.value!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
  if(!buttons.length)return
  if(event.shiftKey&&document.activeElement===buttons[0]){event.preventDefault();buttons.at(-1)?.focus()}
  else if(!event.shiftKey&&document.activeElement===buttons.at(-1)){event.preventDefault();buttons[0]?.focus()}
}
watch(dialog,async value=>{if(value){await nextTick();value.querySelector('button')?.focus({preventScroll:true})}})
onBeforeUnmount(()=>{if(previous?.isConnected)previous.focus({preventScroll:true})})
</script>
<template><div class="choice-shade" @keydown="keys"><section ref="dialog" class="choice-paper" role="dialog" aria-modal="true" aria-labelledby="choice-title"><small>{{eyebrow||'本次模拟操作'}}</small><h2 id="choice-title">{{props.title}}</h2><p>{{description}}</p><div><button :disabled="busy" @click="$emit('cancel')">返回</button><button :disabled="busy" class="choice-confirm" @click="$emit('confirm')">{{confirmLabel||'确认模拟选择'}}</button></div></section></div></template>
<style scoped>
.choice-shade{position:fixed;inset:0;z-index:150;display:grid;place-items:center;padding:24px;background:rgba(0,0,0,0.44);backdrop-filter:blur(14px)}.choice-paper{width:min(600px,94vw);background:#ffffff;color:#1d1d1f;padding:34px 38px;border-radius:24px;box-shadow:0 24px 80px rgba(0,0,0,0.28)}.choice-paper small{font-size:13.5px;font-weight:600;color:#0071e3}.choice-paper h2{margin:10px 0 14px;font-size:24px;font-weight:700;color:#1d1d1f}.choice-paper p{font-size:16px;line-height:1.78;color:#424245}.choice-paper>div{display:flex;justify-content:flex-end;gap:12px;margin-top:24px}.choice-paper button{padding:12px 22px;border:0;border-radius:980px;background:#f5f5f7;color:#1d1d1f;font-size:15.5px;font-weight:600}.choice-paper button:hover{background:#e8e8ed}.choice-paper .choice-confirm{background:#0071e3;color:#ffffff}.choice-paper .choice-confirm:hover{background:#0077ed}
</style>
