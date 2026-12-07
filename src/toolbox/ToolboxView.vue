<script setup lang="ts">
import { ref, nextTick } from 'vue'
import { ArrowLeft, ChevronRight, MessageSquareText, ScanLine, Image as Picture, LifeBuoy, LockKeyhole, FileSearch, Smartphone } from 'lucide-vue-next'
import MessageCheck from './MessageCheck.vue'
import AppCheck from './AppCheck.vue'
import QrPreview from './QrPreview.vue'
import RedactImage from './RedactImage.vue'
import IncidentHelp from './IncidentHelp.vue'
import FileCheck from './FileCheck.vue'
import './toolbox.css'
defineEmits<{home:[]}>()
const tools=[
  {id:'message', title:'消息疑点检查', detail:'查看短信和聊天里的风险请求',icon:MessageSquareText, component:MessageCheck},
  {id:'app', title:'这个 App 该不该装', detail:'查看陌生人推荐的软件及权限风险',icon:Smartphone, component:AppCheck},
  {id:'qr', title:'二维码与链接预览', detail:'读取码中内容与网址主机名',icon:ScanLine, component:QrPreview},
  {id:'mask', title:'截图隐私处理', detail:'框选敏感信息，导出分享副本',icon:Picture, component:RedactImage},
  {id:'help', title:'受骗应急与材料整理', detail:'查看处置步骤，整理事件凭证',icon:LifeBuoy, component:IncidentHelp},
  {id:'file', title:'这个文件能不能打开', detail:'检查陌生文件的真实格式及可疑特征',icon:FileSearch, component:FileCheck}
]
const active=ref(0)
const panel=ref<HTMLElement>()
async function switchTo(index:number) {
  active.value=index
  await nextTick()
  panel.value?.focus({preventScroll:true})
}
function openAppCheck() {
  switchTo(tools.findIndex(tool => tool.id === 'app'))
}
</script>
<template><div class="toolbox">
  <button class="tool-back" @click="$emit('home')"><ArrowLeft :size="18"/>返回情境首页</button>
  <header class="tool-title"><h1>反诈工具箱</h1><p><LockKeyhole :size="17"/>内容在本机处理。返回首页或刷新后清空，所需材料请先导出。</p></header>
  <div class="tool-layout"><nav class="tool-nav" aria-label="实用工具"><button v-for="(tool,i) in tools" :key="tool.id" :aria-current="i===active?'page':undefined" @click="switchTo(i)">
    <component :is="tool.icon" :size="22" aria-hidden="true"/><span><b>{{tool.title}}</b><small>{{tool.detail}}</small></span><ChevronRight :size="16"/></button></nav>
    <div ref="panel" tabindex="-1" class="panel-wrap"><KeepAlive><component :is="tools[active].component" @check-app="openAppCheck"/></KeepAlive></div>
  </div></div></template>
