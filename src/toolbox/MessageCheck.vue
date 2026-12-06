<script setup lang="ts">
import { ref } from 'vue'
import { api } from '@runtime'
import { readImage } from './localFiles'

interface Risk { title: string; level: '高' | '中' | '低'; evidence: string; advice: string }
interface Analysis { text: string; risks: Risk[]; summary: string }

const message = ref('')
const shotPreview = ref('')
const busy = ref(false)
const status = ref('')
const result = ref<Analysis | null>(null)
// 文件选择框本身，点「清空」时要把它里面的文件名一起清掉
const shotInput = ref<HTMLInputElement | null>(null)
// 每次发请求编号加一；旧请求晚回来时编号对不上，结果直接丢掉
let request = 0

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
  request++
  busy.value = false
  result.value = null
  status.value = ''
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

// 截图和文字共用一个流程，只是请求的接口和内容不同
async function analyze(kind: 'screenshot' | 'text') {
  if (busy.value) return
  const current = ++request
  busy.value = true
  result.value = null
  status.value = kind === 'screenshot' ? '正在识别截图，通常需要十几秒…' : '正在分析这段消息…'
  try {
    const analysis = kind === 'screenshot'
      ? await api<Analysis>('/tools/screenshot-check', 'POST', { image: shotPreview.value }, 60000)
      : await api<Analysis>('/tools/message-check', 'POST', { text: message.value }, 60000)
    if (current !== request) return
    result.value = analysis
    message.value = analysis.text   // 截图识别出的文字放进文本框，方便核对和修改后再分析
    status.value = ''
  } catch (e) {
    if (current === request) status.value = e instanceof Error ? e.message : '分析没有完成，请再试一次。'
  } finally {
    if (current === request) busy.value = false
  }
}

function clearAll() {
  request++
  message.value = ''
  shotPreview.value = ''
  if (shotInput.value) shotInput.value.value = ''
  status.value = ''
  busy.value = false
  result.value = null
}
</script>
<template>
  <section class="tool-panel">
    <h2>消息疑点检查</h2>

    <fieldset class="shot-box">
      <legend>聊天截图（可选）</legend>
      <p class="tool-sources">聊天记录不好复制时，上传截图，先识别出文字，再检查疑点。截图会发送给配置好的模型进行识别，上传前可以先用「截图隐私处理」遮住姓名和账号。</p>
      <label>选择截图<input ref="shotInput" type="file" accept="image/png,image/jpeg,image/webp" @change="pickShot"></label>
      <img v-if="shotPreview" :src="shotPreview" class="shot-preview" alt="待识别的聊天截图">
      <div class="tool-actions">
        <button class="tool-primary" :disabled="!shotPreview || busy" @click="analyze('screenshot')">识别截图</button>
      </div>
    </fieldset>

    <p class="tool-sources">消息疑点检查使用联网判断：截图或文字会发送给大模型分析。</p>
    <label>消息原文<textarea v-model="message" maxlength="8000" rows="5" placeholder="粘贴短信或聊天内容，可先删去姓名和账号。"></textarea></label>
    <div class="tool-actions">
      <button class="tool-primary" :disabled="!message.trim() || busy" @click="analyze('text')">分析这段消息</button>
      <button v-if="message || shotPreview" @click="clearAll">清空</button>
    </div>
    <p v-if="status" aria-live="polite">{{ status }}</p>

    <div v-if="result" class="tool-result" aria-live="polite">
      <h3>联网判断</h3>
      <p v-if="result.summary">{{ result.summary }}</p>
      <p v-if="!result.risks.length">模型没有找到明确的风险点。涉及钱款或账户时，仍建议从自己的订单、通讯录或官方应用核实。</p>
      <article v-for="item in result.risks" :key="item.title + item.evidence">
        <h4><span :class="['risk-level', 'level-' + item.level]">{{ item.level }}风险</span>{{ item.title }}</h4>
        <blockquote v-if="item.evidence">{{ item.evidence }}</blockquote>
        <p>{{ item.advice }}</p>
      </article>
      <p class="tool-sources">以上由大模型分析生成，可能有误读，请结合实际情况判断。</p>
    </div>
  </section>
</template>
