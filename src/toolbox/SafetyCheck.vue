<script setup lang="ts">
import QrPreview from './QrPreview.vue'
import FileCheck from './FileCheck.vue'
import type { SafetyTab } from './safetyNavigation'
const tab=defineModel<SafetyTab>('tab',{default:'qr'})
const tabs=[{id:'qr',name:'二维码'},{id:'url',name:'网址链接'},{id:'file',name:'陌生文件'}] as const
function move(event:KeyboardEvent) {
  const index=tabs.findIndex(t=>t.id===tab.value)
  const next=event.key==='ArrowRight'?(index+1)%3:event.key==='ArrowLeft'?(index+2)%3:event.key==='Home'?0:event.key==='End'?2:-1
  if(next<0)return
  event.preventDefault();tab.value=tabs[next].id
  ;(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus()
}
</script>
<template><section class="tool-panel safety-check">
  <h2>陌生内容安全预检</h2>
  <p>不直接访问陌生网址，不运行陌生文件，先检查可疑特征。</p>
  <div class="safety-tabs" role="tablist" aria-label="预检内容类型" @keydown="move">
    <button v-for="item in tabs" :id="'safety-tab-'+item.id" :key="item.id" role="tab" :aria-selected="tab===item.id" aria-controls="safety-content" :tabindex="tab===item.id?0:-1" @click="tab=item.id">{{item.name}}</button>
  </div>
  <div id="safety-content" role="tabpanel" :aria-labelledby="'safety-tab-'+tab">
    <KeepAlive><FileCheck v-if="tab==='file'" embedded/><QrPreview v-else :key="tab" :mode="tab" embedded/></KeepAlive>
  </div>
  <p class="scope-note">仅在浏览器本地进行非执行式静态预检，不是虚拟机安全沙箱或病毒查杀软件，不能保证网址或文件安全。</p>
</section></template>
<style scoped>
.safety-tabs { display:flex; gap:8px; margin:20px 0; border-bottom:1px solid #d5e0e2; padding-bottom:12px; }
.safety-tabs button { flex:1; padding:10px 6px; }
.safety-tabs [aria-selected=true] { background:#285465; color:white; border-color:#285465; }
.scope-note { margin-top:24px; font-size:14px; color:#526775; }
</style>
