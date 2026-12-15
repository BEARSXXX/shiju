<script setup lang="ts">
import { ref, nextTick } from 'vue'
import { ArrowLeft, ChevronRight, MessageSquareText, ScanLine, Image as Picture, LifeBuoy, LockKeyhole, PhoneCall, ShieldCheck } from 'lucide-vue-next'
import MessageCheck from './MessageCheck.vue'
import ChannelCheck from './ChannelCheck.vue'
import MaterialCheck from './MaterialCheck.vue'
import SafetyCheck from './SafetyCheck.vue'
import { toolDestination, type SafetyTab } from './safetyNavigation'
import RedactImage from './RedactImage.vue'
import IncidentHelp from './IncidentHelp.vue'
import './toolbox.css'
defineEmits<{home:[]}>()
const tools=[
  {id:'message', title:'消息疑点检查', detail:'查看短信和聊天里的风险请求，支持截图分析',icon:MessageSquareText, component:MessageCheck},
  {id:'channel', title:'官方渠道核验', detail:'核对对方的号码、软件和收款信息',icon:PhoneCall, component:ChannelCheck},
  {id:'material', title:'材料真实性核查', detail:'看截图是否被P过、是否AI生成',icon:ShieldCheck, component:MaterialCheck},
  {id:'safety', title:'陌生内容安全预检', detail:'二维码、网址链接与陌生文件',icon:ScanLine, component:SafetyCheck},
  {id:'mask', title:'截图隐私处理', detail:'框选或自动识别敏感信息，导出分享副本',icon:Picture, component:RedactImage},
  {id:'help', title:'受骗应急与材料整理', detail:'查看处置步骤，整理事件凭证',icon:LifeBuoy, component:IncidentHelp}
]
const active=ref(0)
const safetyTab=ref<SafetyTab>('qr')
const panel=ref<HTMLElement>()
async function switchTo(index:number) {
  active.value=index
  await nextTick()
  panel.value?.focus({preventScroll:true})
}
function openChannelCheck() {
  switchTo(tools.findIndex(tool => tool.id === 'channel'))
}
function openTool(id:string) {
  const target=toolDestination(id), index=tools.findIndex(tool=>tool.id===target.id)
  if(index<0)return
  if(target.tab)safetyTab.value=target.tab
  void switchTo(index)
}
</script>
<template><div class="toolbox">
  <button class="tool-back" @click="$emit('home')"><ArrowLeft :size="18"/>返回情境首页</button>
  <header class="tool-title"><h1>反诈工具箱</h1><p><LockKeyhole :size="17"/>默认内容在本机处理（开启联网判断或截图识别除外）。返回首页或刷新后清空，所需材料请先导出。</p></header>
  <div class="tool-layout"><nav class="tool-nav" aria-label="实用工具"><button v-for="(tool,i) in tools" :key="tool.id" :aria-current="i===active?'page':undefined" @click="switchTo(i)">
    <component :is="tool.icon" :size="22" aria-hidden="true"/><span><b>{{tool.title}}</b><small>{{tool.detail}}</small></span><ChevronRight :size="16"/></button></nav>
    <div ref="panel" tabindex="-1" class="panel-wrap"><KeepAlive><component :is="tools[active].component" v-bind="tools[active].id==='safety'?{tab:safetyTab}:{}" @update:tab="safetyTab=$event" @check-app="openChannelCheck" @open-tool="openTool" @check-qr="openTool('qr')" @check-file="openTool('file')"/></KeepAlive></div>
  </div></div></template>
