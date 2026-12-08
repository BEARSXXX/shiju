// 对方材料核验：图片取证的计算部分，界面在 MaterialCheck.vue。全部在浏览器里完成，图片不发出去。

// ---------- 误差等级分析（ELA）----------
// 原理：JPEG 按 8×8 小块压缩，每压一次都会丢一点细节。
// 一张图整体保存过很多次后，再压一次几乎不会再变；但后来贴进去、改过的那一块，压缩次数和别处不同，
// 再压一次时变化量（误差）会和周围不一样。把「原图」和「按固定质量重新压一次的图」逐像素相减并放大，
// 误差明显和周围同类内容不一致的区域，就值得多看一眼。
// 质量 90 是这个方法常用的取值（常见做法在 90～95 之间）。

export const ELA_QUALITY = 0.9

// 把图片按 JPEG 质量 quality 重新压缩一次，返回压缩后的像素
async function recompress(source: HTMLCanvasElement, quality: number): Promise<ImageData> {
  const blob = await new Promise<Blob | null>(resolve => source.toBlob(resolve, 'image/jpeg', quality))
  if (!blob) throw new Error('重新压缩失败，请缩小图片再试。')
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持画布。')
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

// 计算误差：返回每个像素、每个颜色通道的 |原图 − 重压图|，还没放大
export async function errorLevels(image: HTMLImageElement): Promise<ImageData> {
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持画布。')
  ctx.drawImage(image, 0, 0)
  const original = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const resaved = await recompress(canvas, ELA_QUALITY)
  const diff = new ImageData(canvas.width, canvas.height)
  for (let i = 0; i < original.data.length; i += 4) {
    diff.data[i] = Math.abs(original.data[i] - resaved.data[i])
    diff.data[i + 1] = Math.abs(original.data[i + 1] - resaved.data[i + 1])
    diff.data[i + 2] = Math.abs(original.data[i + 2] - resaved.data[i + 2])
    diff.data[i + 3] = 255
  }
  return diff
}

// 误差本身很小（多数只有几），乘上放大倍数才看得见。放大倍数由界面上的滑块控制
export function amplify(diff: ImageData, gain: number): ImageData {
  const out = new ImageData(diff.width, diff.height)
  for (let i = 0; i < diff.data.length; i += 4) {
    out.data[i] = Math.min(255, diff.data[i] * gain)
    out.data[i + 1] = Math.min(255, diff.data[i + 1] * gain)
    out.data[i + 2] = Math.min(255, diff.data[i + 2] * gain)
    out.data[i + 3] = 255
  }
  return out
}

// ---------- 截图尺寸检查 ----------
// 手机截图的尺寸由屏幕决定，系统截出来就是屏幕原生分辨率。P 图软件、AI 修图导出时常常会缩放，
// 于是出现「宽高比和某款手机一样，但尺寸更小」的图。
// 表里只收竖屏截图；横屏截图会先把宽高对调再比较。

export interface ScreenSize { name: string; width: number; height: number }

export const PHONE_SCREENS: ScreenSize[] = [
  { name: 'iPhone SE（第二、三代）/ 8', width: 750, height: 1334 },
  { name: 'iPhone 8 Plus', width: 1242, height: 2208 },
  { name: 'iPhone X / XS / 11 Pro', width: 1125, height: 2436 },
  { name: 'iPhone XR / 11', width: 828, height: 1792 },
  { name: 'iPhone XS Max / 11 Pro Max', width: 1242, height: 2688 },
  { name: 'iPhone 12 / 13 / 14', width: 1170, height: 2532 },
  { name: 'iPhone 12 mini / 13 mini', width: 1080, height: 2340 },
  { name: 'iPhone 12 Pro Max / 13 Pro Max / 14 Plus', width: 1284, height: 2778 },
  { name: 'iPhone 14 Pro / 15 / 15 Pro / 16', width: 1179, height: 2556 },
  { name: 'iPhone 14 Pro Max / 15 Plus / 15 Pro Max / 16 Plus', width: 1290, height: 2796 },
  { name: 'iPhone 16 Pro', width: 1206, height: 2622 },
  { name: 'iPhone 16 Pro Max', width: 1320, height: 2868 },
  { name: '常见安卓手机（1080 宽）', width: 1080, height: 2400 },
  { name: '常见安卓手机（1080 宽）', width: 1080, height: 2340 },
  { name: '常见安卓手机（1080 宽）', width: 1080, height: 2412 },
  { name: '常见安卓手机（1080 宽）', width: 1080, height: 2460 },
  { name: '常见安卓手机（1080 宽）', width: 1080, height: 1920 },
  { name: '常见安卓手机（1080 宽）', width: 1080, height: 2160 },
  { name: '常见安卓手机（1080 宽）', width: 1080, height: 2244 },
  { name: '常见安卓手机（1220 宽）', width: 1220, height: 2712 },
  { name: '常见安卓手机（1224 宽）', width: 1224, height: 2700 },
  { name: '常见安卓手机（1260 宽）', width: 1260, height: 2800 },
  { name: '常见安卓手机（1264 宽）', width: 1264, height: 2780 },
  { name: '常见安卓手机（1440 宽）', width: 1440, height: 3200 },
  { name: '常见安卓手机（1440 宽）', width: 1440, height: 3120 },
  { name: '常见安卓手机（1440 宽）', width: 1440, height: 2560 },
  { name: '常见安卓手机（720 宽）', width: 720, height: 1600 },
  { name: '常见安卓手机（720 宽）', width: 720, height: 1280 },
]

// 安卓机型太多，表里没有的高度也很常见；这些宽度基本都是原生截图宽度，只要宽度对上就不判为缩放
const ANDROID_WIDTHS = [720, 1080, 1200, 1220, 1224, 1236, 1240, 1256, 1260, 1264, 1272, 1280, 1344, 1440]

export type SizeCheck =
  | { kind: 'native', screen: string }                               // 和某款手机原生尺寸一致
  | { kind: 'scaled', screens: ScreenSize[], percent: number }       // 宽高比一致但尺寸不同：被缩放过（可能对得上不止一款）
  | { kind: 'unknown' }                                              // 不像手机截图（照片、裁剪过的图等）

export function checkScreenSize(width: number, height: number): SizeCheck {
  const w = Math.min(width, height), h = Math.max(width, height)
  const exact = PHONE_SCREENS.find(s => s.width === w && s.height === h)
  if (exact) return { kind: 'native', screen: exact.name }
  if (ANDROID_WIDTHS.includes(w) && h / w > 1.6) return { kind: 'native', screen: `宽度 ${w} 的安卓手机` }
  // 宽高比误差在 0.2% 以内，认为是同一块屏幕的截图被同比例缩放；有多个候选时取最接近的
  const ratio = w / h
  const gap = (s: ScreenSize) => Math.abs(s.width / s.height - ratio) / ratio
  const matches = PHONE_SCREENS.filter(s => gap(s) < 0.002).sort((a, b) => gap(a) - gap(b)).slice(0, 2)
  if (matches.length) return { kind: 'scaled', screens: matches, percent: Math.round(w / matches[0].width * 100) }
  return { kind: 'unknown' }
}

// ---------- 纯色背景是否干净 ----------
// 系统直接画出来的界面，背景色块里每个像素的颜色完全一样；
// JPG 压缩也不会破坏这一点（8×8 小块里颜色完全一样时，压缩后仍然完全一样）。
// AI 生成或修图后重新导出的图片，同样的背景里会混进细微的色差（噪点、色块不匀）。
// 做法：切成 8×8 小块，挑出「自己和周围 5×5 范围内的小块都接近纯色」的背景块，
// 统计其中有多少块不是绝对纯色。

export const FLAT_BLOCK = 8
export const NOISE_SUSPICIOUS = 0.01     // 超过 1% 的背景块不纯就算疑点。浏览器实测：真截图 0.0%（原图）/ 0.4%（微信压缩），
                                         // AI 修过的图 7.7%（原图）/ 1.7%（微信压缩）
export const MIN_BACKGROUND_BLOCKS = 300 // 背景块太少（比如照片）时这一项不适用

export interface NoiseResult {
  background: number        // 参与统计的背景块数
  noisy: number             // 其中不是绝对纯色的块数
  ratio: number             // noisy / background
  noisyBlocks: number[]     // 不纯背景块的编号（行 × 每行块数 + 列），用于画分布图
  columns: number           // 每行块数
}

export function backgroundNoise(pixels: ImageData): NoiseResult {
  const B = FLAT_BLOCK
  const columns = Math.floor(pixels.width / B), rows = Math.floor(pixels.height / B)
  // 每个小块里，三个颜色通道各自「最大值 − 最小值」，取最大的那个
  const spread = new Uint8Array(columns * rows)
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < columns; bx++) {
      let worst = 0
      for (let c = 0; c < 3; c++) {
        let low = 255, high = 0
        for (let y = by * B; y < by * B + B; y++) {
          let i = (y * pixels.width + bx * B) * 4 + c
          for (let x = 0; x < B; x++, i += 4) {
            const v = pixels.data[i]
            if (v < low) low = v
            if (v > high) high = v
          }
        }
        if (high - low > worst) worst = high - low
      }
      spread[by * columns + bx] = worst
    }
  }
  const nearFlat = (bx: number, by: number) => bx >= 0 && by >= 0 && bx < columns && by < rows && spread[by * columns + bx] <= 3
  let background = 0
  const noisyBlocks: number[] = []
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < columns; bx++) {
      let inside = true
      for (let dy = -2; dy <= 2 && inside; dy++) {
        for (let dx = -2; dx <= 2 && inside; dx++) inside = nearFlat(bx + dx, by + dy)
      }
      if (!inside) continue
      background++
      if (spread[by * columns + bx] > 0) noisyBlocks.push(by * columns + bx)
    }
  }
  return { background, noisy: noisyBlocks.length, ratio: background ? noisyBlocks.length / background : 0, noisyBlocks, columns }
}

// 读出图片的像素（原尺寸）
export function readPixels(image: HTMLImageElement): ImageData {
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持画布。')
  ctx.drawImage(image, 0, 0)
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}
