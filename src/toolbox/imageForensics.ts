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
