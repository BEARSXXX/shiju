<script setup lang="ts">
import { ref, computed } from 'vue'
import { TriangleAlert, ShieldAlert, ArrowRight } from 'lucide-vue-next'
import { api } from '@runtime'
import { readImage } from './localFiles'
import { checkMessage, riskLevel } from './messageRules'
import { mentionedApps } from './channelBook'
import { appHandoff } from './handoff'
import './messageCheck.css'

interface Risk { title: string; level: '高' | '中' | '低'; evidence: string; advice: string }
interface Analysis { text: string; risks: Risk[]; summary: string }

const emit = defineEmits<{ 'check-app': [] }>()
const message = ref('')
const localChecked = ref(false)
const online = ref(false)
const shotPreview = ref('')
const busy = ref(false)
const status = ref('')
const modelResult = ref<Analysis | null>(null)
// 文件选择框本身，点「清空」时要把它里面的文件名一起清掉
const shotInput = ref<HTMLInputElement | null>(null)
// 每次发请求编号加一；旧请求晚回来时编号对不上，结果直接丢掉
let request = 0

const matches = computed(() => localChecked.value ? checkMessage(message.value) : [])
const level = computed(() => riskLevel(matches.value))
const appsFound = computed(() => (localChecked.value || !!modelResult.value) ? mentionedApps(message.value) : [])

const examples = [
  { label: '自称警察', text: '我是市公安局民警，你名下的银行卡涉嫌洗钱，需要你配合调查。此事请先别告诉家人，把资金转到安全账户接受核查。' },
  { label: '刷单兼职', text: '兼职刷单，点赞关注就有佣金，日结秒到。先做三单垫付任务，完成后本金和返利一起返还。' },
  { label: '退款客服', text: '您好，您购买的商品存在质量问题已被召回，我们将为您办理双倍赔偿。请下载腾讯会议，加入会议后开启屏幕共享，客服专线 400-123-4567。' }
]

function resetOutput() {
  request++
  busy.value = false
  localChecked.value = false
  modelResult.value = null
  status.value = ''
}

function tryExample(text: string) {
  message.value = text
  online.value = false
  resetOutput()
  localChecked.value = true
}

function checkMentionedApp(name: string) {
  appHandoff.value = name
  emit('check-app')
}

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败，请重新选择。'))
    reader.readAsDataURL(file)
  })
}

async function pickShot(event: Event) {
  const picker = event.target as HTMLInputElement
  const file = picker.files?.[0]
  if (!file) return
  resetOutput()
  try {
    await readImage(file)   // 复用工具箱已有的格式和尺寸检查
    if (file.size > 8 * 1024 * 1024) throw new Error('截图超过 8 MB，请裁剪后再试。')
    shotPreview.value = await readAsDataUrl(file)
  } catch (e) {
    shotPreview.value = ''
    picker.value = ''   // 读取失败就清掉文件名，免得看起来像选好了
    status.value = e instanceof Error && e.name !== 'EncodingError' ? e.message : '图片无法读取，请换一张。'
  }
}

function checkText() {
  if (!message.value.trim() || busy.value) return
  if (!online.value) {
    resetOutput()
    localChecked.value = true
    return
  }
  analyze('text')
}

// 截图识别与文字联网分析共用请求和超时丢弃逻辑
async function analyze(kind: 'screenshot' | 'text') {
  if (busy.value) return
  resetOutput()
  const current = ++request
  busy.value = true
  status.value = kind === 'screenshot' ? '正在识别截图，通常需要十几秒…' : '正在联网分析这段消息…'
  try {
    const analysis = kind === 'screenshot'
      ? await api<Analysis>('/tools/screenshot-check', 'POST', { image: shotPreview.value }, 60000)
      : await api<Analysis>('/tools/message-check', 'POST', { text: message.value }, 60000)
    if (current !== request) return
    modelResult.value = analysis
    message.value = analysis.text   // 截图识别出的文字放进文本框，方便核对和修改后再分析
    status.value = ''
  } catch (e) {
    if (current === request) status.value = e instanceof Error ? e.message : '分析没有完成，请再试一次。'
  } finally {
    if (current === request) busy.value = false
  }
}

function clearAll() {
  resetOutput()
  message.value = ''
  shotPreview.value = ''
  if (shotInput.value) shotInput.value.value = ''
}
</script>
<template>
  <section class="tool-panel message-check">
    <h2>消息疑点检查</h2>

    <fieldset class="shot-box">
      <legend>聊天截图（可选）</legend>
      <p class="tool-sources">聊天记录不好复制时，上传截图，先由大模型识别出文字并检查疑点；上传前可以先用「截图隐私处理」遮住姓名和账号。</p>
      <label>选择截图<input ref="shotInput" type="file" accept="image/png,image/jpeg,image/webp" @change="pickShot"></label>
      <img v-if="shotPreview" :src="shotPreview" class="shot-preview" alt="待识别的聊天截图">
      <div class="tool-actions">
        <button class="tool-primary" :disabled="!shotPreview || busy" @click="analyze('screenshot')">识别截图</button>
      </div>
    </fieldset>

    <label>消息原文<textarea v-model="message" @input="resetOutput" maxlength="8000" rows="5" placeholder="粘贴短信或聊天内容，可先删去姓名和账号。"></textarea></label>
    <div class="tool-actions">
      <button class="tool-primary" :disabled="!message.trim() || busy" @click="checkText">检查这段消息</button>
      <label class="online-switch"><input type="checkbox" v-model="online" @change="resetOutput">联网判断</label>
      <button v-if="message || shotPreview" @click="clearAll">清空</button>
    </div>
    <p v-if="online" class="tool-sources">已开启联网判断：检查时会将消息原文发送给配置好的大模型分析。</p>
    <div class="msg-examples">试试：<button v-for="e in examples" :key="e.label" @click="tryExample(e.text)">{{e.label}}</button></div>
    <p v-if="status" aria-live="polite">{{ status }}</p>

    <div v-if="localChecked" class="tool-result" aria-live="polite">
      <div v-if="level!=='none'" class="msg-verdict" :class="level">
        <ShieldAlert v-if="level==='high'" :size="26"/><TriangleAlert v-else :size="26"/>
        <div>
          <b>{{level==='high' ? '发现高风险请求' : '有值得核实的地方'}}</b>
          <span>命中 {{matches.length}} 类常见骗局话术。{{level==='high' ? '先停下，不要转账、不要给验证码，换个渠道核实对方身份。' : '先别照着做，从官方渠道核实一下。'}}</span>
        </div>
      </div>
      <h3 v-else>当前规则未发现明确的风险请求</h3>
      <p v-if="level==='none'">这段文字不足以确认对方身份。涉及钱款或账户时，可从自己的订单、通讯录或官方应用核实。</p>

      <article v-for="item in matches" :key="item.title" :class="{severe: item.severe}">
        <h4>{{item.title}}</h4>
        <blockquote v-for="line in item.evidence" :key="line.text">{{line.text.slice(0,line.start)}}<mark>{{line.text.slice(line.start,line.end)}}</mark>{{line.text.slice(line.end)}}</blockquote>
        <p>{{item.advice}}</p>
      </article>

      <div v-if="appsFound.length" class="msg-next">
        <h4>消息里提到的软件</h4>
        <button v-for="app in appsFound" :key="app.name" @click="checkMentionedApp(app.name)">查一查 {{app.name}}<ArrowRight :size="16"/></button>
      </div>
    </div>

    <div v-if="modelResult" class="tool-result" aria-live="polite">
      <h3>联网判断</h3>
      <p v-if="modelResult.summary">{{ modelResult.summary }}</p>
      <p v-if="!modelResult.risks.length">模型没有找到明确的风险点。涉及钱款或账户时，仍建议从自己的订单、通讯录或官方应用核实。</p>
      <article v-for="item in modelResult.risks" :key="item.title + item.evidence">
        <h4><span :class="['risk-level', 'level-' + item.level]">{{ item.level }}风险</span>{{ item.title }}</h4>
        <blockquote v-if="item.evidence">{{ item.evidence }}</blockquote>
        <p>{{ item.advice }}</p>
      </article>
      <p class="tool-sources">以上由大模型分析生成，可能有误读，请结合实际情况判断。</p>

      <div v-if="appsFound.length" class="msg-next">
        <h4>消息里提到的软件</h4>
        <button v-for="app in appsFound" :key="app.name" @click="checkMentionedApp(app.name)">查一查 {{app.name}}<ArrowRight :size="16"/></button>
      </div>
    </div>
  </section>
</template>
