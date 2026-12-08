<script setup lang="ts">
import { nextTick, ref, shallowRef, watch } from 'vue'
import { readImage } from './localFiles'
import { amplify, errorLevels, ELA_QUALITY } from './imageForensics'

// ---------- 局部 P 图检查（ELA）----------
const picker = ref<HTMLInputElement | null>(null)
const board = ref<HTMLCanvasElement | null>(null)
const photo = shallowRef<HTMLImageElement | null>(null)
const diff = shallowRef<ImageData | null>(null)       // 未放大的误差，切换放大倍数时不用重算
const fileType = ref('')
const view = ref<'ela' | 'original'>('ela')
const gain = ref(20)
const status = ref('')
const busy = ref(false)
let loadId = 0

function paint() {
  const canvas = board.value, image = photo.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx || !image) return
  if (view.value === 'ela' && diff.value) ctx.putImageData(amplify(diff.value, gain.value), 0, 0)
  else ctx.drawImage(image, 0, 0)
}
watch([view, gain], paint)

function clear() {
  loadId++
  photo.value = null; diff.value = null; fileType.value = ''; status.value = ''; busy.value = false; view.value = 'ela'
  if (picker.value) picker.value.value = ''
}

async function open(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  loadId++
  const current = loadId
  photo.value = null; diff.value = null; view.value = 'ela'
  busy.value = true; status.value = '正在读取图片…'
  try {
    const image = await readImage(file)
    if (current !== loadId) return
    fileType.value = file.type
    photo.value = image
    if (file.type === 'image/jpeg') {
      status.value = '正在分析压缩误差…'
      const result = await errorLevels(image)
      if (current !== loadId) return
      diff.value = result
      status.value = ''
    } else {
      // PNG 是无损格式，没有 JPEG 的压缩误差可比；WebP 的压缩方式和 JPEG 不同，结果没有参考价值
      view.value = 'original'
      status.value = '这张图不是 JPG 格式，误差分析只适用于 JPG。手机截图通常是 PNG，可以在下面的「AI 标识与编辑痕迹」里检查。'
    }
    await nextTick()
    paint()
  } catch (e) {
    if (current !== loadId) return
    if (picker.value) picker.value.value = ''
    status.value = e instanceof Error && e.name !== 'EncodingError' ? e.message : '图片无法读取。'
  } finally {
    if (current === loadId) busy.value = false
  }
}
</script>

<template>
  <section class="tool-panel">
    <h2>对方材料核验</h2>
    <p class="tool-sources">对方发来的转账截图、证件、合同，先在这里查一查。全部在本机计算，图片不会发出去。</p>

    <h3>局部 P 图检查</h3>
    <div class="edit-row">
      <input ref="picker" aria-label="选择要检查的图片" type="file" accept="image/png,image/jpeg,image/webp" @change="open">
      <button v-if="photo" @click="clear">清空</button>
      <span class="row-gap"></span>
      <template v-if="diff">
        <button :aria-pressed="view === 'ela'" :class="{ 'tool-primary': view === 'ela' }" @click="view = 'ela'">误差分析图</button>
        <button :aria-pressed="view === 'original'" :class="{ 'tool-primary': view === 'original' }" @click="view = 'original'">原图</button>
      </template>
    </div>
    <label v-if="diff && view === 'ela'" class="gain-row">亮度放大 {{ gain }} 倍<input type="range" min="5" max="60" step="1" v-model.number="gain"></label>

    <div v-if="photo" class="ela-frame">
      <canvas ref="board" class="ela-board" :width="photo.naturalWidth" :height="photo.naturalHeight" :aria-label="view === 'ela' ? '误差分析图' : '原图'"></canvas>
    </div>
    <p v-if="status" role="status">{{ status }}</p>

    <details v-if="diff" class="ela-help" open>
      <summary>怎么看误差分析图</summary>
      <p>图片按 JPG 质量 {{ Math.round(ELA_QUALITY * 100) }} 重新压缩一次，再和原图逐点相减、放大。越亮表示这一处再压缩时变化越大。</p>
      <ul>
        <li><b>没改过的图</b>：同一类内容亮度差不多，比如所有文字边缘一样亮，大片纯色背景都偏暗。</li>
        <li><b>值得怀疑</b>：同样是文字，某一行、某几个数字明显比旁边更亮或更暗；或者一块区域的颜色、噪点和周围不连贯。改过的金额、姓名、日期常常是这样。</li>
        <li><b>别误会</b>：文字和物体的边缘本来就亮；图片被反复转发、压缩过很多次后，整张图会一起变暗，看不出差别。</li>
      </ul>
      <p class="tool-sources">这是辅助人眼判断的线索，不能单独证明图片是假的。</p>
    </details>
  </section>
</template>

<style scoped>
.edit-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:8px 0; }
.edit-row input[type=file] { width:auto; flex:0 1 auto; }
.row-gap { flex:1 1 0; }
.gain-row { display:flex; align-items:center; gap:10px; font-weight:400; }
.gain-row input[type=range] { flex:1 1 auto; max-width:320px; padding:0; border:0; background:none; }
.ela-frame { border:1px solid #c8d2d8; border-radius:6px; padding:1px; margin:10px 0; }
.ela-board { display:block; max-width:100%; max-height:70vh; margin:0 auto; }
.ela-help ul { padding-left:22px; margin:6px 0; }
.ela-help summary { cursor:pointer; font-weight:600; }
</style>
