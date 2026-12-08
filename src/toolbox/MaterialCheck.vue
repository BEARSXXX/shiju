<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { readImage } from './localFiles'
import {
  amplify, backgroundNoise, checkScreenSize, errorLevels, metadataClues, readPixels,
  ELA_QUALITY, FLAT_BLOCK, MIN_BACKGROUND_BLOCKS, NOISE_SUSPICIOUS,
  type MetadataClue, type NoiseResult, type SizeCheck
} from './imageForensics'
import { checkMaterial, type Material } from './materialRules'

// ---------- 图片检查 ----------
interface Finding { suspicious: boolean; title: string; detail: string }
type View = 'original' | 'noise' | 'ela'

const picker = ref<HTMLInputElement | null>(null)
const board = ref<HTMLCanvasElement | null>(null)
const photo = shallowRef<HTMLImageElement | null>(null)
const size = shallowRef<SizeCheck | null>(null)
const noise = shallowRef<NoiseResult | null>(null)
const clues = shallowRef<MetadataClue[]>([])         // 元数据里的 AI 标识、修图软件记录
const diff = shallowRef<ImageData | null>(null)       // 误差分析，只有 JPG 有；未放大，切换放大倍数时不用重算
const view = ref<View>('original')
const gain = ref(20)
const status = ref('')
const busy = ref(false)
let loadId = 0

// 逐条结论。suspicious 的才算「疑点」
const findings = computed<Finding[]>(() => {
  const image = photo.value
  if (!image) return []
  // 元数据的发现最直接，放在最前面
  const list: Finding[] = [...clues.value]
  const w = image.naturalWidth, h = image.naturalHeight
  const s = size.value
  if (s?.kind === 'native') {
    list.push({ suspicious: false, title: '截图尺寸正常', detail: `${w}×${h} 与${s.screen}的原始截图尺寸一致。` })
  } else if (s?.kind === 'scaled') {
    list.push({
      suspicious: true, title: '截图被缩放过',
      detail: `${w}×${h} 不是手机截出来的原始尺寸，但宽高比和${s.screens.map(x => `${x.name}（${x.width}×${x.height}）`).join('或')}的截图一样，像是被同比例缩小过。真截图一般保持原始尺寸，P 图软件、AI 修图导出时常常会缩放。`
    })
  } else if (s?.kind === 'unknown') {
    list.push({ suspicious: false, title: '不是常见的手机截图尺寸', detail: `${w}×${h}。如果这是一张截图，说明它被裁剪或缩放过；如果是照片或扫描件，可以忽略这一条。` })
  }
  const n = noise.value
  if (n && n.background < MIN_BACKGROUND_BLOCKS) {
    list.push({ suspicious: false, title: '纯色背景太少，无法检查', detail: '这项检查针对手机截图的纯色背景，照片、扫描件不适用。' })
  } else if (n) {
    const percent = (n.ratio * 100).toFixed(1)
    list.push(n.ratio >= NOISE_SUSPICIOUS
      ? { suspicious: true, title: '纯色背景里有色差噪点', detail: `本该是纯色的背景里，有 ${percent}% 的小块混着细微色差（真截图通常低于 0.5%）。这常见于 AI 生成或修图后重新导出的图片。切换到「噪点分布」可以看到它们在哪里。` }
      : { suspicious: false, title: '纯色背景干净', detail: `背景中只有 ${percent}% 的小块有色差，符合真实截图的特点。` })
  }
  return list
})
const suspiciousCount = computed(() => findings.value.filter(f => f.suspicious).length)

function paint() {
  const canvas = board.value, image = photo.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx || !image) return
  if (view.value === 'ela' && diff.value) {
    ctx.putImageData(amplify(diff.value, gain.value), 0, 0)
    return
  }
  ctx.drawImage(image, 0, 0)
  if (view.value === 'noise' && noise.value) {
    // 原图调淡一点，不纯的背景块涂成红色
    ctx.fillStyle = 'rgba(255,255,255,.55)'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'rgba(214,40,40,.85)'
    const { noisyBlocks, columns } = noise.value
    for (const index of noisyBlocks) {
      const bx = index % columns, by = Math.floor(index / columns)
      ctx.fillRect(bx * FLAT_BLOCK, by * FLAT_BLOCK, FLAT_BLOCK, FLAT_BLOCK)
    }
  }
}
watch([view, gain], paint)

function clear() {
  loadId++
  photo.value = null; size.value = null; noise.value = null; diff.value = null; clues.value = []
  status.value = ''; busy.value = false; view.value = 'original'
  if (picker.value) picker.value.value = ''
}

async function open(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  loadId++
  const current = loadId
  photo.value = null; size.value = null; noise.value = null; diff.value = null; clues.value = []; view.value = 'original'
  busy.value = true; status.value = '正在检查图片…'
  try {
    const image = await readImage(file)
    if (current !== loadId) return
    clues.value = await metadataClues(file)
    if (current !== loadId) return
    size.value = checkScreenSize(image.naturalWidth, image.naturalHeight)
    noise.value = backgroundNoise(readPixels(image))
    // 误差分析只对 JPG 有意义：PNG 是无损格式，没有压缩误差可比
    if (file.type === 'image/jpeg') diff.value = await errorLevels(image)
    if (current !== loadId) return
    photo.value = image
    status.value = ''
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

// ---------- 材料对不对得上 ----------
const emptyMaterial = (): Material => ({ claimed: '', payee: '', account: '', bank: '', phone: '' })
const material = ref<Material>(emptyMaterial())
const materialChecked = ref(false)
const materialResults = computed(() => materialChecked.value ? checkMaterial(material.value) : [])
const mismatchCount = computed(() => materialResults.value.filter(c => c.level === 'bad').length)
const hasMaterial = computed(() => Object.values(material.value).some(value => value.trim()))
const LEVEL_TEXT = { bad: '疑点', info: '提示', ok: '正常' } as const
const LEVEL_CLASS = { bad: 'level-高', info: 'level-中', ok: 'level-低' } as const
// 演示用的例子，卡号是符合格式的虚构号码
const materialExamples: { label: string; value: Material }[] = [
  { label: '自称客服，让转到个人卡', value: { claimed: '淘宝客服', payee: '李明', account: '6222 0202 0000 0000 006', bank: '建设银行', phone: '170 1234 5678' } },
  { label: '自称民警，让转到安全账户', value: { claimed: '市公安局民警', payee: '资金清查账户', account: '6217 0000 0000 0000 001', bank: '', phone: '+1 202 555 0100' } },
  { label: '朋友借钱，信息一致', value: { claimed: '王芳', payee: '王芳', account: '6222 0202 0000 0000 006', bank: '工商银行', phone: '138 1234 5678' } }
]
function useExample(value: Material) { material.value = { ...value }; materialChecked.value = true }
function clearMaterial() { material.value = emptyMaterial(); materialChecked.value = false }
</script>

<template>
  <section class="tool-panel">
    <h2>对方材料核验</h2>
    <p class="tool-sources">对方发来的转账截图、证件、合同，先在这里查一查。全部在本机计算，图片不会发出去。</p>

    <h3>图片有没有被修改过</h3>
    <div class="edit-row">
      <input ref="picker" aria-label="选择要检查的图片" type="file" accept="image/png,image/jpeg,image/webp" @change="open">
      <button v-if="photo" @click="clear">清空</button>
      <span class="row-gap"></span>
      <template v-if="photo">
        <button :aria-pressed="view === 'original'" :class="{ 'tool-primary': view === 'original' }" @click="view = 'original'">原图</button>
        <button v-if="noise && noise.background >= MIN_BACKGROUND_BLOCKS" :aria-pressed="view === 'noise'" :class="{ 'tool-primary': view === 'noise' }" @click="view = 'noise'">噪点分布</button>
        <button v-if="diff" :aria-pressed="view === 'ela'" :class="{ 'tool-primary': view === 'ela' }" @click="view = 'ela'">误差分析图</button>
      </template>
    </div>
    <p v-if="!photo" class="tool-sources">请尽量用对方发来的<b>原图</b>：微信里点开图片选「原图」再保存，或者让对方以文件形式发送。经过压缩、转发的图片会抹掉修改痕迹。</p>
    <p v-if="status" role="status">{{ status }}</p>

    <div v-if="photo" class="tool-result verdict" :class="{ warn: suspiciousCount }" aria-live="polite">
      <h3>{{ suspiciousCount ? `发现 ${suspiciousCount} 处疑点` : '未发现明显修改痕迹' }}</h3>
      <article v-for="(item, i) in findings" :key="i">
        <h4><span :class="['risk-level', item.suspicious ? 'level-高' : 'level-低']">{{ item.suspicious ? '疑点' : '正常' }}</span>{{ item.title }}</h4>
        <p>{{ item.detail }}</p>
      </article>
      <p class="tool-sources">结果仅供参考。{{ suspiciousCount ? '' : '没发现痕迹不代表一定是真的。' }}图片经过微信压缩、转发、截图再截图以后，修改痕迹会被抹掉，请尽量用原图检查；涉及转账，一定要到对应的 App 里查账。</p>
    </div>

    <label v-if="photo && view === 'ela'" class="gain-row">亮度放大 {{ gain }} 倍<input type="range" min="5" max="60" step="1" v-model.number="gain"></label>
    <div v-if="photo" class="ela-frame">
      <canvas ref="board" class="ela-board" :width="photo.naturalWidth" :height="photo.naturalHeight" :aria-label="{ original: '原图', noise: '噪点分布图', ela: '误差分析图' }[view]"></canvas>
    </div>
    <p v-if="photo && view === 'noise'" class="tool-sources">红色小块是本该纯色、却混着色差的背景。真截图里几乎没有红块；成片出现时，说明这一片很可能被重新生成或修改过。</p>
    <details v-if="photo && view === 'ela'" class="ela-help" open>
      <summary>怎么看误差分析图</summary>
      <p>图片按 JPG 质量 {{ Math.round(ELA_QUALITY * 100) }} 重新压缩一次，再和原图逐点相减、放大。越亮表示这一处再压缩时变化越大。同样是文字，某一行、某几个数字明显比旁边更亮或更暗，就值得怀疑；文字边缘本来就亮，不用担心。</p>
    </details>

    <h3 class="part-title">材料对不对得上</h3>
    <p class="tool-sources">把对方给你的信息填进来，看它们之间有没有矛盾。不知道的可以空着。</p>
    <div class="two-fields">
      <label>对方自称<input v-model="material.claimed" @input="materialChecked = false" maxlength="40" placeholder="例如 淘宝客服、房东王芳"></label>
      <label>收款户名<input v-model="material.payee" @input="materialChecked = false" maxlength="40" placeholder="转账页面上显示的收款人姓名"></label>
      <label>收款账号<input v-model="material.account" @input="materialChecked = false" maxlength="40" inputmode="numeric" placeholder="银行卡号或对公账号"></label>
      <label>对方说的开户行<input v-model="material.bank" @input="materialChecked = false" maxlength="40" placeholder="例如 工商银行"></label>
      <label>联系电话<input v-model="material.phone" @input="materialChecked = false" maxlength="40" inputmode="tel" placeholder="对方打来或留下的号码"></label>
    </div>
    <div class="tool-actions">
      <button class="tool-primary" :disabled="!hasMaterial" @click="materialChecked = true">核对</button>
      <button v-if="hasMaterial" @click="clearMaterial">清空</button>
    </div>
    <div class="channel-examples">试试：<button v-for="e in materialExamples" :key="e.label" @click="useExample(e.value)">{{ e.label }}</button></div>

    <div v-if="materialChecked" class="tool-result verdict" :class="{ warn: mismatchCount }" aria-live="polite">
      <h3>{{ mismatchCount ? `发现 ${mismatchCount} 处对不上` : '没有发现对不上的地方' }}</h3>
      <p v-if="!materialResults.length">填的信息太少，没有可以互相比对的内容。</p>
      <article v-for="(item, i) in materialResults" :key="i">
        <h4><span :class="['risk-level', LEVEL_CLASS[item.level]]">{{ LEVEL_TEXT[item.level] }}</span>{{ item.title }}</h4>
        <p>{{ item.detail }}</p>
      </article>
      <p class="tool-sources">这些检查只能发现材料之间的矛盾，不能证明账户属于谁。转账前，请用你自己存的联系方式或官方 App 联系对方核实。发卡行数据来自开源项目 bcbc（MIT 许可）。</p>
    </div>
  </section>
</template>

<style scoped>
.edit-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:8px 0; }
.edit-row input[type=file] { width:auto; flex:0 1 auto; }
.row-gap { flex:1 1 0; }
.verdict { margin:12px 0; border-left:5px solid #6f9a87; }
.verdict.warn { border-left-color:#a95435; background:#fcf2e8; }
.verdict h3 { margin:0 0 8px; }
.verdict article { margin-top:10px; }
.verdict p { margin:4px 0 8px; }
.gain-row { display:flex; align-items:center; gap:10px; font-weight:400; }
.gain-row input[type=range] { flex:1 1 auto; max-width:320px; padding:0; border:0; background:none; }
.ela-frame { border:1px solid #c8d2d8; border-radius:6px; padding:1px; margin:10px 0; }
.ela-board { display:block; max-width:100%; max-height:70vh; margin:0 auto; }
.ela-help summary { cursor:pointer; font-weight:600; }
.part-title { margin-top:32px; padding-top:20px; border-top:1px solid #d6e0e3; }
</style>
