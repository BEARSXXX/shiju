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
.choice-shade{position:fixed;inset:0;z-index:150;display:grid;place-items:center;padding:30px;background:#101c26b8;backdrop-filter:blur(8px)}.choice-paper{width:min(520px,100%);background:#fcfaf4;color:#24362e;padding:36px;border-radius:12px;box-shadow:0 24px 100px #0006}.choice-paper small{font-size:13px;color:#6b7b6f}.choice-paper h2{margin:12px 0 18px;font-size:25px}.choice-paper p{font-size:16px;line-height:1.9}.choice-paper>div{display:flex;justify-content:flex-end;gap:12px;margin-top:25px}.choice-paper button{padding:13px 20px;border:1px solid #bdc9bd;border-radius:6px;background:#eff0e9;color:#304a40;font-size:15px}.choice-paper .choice-confirm{background:#315c4e;color:#fff;border-color:#315c4e}
</style>
