<script setup lang="ts">
import { ref, nextTick } from 'vue'
import { ArrowLeft, ChevronRight, MessageSquareText, ScanLine, Image as Picture, LifeBuoy, LockKeyhole, FileSearch, PhoneCall, ShieldCheck } from 'lucide-vue-next'
import MessageCheck from './MessageCheck.vue'
import ChannelCheck from './ChannelCheck.vue'
import MaterialCheck from './MaterialCheck.vue'
import QrPreview from './QrPreview.vue'
import RedactImage from './RedactImage.vue'
import IncidentHelp from './IncidentHelp.vue'
import FileCheck from './FileCheck.vue'
import './toolbox.css'
defineEmits<{home:[]}>()
const tools=[
  {id:'message', title:'消息疑点检查', detail:'查看短信和聊天里的风险请求，支持截图分析',icon:MessageSquareText, component:MessageCheck},
  {id:'channel', title:'官方渠道核验', detail:'核对自称机构的号码和让你装的软件',icon:PhoneCall, component:ChannelCheck},
  {id:'material', title:'对方材料核验', detail:'看截图是否被P过、是否AI生成，核对户名卡号',icon:ShieldCheck, component:MaterialCheck},
  {id:'qr', title:'二维码与链接预览', detail:'读取码中内容与网址主机名',icon:ScanLine, component:QrPreview},
  {id:'mask', title:'截图隐私处理', detail:'框选或自动识别敏感信息，导出分享副本',icon:Picture, component:RedactImage},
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
function openChannelCheck() {
  switchTo(tools.findIndex(tool => tool.id === 'channel'))
}
</script>
<template><div class="toolbox">
  <button class="tool-back" @click="$emit('home')"><ArrowLeft :size="18"/>返回情境首页</button>
  <header class="tool-title"><h1>反诈工具箱</h1><p><LockKeyhole :size="17"/>默认内容在本机处理（开启联网判断或截图识别除外）。返回首页或刷新后清空，所需材料请先导出。</p></header>
  <div class="tool-layout"><nav class="tool-nav" aria-label="实用工具"><button v-for="(tool,i) in tools" :key="tool.id" :aria-current="i===active?'page':undefined" @click="switchTo(i)">
    <component :is="tool.icon" :size="22" aria-hidden="true"/><span><b>{{tool.title}}</b><small>{{tool.detail}}</small></span><ChevronRight :size="16"/></button></nav>
    <div ref="panel" tabindex="-1" class="panel-wrap"><KeepAlive><component :is="tools[active].component" @check-app="openChannelCheck"/></KeepAlive></div>
  </div></div></template>
