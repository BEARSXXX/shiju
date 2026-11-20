<script setup lang="ts">
import { computed, ref } from 'vue'
import jsQR from 'jsqr'
import { readImage } from './localFiles'
const input = ref('')
const content = ref('')
const status = ref('')
let request = 0
function reset() { request++; content.value=''; status.value='' }
function preview() { reset(); content.value=input.value.trim() }
async function scan(event: Event) {
  const picker = event.target as HTMLInputElement
  const file = picker.files?.[0]
  picker.value=''
  if (!file) return
  input.value=''
  reset()
  const current = request
  status.value='正在读取二维码…'
  try {
    const image = await readImage(file)
    if (current !== request) return
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1800 / Math.max(image.width, image.height))
    canvas.width = Math.max(1,Math.round(image.width*scale))
    canvas.height = Math.max(1,Math.round(image.height*scale))
    const ctx = canvas.getContext('2d', {willReadFrequently:true})
    if (!ctx) throw new Error('此浏览器无法读取图片。')
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height)
    const code = jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'})
    if (!code?.data) throw new Error('没有读到二维码。可裁剪到单个清晰的码，四周保留白边，再试一次。')
    content.value=code.data
    status.value=''
  } catch (e) { if (current===request) status.value=e instanceof Error && e.name!=='EncodingError' ? e.message : '图片无法读取，请换一张。' }
}
const parsed = computed(() => {
  const text=content.value.trim()
  const explicit=/^[a-z][a-z0-9+.-]*:/i.test(text)
  const domain=/^(?:[\w-]+\.)+[a-z]{2,}(?:[/:?#]|$)/i.test(text)
  if (!explicit && !domain && !text.startsWith('//')) return null
  try {
    const url = new URL(explicit ? text : (text.startsWith('//')?'https:':'https://') + text)
    return {web:['http:','https:'].includes(url.protocol),scheme:url.protocol,host:url.hostname,credentials:!!(url.username||url.password)}
  } catch { return null }
})
</script>
<template>
  <section class="tool-panel"><h2>二维码与链接预览</h2>
    <label>二维码图片<input type="file" accept="image/png,image/jpeg,image/webp" @change="scan"></label>
    <label>或粘贴链接<input v-model="input" type="text" maxlength="8192" placeholder="https://…" @input="reset"></label>
    <button class="tool-primary" :disabled="!input.trim()" @click="preview">预览内容</button>
    <p v-if="status" role="status">{{status}}</p>
    <div v-if="content" class="tool-result" aria-live="polite">
      <template v-if="parsed?.web"><h3>链接写明的主机名</h3><strong class="host">{{parsed.host}}</strong><p v-if="parsed.credentials">网址中含有用户信息。@ 前面的文字不属于主机名。</p><p>页面未被访问。短链接或跳转后的最终地址仍需另行核实。</p></template>
      <template v-else-if="parsed"><h3>应用指令</h3><p>协议为 {{parsed.scheme}}，此处只展示内容。</p></template>
      <h3 v-else>文本内容</h3>
      <details :open="!parsed"><summary>原始内容</summary><pre>{{content}}</pre></details>
    </div>
  </section>
</template>
