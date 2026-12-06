<script setup lang="ts">
import { ref, computed } from 'vue'
import { api } from '@runtime'
import { checkMessage } from './messageRules'
import { readImage } from './localFiles'

interface ModelRisk { title: string; level: '高' | '中' | '低'; evidence: string; advice: string }
interface ScreenshotResult { text: string; risks: ModelRisk[]; summary: string }

const message = ref('')
const checked = ref(false)
const report = computed(() => checked.value ? checkMessage(message.value) : null)

// 截图识别的状态：选中的图片、识别进度、模型给出的分析
const shotPreview = ref('')
const shotStatus = ref('')
const shotBusy = ref(false)
const modelResult = ref<ScreenshotResult | null>(null)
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
  picker.value = ''
  if (!file) return
  request++
  modelResult.value = null
  shotStatus.value = ''
  try {
    await readImage(file)   // 复用工具箱已有的格式和尺寸检查
    if (file.size > 8 * 1024 * 1024) throw new Error('截图超过 8 MB，请裁剪后再试。')
    shotPreview.value = await readAsDataUrl(file)
  } catch (e) {
    shotPreview.value = ''
    shotStatus.value = e instanceof Error && e.name !== 'EncodingError' ? e.message : '图片无法读取，请换一张。'
  }
}

async function recognize() {
  if (!shotPreview.value || shotBusy.value) return
  const current = ++request
  shotBusy.value = true
  shotStatus.value = '正在识别截图，通常需要十几秒…'
  modelResult.value = null
  try {
    const result = await api<ScreenshotResult>('/tools/screenshot-check', 'POST', { image: shotPreview.value }, 60000)
    if (current !== request) return
    modelResult.value = result
    message.value = result.text   // 识别出的文字放进文本框，原有规则再查一遍
    checked.value = true
    shotStatus.value = ''
  } catch (e) {
    if (current === request) shotStatus.value = e instanceof Error ? e.message : '识别没有完成，请再试一次。'
  } finally {
    if (current === request) shotBusy.value = false
  }
}

function clearAll() {
  request++
  message.value = ''
  checked.value = false
  shotPreview.value = ''
  shotStatus.value = ''
  shotBusy.value = false
  modelResult.value = null
}
</script>
<template>
  <section class="tool-panel">
    <h2>消息疑点检查</h2>

    <fieldset class="shot-box">
      <legend>聊天截图（可选）</legend>
      <p class="tool-sources">聊天记录不好复制时，上传截图，先识别出文字，再检查疑点。截图会发送给配置好的模型进行识别，上传前可以先用「截图隐私处理」遮住姓名和账号。</p>
      <label>选择截图<input type="file" accept="image/png,image/jpeg,image/webp" @change="pickShot"></label>
      <img v-if="shotPreview" :src="shotPreview" class="shot-preview" alt="待识别的聊天截图">
      <div class="tool-actions">
        <button class="tool-primary" :disabled="!shotPreview || shotBusy" @click="recognize">{{ shotBusy ? '识别中…' : '识别截图' }}</button>
      </div>
      <p v-if="shotStatus" aria-live="polite">{{ shotStatus }}</p>
    </fieldset>

    <label>消息原文<textarea v-model="message" @input="checked=false" maxlength="8000" rows="5" placeholder="粘贴短信或聊天内容，可先删去姓名和账号。"></textarea></label>
    <div class="tool-actions"><button class="tool-primary" :disabled="!message.trim()" @click="checked=true">检查这段消息</button><button v-if="message || shotPreview" @click="clearAll">清空</button></div>

    <div v-if="modelResult" class="tool-result" aria-live="polite">
      <h3>截图分析</h3>
      <p v-if="modelResult.summary">{{ modelResult.summary }}</p>
      <p v-if="!modelResult.risks.length">模型没有在截图里找到明确的风险点。</p>
      <article v-for="item in modelResult.risks" :key="item.title + item.evidence">
        <h4><span :class="['risk-level', 'level-' + item.level]">{{ item.level }}风险</span>{{ item.title }}</h4>
        <blockquote v-if="item.evidence">{{ item.evidence }}</blockquote>
        <p>{{ item.advice }}</p>
      </article>
      <p class="tool-sources">以上由模型根据截图生成，可能有误读。下面是同一段文字的规则检查结果，可以对照着看。</p>
    </div>

    <div v-if="report" class="tool-result" aria-live="polite">
      <h3 v-if="report.level"><span :class="['risk-level', 'level-' + report.level]">{{ report.level }}风险</span>{{ modelResult ? '本地规则复查' : '值得核实的请求' }}</h3>
      <h3 v-else>当前规则未发现明确的风险请求</h3>
      <p v-if="!report.level">这段文字不足以确认对方身份。涉及钱款或账户时，可从自己的订单、通讯录或官方应用核实。</p>
      <!-- 有截图分析时，规则结果和模型结果内容相近，默认收起，只显示命中了哪几条 -->
      <details v-if="report.level" :open="!modelResult" class="rule-details">
        <summary>命中 {{ report.scripts.length + report.requests.length }} 条规则：{{ [...report.scripts, ...report.requests].map(item => item.title).join('、') }}</summary>
        <template v-if="report.scripts.length">
          <h4>像这类常见骗局</h4>
          <article v-for="item in report.scripts" :key="'script-' + item.title">
            <h4><span :class="['risk-level', 'level-' + item.level]">{{ item.level }}风险</span>{{ item.title }}</h4>
            <p>{{ item.advice }}</p>
          </article>
          <h4>消息里的具体请求</h4>
        </template>
        <article v-for="item in report.requests" :key="item.title">
          <h4><span :class="['risk-level', 'level-' + item.level]">{{ item.level }}风险</span>{{ item.title }}</h4>
          <blockquote v-for="line in item.evidence" :key="line">{{ line }}</blockquote>
          <p>{{ item.advice }}</p>
        </article>
      </details>
    </div>
  </section>
</template>
