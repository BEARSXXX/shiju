<script setup lang="ts">
import { computed, ref } from 'vue'
import jsQR from 'jsqr'
import { api } from '@runtime'
import { readImage } from './localFiles'
import { classify, linkHints, contentHints, type Hint } from './linkRules'

interface Preview { final_url: string; chain: { url: string; status: number }[]; content_type: string; title: string; description: string }
interface Risk { title: string; level: '高' | '中' | '低'; evidence: string; advice: string }
interface Analysis { risks: Risk[]; summary: string }

const input = ref('')
const content = ref('')
const status = ref('')
// 网页预览：后端代为访问链接后的结果
const preview = ref<Preview | null>(null)
const previewStatus = ref('')
// 联网判断：开关和结果
const online = ref(false)
const modelResult = ref<Analysis | null>(null)
const modelStatus = ref('')
let request = 0

const kind = computed(() => content.value ? classify(content.value) : null)
const finalUrl = computed(() => preview.value ? new URL(preview.value.final_url) : null)

// 本地提示：原链接的提示，跳转到别的网站时再加上最终网站的提示
const hints = computed<Hint[]>(() => {
  if (!kind.value) return []
  const result = contentHints(content.value, finalUrl.value)
  if (kind.value.url) result.push(...linkHints(kind.value.url))
  if (kind.value.url && finalUrl.value && finalUrl.value.hostname !== kind.value.url.hostname) {
    result.push(...linkHints(finalUrl.value).map(hint => ({ ...hint, title: '跳转后：' + hint.title })))
  }
  return result
})

function reset() {
  request++
  content.value = ''
  status.value = ''
  preview.value = null
  previewStatus.value = ''
  modelResult.value = null
  modelStatus.value = ''
}

// 拿到内容以后：是网页链接就先代为访问，开着联网判断再交给模型
async function show(text: string) {
  content.value = text
  const current = request
  if (kind.value?.url) {
    previewStatus.value = '正在代为访问这个链接…'
    try {
      const result = await api<Preview>('/tools/link-preview', 'POST', { url: kind.value.url.href }, 30000)
      if (current !== request) return
      preview.value = result
      previewStatus.value = ''
    } catch (e) {
      if (current !== request) return
      previewStatus.value = e instanceof Error ? e.message : '预览没有完成。'
    }
  }
  if (online.value) await askModel()
}

function previewText() {
  const text = input.value.trim()
  if (!text) return
  reset()
  show(text)
}

async function scan(event: Event) {
  const picker = event.target as HTMLInputElement
  const file = picker.files?.[0]
  picker.value = ''
  if (!file) return
  input.value = ''
  reset()
  const current = request
  status.value = '正在读取二维码…'
  try {
    const image = await readImage(file)
    if (current !== request) return
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1800 / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('此浏览器无法读取图片。')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const code = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' })
    if (!code?.data) throw new Error('没有读到二维码。可裁剪到单个清晰的码，四周保留白边，再试一次。')
    status.value = ''
    await show(code.data)
  } catch (e) {
    if (current === request) status.value = e instanceof Error && e.name !== 'EncodingError' ? e.message : '图片无法读取，请换一张。'
  }
}

async function askModel() {
  if (!content.value) return
  const current = request
  modelResult.value = null
  modelStatus.value = '正在联网判断，通常需要十几秒…'
  const previewSummary = preview.value
    ? `经过 ${preview.value.chain.length - 1} 次跳转，最终地址 ${preview.value.final_url}，网页标题「${preview.value.title}」，简介「${preview.value.description}」`
    : previewStatus.value
  const hintSummary = hints.value.map(hint => `${hint.level}：${hint.title}`).join('；')
  try {
    const result = await api<Analysis>('/tools/link-check', 'POST', { content: content.value, preview: previewSummary, hints: hintSummary }, 60000)
    if (current !== request) return
    modelResult.value = result
    modelStatus.value = ''
  } catch (e) {
    if (current === request) modelStatus.value = e instanceof Error ? e.message : '判断没有完成，请再试一次。'
  }
}

function toggleOnline() {
  modelResult.value = null
  modelStatus.value = ''
  if (online.value && content.value) askModel()
}
</script>

<template>
  <section class="tool-panel"><h2>二维码与链接预览</h2>
    <p class="tool-sources">不用自己打开，先看看里面是什么。网页链接由后端代为访问，你的浏览器不会打开它。</p>
    <label>二维码图片<input type="file" accept="image/png,image/jpeg,image/webp" @change="scan"></label>
    <label>或粘贴链接<input v-model="input" type="text" maxlength="8192" placeholder="https://…" @input="reset" @keydown.enter="previewText"></label>
    <button class="tool-primary" :disabled="!input.trim()" @click="previewText">预览内容</button>
    <p v-if="status" role="status">{{ status }}</p>

    <div v-if="content && kind" class="tool-result" aria-live="polite">
      <h3>内容：{{ kind.label }}</h3>
      <template v-if="kind.url">
        <p>链接写明的网站</p>
        <strong class="host">{{ kind.url.hostname }}</strong>
      </template>
      <pre>{{ content }}</pre>

      <template v-if="kind.url">
        <h4>网页预览</h4>
        <p v-if="previewStatus">{{ previewStatus }}</p>
        <template v-if="preview">
          <p v-if="preview.chain.length > 1">经过 {{ preview.chain.length - 1 }} 次跳转，最终到达 <b>{{ finalUrl?.hostname }}</b></p>
          <ol v-if="preview.chain.length > 1" class="link-chain">
            <li v-for="hop in preview.chain" :key="hop.url"><code>{{ hop.url }}</code>（{{ hop.status }}）</li>
          </ol>
          <p v-if="preview.title">网页标题：<b>{{ preview.title }}</b></p>
          <p v-if="preview.description">网页简介：{{ preview.description }}</p>
          <p v-if="!preview.title && !preview.description">网页没有标题和简介{{ preview.content_type ? `（内容类型：${preview.content_type}）` : '' }}。</p>
        </template>
      </template>
    </div>

    <div v-if="content && kind" class="tool-result" aria-live="polite">
      <div class="hint-head">
        <h3>提示</h3>
        <label class="online-switch"><input type="checkbox" v-model="online" @change="toggleOnline">联网判断</label>
      </div>
      <p v-if="!hints.length">按本地规则没有发现明显疑点。仍要想一想：是谁、为什么让你扫这个码或打开这个链接。</p>
      <article v-for="hint in hints" :key="hint.title">
        <h4><span :class="['risk-level', 'level-' + hint.level]">{{ hint.level === '官方' ? '官方' : hint.level + '风险' }}</span>{{ hint.title }}</h4>
        <p>{{ hint.detail }}</p>
      </article>

      <template v-if="online">
        <h4>联网判断</h4>
        <p v-if="modelStatus">{{ modelStatus }}</p>
        <template v-if="modelResult">
          <p v-if="modelResult.summary">{{ modelResult.summary }}</p>
          <article v-for="item in modelResult.risks" :key="item.title + item.evidence">
            <h4><span :class="['risk-level', 'level-' + item.level]">{{ item.level }}风险</span>{{ item.title }}</h4>
            <blockquote v-if="item.evidence">{{ item.evidence }}</blockquote>
            <p>{{ item.advice }}</p>
          </article>
          <p class="tool-sources">由大模型生成，可能有误。模型只看到上面的内容和预览，没有自己访问网页。</p>
        </template>
      </template>
    </div>
  </section>
</template>
