<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import jsQR from 'jsqr'
import { readImage } from './localFiles'
import { inspectUrl } from './urlRules'
const props=withDefaults(defineProps<{mode?:'qr'|'url'; embedded?:boolean}>(),{mode:'qr'})
const input = ref('')
const content = ref('')
const status = ref('')
let request = 0
function reset() { request++; content.value=''; status.value='' }
function clear() { input.value=''; reset() }
onBeforeUnmount(clear)
function preview() { reset(); content.value=input.value.trim() }
async function scan(event: Event) {
  const picker = event.target as HTMLInputElement
  const file = picker.files?.[0]
  picker.value=''
  if (!file) return
  await scanFile(file)
}
function drop(event:DragEvent) { const file=event.dataTransfer?.files[0]; if (file) void scanFile(file) }
function paste(event:ClipboardEvent) { const file=event.clipboardData?.files[0]; if (file) { event.preventDefault(); void scanFile(file) } }
async function scanFile(file:File) {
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
const parsed = computed(() => inspectUrl(content.value))
</script>
<template>
  <section class="qr-preview" :class="{'tool-panel':!props.embedded}" @dragover.prevent @drop.prevent="props.mode==='qr' && drop($event)" @paste="props.mode==='qr' && paste($event)"><h2 v-if="!props.embedded">二维码与链接预览</h2>
    <template v-if="props.mode==='qr'"><p class="input-hint">选择、拖入或粘贴二维码图片后自动检查。支持 PNG、JPG、WebP，上限 16 MB、2400 万像素；只解码，不跳转。</p>
    <label>二维码图片<input type="file" accept="image/png,image/jpeg,image/webp" @change="scan"></label></template>
    <template v-else><label>或粘贴链接<input v-model="input" type="text" maxlength="8192" placeholder="https://…" @input="reset" @keydown.enter="input.trim() && preview()"></label>
    <button class="tool-primary" :disabled="!input.trim()" @click="preview">预览内容</button></template>
    <button class="clear" @click="clear">清空输入和结果</button>
    <p v-if="status" role="status">{{status}}</p>
    <div v-if="content" class="tool-result" aria-live="polite">
      <template v-if="parsed?.web"><h3>链接写明的主机名</h3><strong class="host">{{parsed.host}}</strong><p>页面未被访问。短链接或跳转后的最终地址仍需另行核实。</p></template>
      <template v-else-if="parsed"><h3>应用指令</h3><p>协议为 {{parsed.scheme}}，此处只展示内容。</p></template>
      <h3 v-else>文本内容</h3>
      <template v-if="parsed">
        <p v-if="parsed.inferred">未写协议，按 HTTPS 解析结构；未验证该服务是否支持 HTTPS。</p>
        <details :key="'structure-'+content"><summary>网址结构与参数</summary><dl><dt>协议类型</dt><dd>{{parsed.scheme}}</dd><dt>实际主机名</dt><dd>{{parsed.host || '无主机名'}}</dd><dt>端口</dt><dd>{{parsed.port}}</dd><dt>路径</dt><dd>{{parsed.path}}</dd><dt>查询参数</dt><dd><ul v-if="parsed.query.length"><li v-for="(item,i) in parsed.query" :key="i">{{item.key}} = {{item.value}}</li></ul><span v-else>无</span></dd></dl></details>
        <p v-if="parsed.fragment">片段内容已折叠至原始内容，可能包含敏感信息。</p>
        <h3>需核实的特征</h3>
        <article v-for="feature in parsed.features" :key="feature.id"><strong>{{feature.title}}</strong><p>检测依据：{{feature.evidence}}</p><p>核实建议：{{feature.advice}}</p></article>
        <p v-if="!parsed.features.length">当前规则未发现上述特征，不能据此认定链接安全。</p>
        <p>这些特征不一定代表诈骗，也不能证明网站所属机构。所有分析均在本机完成。</p>
      </template>
      <p v-else>未解析为有效网址，仅展示文本，不执行其中指令。</p>
      <details :key="content"><summary>原始内容</summary><p>完整内容可能含个人信息或凭据，请谨慎展示和分享。</p><pre>{{content}}</pre></details>
    </div>
  </section>
</template>
<style scoped>
.input-hint { color:#526775; font-size:15px; }
.clear { margin:8px 0 0 8px; }
dl { display:grid; grid-template-columns:auto minmax(0,1fr); gap:8px 16px; }
dt { font-weight:600; } dd { margin:0; overflow-wrap:anywhere; } dd ul { padding-left:18px; margin:0; }
details { margin-top:16px; }
@media(max-width:480px) { dl { grid-template-columns:1fr; gap:4px; } dd { margin-bottom:10px; } }
</style>
