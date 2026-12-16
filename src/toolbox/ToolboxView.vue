<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, Image as Picture, Info,
  LayoutGrid, LifeBuoy, LockKeyhole, MessageSquareText, PhoneCall, ScanLine, ShieldCheck, X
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
    fullTitle: '材料真实性核查（图片 / 视频 / PDF）',
    tag: '本机 ONNX · ELA 鉴伪',
    introTag: '本机 ONNX 双模型 · ELA 鉴伪',
    mode: '图片 / 视频 / PDF',
    detail: '多维排查凭证截图、短视频与 PDF 的 PS 篡改痕迹、元数据异常及 AI 生成特征。',
    pain: '骗子常发来 PS 改过金额的银行转账截图、AI 生成人物照片/视频，或篡改过的红头 PDF 电子回单，肉眼极难分辨真伪。',
    archLead: '采用双层纯本机离线鉴伪架构：',
    archPoints: [
      { head: '第一层（物理与结构取证）', body: '解析 EXIF / MP4 / PDF 元数据查国标 AIGC 隐式标识与软件修改痕迹；对图片做 ELA 重压缩误差分析与纯色背景噪点热区检测（局部改字处二次压缩误差异常，热区图直接亮白/标红）；对 PDF 排查修订次数（%%EOF）、时间差与签章结构。' },
      { head: '第二层（本机双 ONNX 视觉模型）', body: '针对经微信转发后被彻底抹掉元数据的 AI 图/视频，本机离线运行 ViT-Distilled（通用画面 40%）+ DeepFake-v2（人像伪造 60%）双模型，图片单次推理、视频逐帧抽样研判，全程零联网、零费用。' },
    ],
    accent: 'violet',
    icon: ShieldCheck,
    component: MaterialCheck,
  },
  {
    id: 'channel',
    code: '02',
    title: '官方渠道核验',
    fullTitle: '官方渠道核验（260 家白名单 + BIN 核验 + AI 补充）',
    tag: '260 家官方库 · BIN 核验',
    introTag: '确定性规则优先 · 脱敏 AI 兜底',
    mode: '本地秒查 · 防高仿',
    detail: '交叉核验来电号码、官网主域名、常用软件名称与银行卡 BIN 码归属。',
    pain: '真假客服难以辨别：骗子常自称建行、顺丰或公检法，同时混用高仿域名、境外号码、远程控制软件，甚至给出他行“跑分卡”诱骗转账。',
    archLead: '采用“本机确定性白名单 + 按需脱敏 AI 补充”两层架构：',
    archPoints: [
      { head: '第一层（本机秒级交叉对账）', body: '内置 260 家银行、保险、电商、快递、航司、运营商与政务官方档案，支持整段短信一键自动提取，交叉核验号码规则（境外/虚拟号/形似官方号）、官网主域名、高危远控软件名及银行卡 BIN 码真实发卡行（如自称建行却给工行卡，一眼抓出矛盾）。' },
      { head: '第二层（小众机构增量 AI 研判）', body: '面对白名单未收录的小众机构（如教培退费），先在本机脱敏再发往大模型，不重复本机规则，专注补充诈骗剧本定性与限时施压话术拆解。' },
    ],
    accent: 'cobalt',
    icon: PhoneCall,
    component: ChannelCheck,
  },
  {
    id: 'safety',
    code: '03',
    title: '陌生内容安全预检',
    fullTitle: '陌生内容安全预检（二维码 / 网址链接 / 陌生文件）',
    tag: '隔离截图 · 微步多引擎',
    introTag: '只看内容不运行 · 3层深扫 · 微步云情报',
    mode: '二维码 / 网址 / 文件',
    detail: '不跳转解码二维码、在隔离环境抓取网页实景截图，并深度扫描压缩包与陌生文件。',
    pain: '收到陌生二维码、短链接或压缩包时，“点开怕中木马、不点又怕错过正事”。核心思路是不管它有没有毒，都不让它在用户设备上动起来。',
    archLead: '',
    archPoints: [
      { head: '二维码', body: '浏览器离屏解码，支持单图一次框选识别多个二维码，绝不自动跳转。' },
      { head: '网址隔离快照 + 微步域名失陷', body: '先本机拆解高仿域名；点「隔离查看」时后端经 SSRF 与强制下载防火墙校验，由一次性无痕无头浏览器拍回一张点不动的静态实景图；可按需调用微步在线域名失陷 / IP 信誉接口查黑产库。' },
      { head: '陌生文件内存深扫 + 防炸弹熔断', body: '读文件头魔数识破伪装后缀，Word / 脚本 / PDF 全部在内存去活化成纯文本或静态图；对 ZIP 做最多 3 层、累计 16MB、压缩比超 100 倍自动熔断的内存递归深扫，既能钻进套娃揪出内层脚本，又能安全阅读包内正常文档；支持仅传 SHA-256 指纹查微步多引擎病毒库。' },
    ],
    accent: 'amber',
    icon: ScanLine,
    component: SafetyCheck,
  },
  {
    id: 'mask',
    code: '04',
    title: '截图隐私处理',
    fullTitle: '截图隐私处理（本机 OCR + 自动打码 + 闭环送检）',
    tag: '本机 OCR · 自动打码',
    introTag: '纯本机离线 · 像素级脱敏',
    mode: '离线脱敏 · 一键送检',
    detail: '纯本机自动框选手机号、身份证、银行卡与地址，生成脱敏副本后再分享或分析。',
    pain: '想把聊天截图或账单发给家人、反诈民警或 AI 帮忙研判，但图中满是姓名、手机号、身份证、银行卡、地址与二维码，直接外发极易二次泄密。',
    archLead: '全程在浏览器纯本机离线执行：结合本机 OCR 文字框定位 + 多二维码循环扫描 + 敏感实体正则规则，自动框选隐私信息并精准避开交易金额与时间（不误遮关键证据）；在 Canvas 上做像素级不可逆覆盖生成干净副本，并支持一键「脱敏后去查消息疑点」无缝联动 05 号工具。',
    archPoints: [],
    accent: 'emerald',
    icon: Picture,
    component: RedactImage,
  },
  {
    id: 'message',
    code: '05',
    title: '消息疑点检查',
    fullTitle: '消息疑点检查（自动脱敏 + 多图连续上下文 + 实体联动）',
    tag: 'AI 识图 · 话术拆解',
    introTag: '隐私前置 · 长对话还原 · 专精反诈',
    mode: '文字与脱敏截图双检',
    detail: '拆解短信、聊天记录与脱敏截图中的诱导转账、假客服、屏幕共享与紧迫施压话术。',
    pain: '直接问普通大模型存在两大问题：一是容易把用户真实身份证、卡号原样传上云端；二是多张长对话看断片，只能给出泛泛的“谨防诈骗”提醒。',
    archLead: '隐私前置 + 反诈专精 + 工具联动：文字模式默认开启本机自动脱敏（可自由勾选）；图片模式支持一次拖入 1～5 张连续聊天截图，后端按序纵向拼接并编号还原完整骗局演变链；通过反诈专项提示词拆解诱导转账、屏幕共享、保密施压等套路，同时自动抽离对话中的号码、网址、软件名，一键送去 02/03 工具做交叉核验。',
    archPoints: [],
    accent: 'indigo',
    icon: MessageSquareText,
    component: MessageCheck,
  },
  {
    id: 'help',
    code: '06',
    title: '受骗应急与材料整理',
    fullTitle: '受骗应急与材料整理（黄金 30 分钟止损 + 警用级证据包）',
    tag: '黄金 30 分钟 · SHA-256',
    introTag: '情景驱动决策 · SHA-256 存证',
    mode: '止损热线 · 可打印报案单',
    detail: '按步骤指引应急止损、速查官方止付热线，导出带 SHA-256 防篡改指纹的报案包。',
    pain: '一旦真的受骗，头 30 分钟受害人往往慌乱无措，不知道先打哪个电话、报警该说什么，去派出所时截图散乱、时间线不清，极易错过止付窗口。',
    archLead: '三阶段引导式应急工作流：',
    archPoints: [
      { head: '阶段 1（勾选现状）', body: '零打字门槛，直接勾选风险动作与涉及银行/平台。' },
      { head: '阶段 2（黄金 30 分钟行动与速报稿）', body: '自动生成分级止损清单、右侧直达对应银行与 110/96110 热线，并根据勾选情景动态生成 30 秒报警与银行挂失口述稿。' },
      { head: '阶段 3（6 步证据向导 & 一键出包）', body: '按步骤整理并支持拖拽 / Ctrl+V 贴凭证图，纯本机导出 ZIP 报案包——内含图文并茂、可直接打印的 报案材料总览.html 及每份附件的 SHA-256 防篡改指纹清单。' },
    ],
    accent: 'rose',
    icon: LifeBuoy,
    component: IncidentHelp,
  },
] as const

const active = ref<number | null>(null)
const mountedIndex = ref<number | null>(null)
const introIndex = ref<number | null>(null)
const safetyTab = ref<SafetyTab>('qr')
const switcherOpen = ref(false)
const panel = ref<HTMLElement>()
const switcherEl = ref<HTMLElement>()

const activeTool = computed(() => (active.value !== null ? tools[active.value] : null))
const mountedTool = computed(() => (mountedIndex.value !== null ? tools[mountedIndex.value] : null))
const introTool = computed(() => (introIndex.value !== null ? tools[introIndex.value] : null))

function openIntro(index: number) {
  introIndex.value = index
}

function closeIntro() {
  introIndex.value = null
}

function enterFromIntro() {
  if (introIndex.value === null) return
  const target = introIndex.value
  introIndex.value = null
  void switchTo(target)
}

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
  if (e.key === 'Escape') {
    if (introIndex.value !== null) introIndex.value = null
    if (switcherOpen.value) switcherOpen.value = false
  }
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
        <small>点击卡片进入全宽工作区 · 点击右上角技术标签可查看原理介绍卡</small>
      </div>

      <nav class="tool-hub-grid" aria-label="实用工具">
        <div
          v-for="(tool, i) in tools"
          :key="tool.id"
          role="button"
          tabindex="0"
          class="hub-card"
          :class="'accent-' + tool.accent"
          @click="switchTo(i)"
          @keydown.enter.self="switchTo(i)"
          @keydown.space.self.prevent="switchTo(i)"
        >
          <div class="hc-top">
            <span class="hc-icon">
              <component :is="tool.icon" :size="21" :stroke-width="1.85" aria-hidden="true"/>
            </span>
            <div class="hc-meta">
              <button
                type="button"
                class="hc-tag hc-tag-btn"
                :aria-label="'查看' + tool.title + '技术介绍'"
                title="点击查看工具介绍卡片"
                @click.stop="openIntro(i)"
              >
                <Info :size="13" aria-hidden="true"/>
                <span>{{ tool.tag }}</span>
              </button>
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
        </div>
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
            <button
              type="button"
              class="ws-tag-btn"
              title="点击查看工具介绍卡片"
              @click="active !== null && openIntro(active)"
            >
              <Info :size="12" aria-hidden="true"/>
              <span>{{ activeTool.tag }}</span>
            </button>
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

    <!-- 工具技术原理介绍小卡片弹窗（PDF 同款高定卡片，仅含痛点切入与技术架构） -->
    <Transition name="modal-fade">
      <div
        v-if="introTool"
        class="tool-intro-backdrop"
        role="dialog"
        aria-modal="true"
        :aria-label="introTool.title + '技术原理介绍'"
        @click.self="closeIntro"
      >
        <article class="tool-intro-card">
          <header class="tic-head">
            <div class="tic-title-group">
              <span class="tic-num">{{ introTool.code }}</span>
              <h3>{{ introTool.fullTitle }}</h3>
            </div>
            <div class="tic-head-right">
              <span class="tic-pill">{{ introTool.introTag }}</span>
              <button type="button" class="tic-close" aria-label="关闭介绍卡片" @click="closeIntro">
                <X :size="17"/>
              </button>
            </div>
          </header>

          <div class="tic-body">
            <div class="tic-row">
              <span class="tic-label pain">痛点切入</span>
              <p class="tic-text">{{ introTool.pain }}</p>
            </div>

            <div class="tic-row">
              <span class="tic-label arch">技术架构</span>
              <div class="tic-text">
                <p v-if="introTool.archLead" class="tic-lead">{{ introTool.archLead }}</p>
                <ul v-if="introTool.archPoints.length" class="tic-list">
                  <li v-for="pt in introTool.archPoints" :key="pt.head">
                    <strong>{{ pt.head }}：</strong>{{ pt.body }}
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <footer class="tic-foot">
            <button type="button" class="tic-secondary" @click="closeIntro">关闭</button>
            <button
              v-if="activeTool?.id !== introTool.id"
              type="button"
              class="tic-primary"
              @click="enterFromIntro"
            >
              <span>立即进入工作区</span>
              <ArrowRight :size="15"/>
            </button>
          </footer>
        </article>
      </div>
    </Transition>
  </div>
</template>
