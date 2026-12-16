<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, Image as Picture,
  LayoutGrid, LifeBuoy, LockKeyhole, MessageSquareText, PhoneCall, ScanLine, ShieldCheck
} from 'lucide-vue-next'
import MessageCheck from './MessageCheck.vue'
import ChannelCheck from './ChannelCheck.vue'
import MaterialCheck from './MaterialCheck.vue'
import SafetyCheck from './SafetyCheck.vue'
import { toolDestination, type SafetyTab } from './safetyNavigation'
import RedactImage from './RedactImage.vue'
import IncidentHelp from './IncidentHelp.vue'
import './toolbox.css'

defineEmits<{ home: [] }>()

const tools = [
  {
    id: 'material',
    code: '01',
    title: '材料真实性核查',
    tag: '本机 ONNX · ELA 鉴伪',
    mode: '图片 / 视频 / PDF',
    detail: '多维排查凭证截图、短视频与 PDF 的 PS 篡改痕迹、元数据异常及 AI 生成特征。',
    accent: 'violet',
    icon: ShieldCheck,
    component: MaterialCheck,
  },
  {
    id: 'channel',
    code: '02',
    title: '官方渠道核验',
    tag: '260 家官方库 · BIN 核验',
    mode: '本地秒查 · 防高仿',
    detail: '交叉核验来电号码、官网主域名、常用软件名称与银行卡 BIN 码归属。',
    accent: 'cobalt',
    icon: PhoneCall,
    component: ChannelCheck,
  },
  {
    id: 'safety',
    code: '03',
    title: '陌生内容安全预检',
    tag: '隔离截图 · 微步多引擎',
    mode: '二维码 / 网址 / 文件',
    detail: '不跳转解码二维码、在隔离环境抓取网页实景截图，并深度扫描压缩包与陌生文件。',
    accent: 'amber',
    icon: ScanLine,
    component: SafetyCheck,
  },
  {
    id: 'mask',
    code: '04',
    title: '截图隐私处理',
    tag: '本机 OCR · 自动打码',
    mode: '离线脱敏 · 一键送检',
    detail: '纯本机自动框选手机号、身份证、银行卡与地址，生成脱敏副本后再分享或分析。',
    accent: 'emerald',
    icon: Picture,
    component: RedactImage,
  },
  {
    id: 'message',
    code: '05',
    title: '消息疑点检查',
    tag: 'AI 识图 · 话术拆解',
    mode: '文字与脱敏截图双检',
    detail: '拆解短信、聊天记录与脱敏截图中的诱导转账、假客服、屏幕共享与紧迫施压话术。',
    accent: 'indigo',
    icon: MessageSquareText,
    component: MessageCheck,
  },
  {
    id: 'help',
    code: '06',
    title: '受骗应急与材料整理',
    tag: '黄金 30 分钟 · SHA-256',
    mode: '止损热线 · 可打印报案单',
    detail: '按步骤指引应急止损、速查官方止付热线，导出带 SHA-256 防篡改指纹的报案包。',
    accent: 'rose',
    icon: LifeBuoy,
    component: IncidentHelp,
  },
] as const

const active = ref<number | null>(null)
const mountedIndex = ref<number | null>(null)
const safetyTab = ref<SafetyTab>('qr')
const switcherOpen = ref(false)
const panel = ref<HTMLElement>()
const switcherEl = ref<HTMLElement>()

const activeTool = computed(() => (active.value !== null ? tools[active.value] : null))
const mountedTool = computed(() => (mountedIndex.value !== null ? tools[mountedIndex.value] : null))

async function switchTo(index: number) {
  active.value = index
  mountedIndex.value = index
  switcherOpen.value = false
  await nextTick()
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  panel.value?.focus({ preventScroll: true })
}

function backToHub() {
  active.value = null
  switcherOpen.value = false
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
}

function openChannelCheck() {
  void switchTo(tools.findIndex(tool => tool.id === 'channel'))
}

function openTool(id: string) {
  const target = toolDestination(id)
  const index = tools.findIndex(tool => tool.id === target.id)
  if (index < 0) return
  if (target.tab) safetyTab.value = target.tab
  void switchTo(index)
}

function onDocClick(e: MouseEvent) {
  if (!switcherOpen.value) return
  if (switcherEl.value && !switcherEl.value.contains(e.target as Node)) {
    switcherOpen.value = false
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && switcherOpen.value) switcherOpen.value = false
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="toolbox" :class="{ 'is-workspace': activeTool !== null }">
    <!-- ==================== 视图 A：极简东方策展级工具大厅（3×2 卡片网格） ==================== -->
    <template v-if="!activeTool">
      <div class="hub-top-bar">
        <button type="button" class="tool-back" @click="$emit('home')">
          <ArrowLeft :size="15"/>
          <span>返回情境首页</span>
        </button>
        <span class="hub-privacy-chip">
          <LockKeyhole :size="13"/>
          默认本机离线处理 · 离开页面自动清除敏感记录
        </span>
      </div>

      <header class="hub-editorial">
        <div class="he-left">
          <span class="he-kicker"><i></i>SHIJU ANTI-FRAUD TOOLKIT</span>
          <h1>反诈工具箱<span>。</span></h1>
          <p>遇到可疑消息、陌生二维码、未知文件或疑似伪造凭证，点选对应工具进入独立全宽工作区核查；核验完毕再做决定，把主动权留在自己手里。</p>
        </div>
        <div class="he-stats" aria-hidden="true">
          <div>
            <b>06</b>
            <span>独立核验工作区</span>
          </div>
          <div>
            <b>260</b>
            <span>官方机构直查库</span>
          </div>
          <div>
            <b>Local</b>
            <span>本机隐私隔离优先</span>
          </div>
        </div>
      </header>

      <div class="hub-divider">
        <span>选择核验场景</span>
        <small>点击任意卡片进入 100% 全宽独立界面</small>
      </div>

      <nav class="tool-hub-grid" aria-label="实用工具">
        <button
          v-for="(tool, i) in tools"
          :key="tool.id"
          type="button"
          class="hub-card"
          :class="'accent-' + tool.accent"
          @click="switchTo(i)"
        >
          <div class="hc-top">
            <span class="hc-icon">
              <component :is="tool.icon" :size="21" :stroke-width="1.85" aria-hidden="true"/>
            </span>
            <div class="hc-meta">
              <span class="hc-tag">{{ tool.tag }}</span>
              <span class="hc-code">{{ tool.code }}</span>
            </div>
          </div>

          <div class="hc-body">
            <b>{{ tool.title }}</b>
            <small>{{ tool.detail }}</small>
          </div>

          <div class="hc-foot">
            <span class="hc-mode">{{ tool.mode }}</span>
            <span class="hc-go">进入工作区 <ArrowRight :size="14" class="hc-arrow"/></span>
          </div>
        </button>
      </nav>
    </template>

    <!-- ==================== 视图 B：100% 全宽独立工具工作区 ==================== -->
    <div v-show="activeTool !== null" class="ws-shell">
      <div v-if="activeTool" class="ws-topbar">
        <div class="ws-left">
          <button type="button" class="ws-back-hub" @click="backToHub">
            <LayoutGrid :size="14"/>
            <span>全部工具</span>
          </button>
          <ChevronRight :size="14" class="ws-sep" aria-hidden="true"/>
          <span class="ws-current">
            <component :is="activeTool.icon" :size="15" aria-hidden="true"/>
            <strong>{{ activeTool.title }}</strong>
            <em>{{ activeTool.tag }}</em>
          </span>
        </div>

        <div class="ws-right">
          <div ref="switcherEl" class="ws-switcher">
            <button
              type="button"
              class="ws-switch-btn"
              :aria-expanded="switcherOpen"
              aria-haspopup="menu"
              @click="switcherOpen = !switcherOpen"
            >
              <span>切换其他工具</span>
              <ChevronDown :size="14" :class="{ rotated: switcherOpen }"/>
            </button>
            <nav v-if="switcherOpen" class="ws-dropdown" aria-label="实用工具">
              <button
                v-for="(tool, i) in tools"
                :key="tool.id"
                type="button"
                class="ws-drop-item"
                :aria-current="i === active ? 'page' : undefined"
                @click="switchTo(i)"
              >
                <span class="ws-di-icon"><component :is="tool.icon" :size="15" aria-hidden="true"/></span>
                <span class="ws-di-text">
                  <b>{{ tool.title }}</b>
                  <small>{{ tool.tag }}</small>
                </span>
                <Check v-if="i === active" :size="14" class="ws-di-check"/>
              </button>
            </nav>
          </div>

          <button type="button" class="ws-home-btn" @click="$emit('home')">
            <ArrowLeft :size="14"/>
            <span>返回情境首页</span>
          </button>
        </div>
      </div>

      <div ref="panel" tabindex="-1" class="panel-wrap full-canvas">
        <Transition name="tool-swap" mode="out-in">
          <KeepAlive>
            <component
              v-if="mountedTool"
              :key="mountedTool.id"
              :is="mountedTool.component"
              v-bind="mountedTool.id === 'safety' ? { tab: safetyTab } : {}"
              @update:tab="safetyTab = $event"
              @check-app="openChannelCheck"
              @send-to-message="openTool('message')"
              @open-tool="openTool"
              @check-qr="openTool('qr')"
              @check-file="openTool('file')"
            />
          </KeepAlive>
        </Transition>
      </div>
    </div>
  </div>
</template>
