// 材料真实性核查：视频（MP4/MOV/WebM）与 PDF 电子凭证的纯本机取证引擎。
// 全部在浏览器本地静态读取结构与关键帧，不上传文件、不执行文档脚本。

import { AIGC_LABELS, C2PA_AI_MAKERS, findAigcLabel } from './imageForensics'

export interface ForensicFinding {
  category: string
  state: 'warn' | 'ok' | 'info'
  title: string
  detail: string
  location?: string
  raw?: string
}

// ============================================================================
// 一、视频真实性核查（MP4 / MOV ISO BMFF 流式原子盒遍历 + WebM 元数据 + 关键帧抽帧）
// ============================================================================

export interface VideoMeta {
  container: string
  brand: string
  durationSec: number
  width: number
  height: number
  creationTime: string | null
  modificationTime: string | null
  encoders: string[]
  tracks: string[]
}

export interface VideoFrame {
  timeSec: number
  label: string
  dataUrl: string
  width: number
  height: number
}

export interface VideoReport {
  meta: VideoMeta
  findings: ForensicFinding[]
}

const MAC_EPOCH_OFFSET_SEC = 2082844800 // 1904-01-01 to 1970-01-01

const VIDEO_AI_PATTERNS: [RegExp, string][] = [
  [/\bSora\b/i, 'OpenAI Sora'],
  [/Runway(?:ML|\s*Gen)?/i, 'Runway AI'],
  [/Kling|可灵/i, '可灵 AI（Kling）'],
  [/Jimeng|即梦|Dreamina/i, '即梦 AI（Jimeng）'],
  [/Hailuo|海螺|MiniMax/i, '海螺 AI（MiniMax）'],
  [/\bVidu\b/i, 'Vidu AI'],
  [/Pika\s*Labs|PikaArt/i, 'Pika AI'],
  [/Seedance|Wanx|通义万相/i, 'AI 视频生成平台'],
  [/trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|algorithmicMedia/, 'IPTC 标明由 AI 模型生成'],
]

const VIDEO_EDITOR_PATTERNS: [RegExp, string][] = [
  [/CapCut|Jianying|剪映/i, '剪映 / CapCut'],
  [/Adobe Premiere|Premiere Pro/i, 'Adobe Premiere Pro'],
  [/After Effects/i, 'Adobe After Effects'],
  [/DaVinci Resolve|Blackmagic/i, 'DaVinci Resolve'],
  [/Final Cut/i, 'Final Cut Pro'],
  [/HandBrake/i, 'HandBrake 转码'],
  [/Lavf\d+(?:\.\d+)*|FFmpeg/i, 'FFmpeg / Lavf 二次封装'],
  [/OBS\s*Studio/i, 'OBS 录屏软件'],
  [/ScreenFlow|Camtasia/i, '录屏剪辑软件'],
]

const NATIVE_DEVICE_PATTERNS: [RegExp, string][] = [
  [/com\.apple\.quicktime|Apple\s*QuickTime|Core Media/i, 'Apple 设备 / QuickTime 原生录制'],
  [/ReplayKit/i, 'iOS 系统原生录屏（ReplayKit）'],
  [/Android|Google|Xiaomi|HUAWEI|OPPO|vivo|Samsung/i, '手机系统原生封装'],
]

function ascii(bytes: Uint8Array, start = 0, end = bytes.length): string {
  return new TextDecoder('latin1').decode(bytes.subarray(start, end))
}

function macSecondsToIso(sec: number): string | null {
  if (!Number.isFinite(sec) || sec <= MAC_EPOCH_OFFSET_SEC) return null
  const unixMs = (sec - MAC_EPOCH_OFFSET_SEC) * 1000
  const year = new Date(unixMs).getUTCFullYear()
  if (year < 2000 || year > 2100) return null
  return formatLocalTime(new Date(unixMs))
}

function formatLocalTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '未知'
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds % 60)
  return m > 0 ? `${m} 分 ${String(s).padStart(2, '0')} 秒` : `${seconds.toFixed(1)} 秒`
}

async function readSlice(file: File, offset: number, length: number): Promise<Uint8Array> {
  const safeStart = Math.max(0, Math.min(file.size, offset))
  const safeEnd = Math.max(safeStart, Math.min(file.size, safeStart + length))
  return new Uint8Array(await file.slice(safeStart, safeEnd).arrayBuffer())
}

// 遍历 ISO BMFF（MP4/MOV）顶层原子盒：自动跳过庞大的 mdat 视频流，只读元数据盒（<4MB）
async function scanMp4Boxes(file: File): Promise<{
  brand: string
  creationSec: number
  modificationSec: number
  durationSec: number
  metaText: string
  tracks: string[]
}> {
  let offset = 0
  let brand = ''
  let creationSec = 0
  let modificationSec = 0
  let durationSec = 0
  const textChunks: string[] = []
  const tracks = new Set<string>()
  const MAX_META_READ = 4 * 1024 * 1024
  let metaBytesRead = 0

  for (let i = 0; i < 64 && offset + 8 <= file.size; i++) {
    const header = await readSlice(file, offset, 16)
    if (header.length < 8) break
    const dv = new DataView(header.buffer, header.byteOffset, header.byteLength)
    let size = dv.getUint32(0)
    const type = ascii(header, 4, 8)
    let headerLen = 8
    if (size === 1 && header.length >= 16) {
      size = Number(dv.getBigUint64(8))
      headerLen = 16
    } else if (size === 0) {
      size = file.size - offset
    }
    if (size < headerLen || offset + size > file.size + 16) break

    if (type === 'ftyp') {
      const box = await readSlice(file, offset, Math.min(size, 64))
      brand = ascii(box, 8, Math.min(box.length, 12)).trim()
    } else if (['moov', 'meta', 'udta', 'uuid'].includes(type)) {
      const toRead = Math.min(size, MAX_META_READ - metaBytesRead)
      if (toRead > headerLen) {
        const box = await readSlice(file, offset, toRead)
        metaBytesRead += box.length
        parseMoovSubBoxes(box, headerLen, info => {
          if (info.creationSec && !creationSec) creationSec = info.creationSec
          if (info.modificationSec && !modificationSec) modificationSec = info.modificationSec
          if (info.durationSec && !durationSec) durationSec = info.durationSec
          if (info.track) tracks.add(info.track)
        })
        textChunks.push(new TextDecoder('utf-8').decode(box))
      }
    }
    offset += size
  }

  return { brand, creationSec, modificationSec, durationSec, metaText: textChunks.join('\n'), tracks: [...tracks] }
}

function parseMoovSubBoxes(
  bytes: Uint8Array,
  startOffset: number,
  onInfo: (info: { creationSec?: number; modificationSec?: number; durationSec?: number; track?: string }) => void,
  depth = 0
) {
  if (depth > 5) return
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let pos = startOffset
  while (pos + 8 <= bytes.length) {
    let size = dv.getUint32(pos)
    const type = ascii(bytes, pos + 4, pos + 8)
    let headerLen = 8
    if (size === 1 && pos + 16 <= bytes.length) {
      size = Number(dv.getBigUint64(pos + 8))
      headerLen = 16
    } else if (size === 0) {
      size = bytes.length - pos
    }
    if (size < headerLen || pos + size > bytes.length) break
    const body = pos + headerLen

    if (type === 'mvhd' && body + 24 <= pos + size) {
      const version = bytes[body]
      if (version === 0 && body + 20 <= pos + size) {
        const c = dv.getUint32(body + 4)
        const m = dv.getUint32(body + 8)
        const timescale = dv.getUint32(body + 12)
        const dur = dv.getUint32(body + 16)
        onInfo({ creationSec: c, modificationSec: m, durationSec: timescale ? dur / timescale : 0 })
      } else if (version === 1 && body + 32 <= pos + size) {
        const c = Number(dv.getBigUint64(body + 4))
        const m = Number(dv.getBigUint64(body + 12))
        const timescale = dv.getUint32(body + 20)
        const dur = Number(dv.getBigUint64(body + 24))
        onInfo({ creationSec: c, modificationSec: m, durationSec: timescale ? dur / timescale : 0 })
      }
    } else if (type === 'hdlr' && body + 12 <= pos + size) {
      const handler = ascii(bytes, body + 8, body + 12)
      if (handler === 'vide') onInfo({ track: '视频轨' })
      else if (handler === 'soun') onInfo({ track: '音频轨' })
    } else if (['trak', 'mdia', 'udta', 'ilst'].includes(type)) {
      parseMoovSubBoxes(bytes.subarray(pos, pos + size), headerLen, onInfo, depth + 1)
    }
    pos += size
  }
}

export async function inspectVideoFile(
  file: File,
  videoDims: { width: number; height: number; duration: number }
): Promise<VideoReport> {
  const head = await readSlice(file, 0, Math.min(file.size, 64))
  const isMp4 = head.length >= 12 && ascii(head, 4, 8) === 'ftyp'
  const isWebm = head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3

  let brand = ''
  let creationTime: string | null = null
  let modificationTime: string | null = null
  let metaText = ''
  let tracks: string[] = []
  let containerDuration = 0

  if (isMp4) {
    const parsed = await scanMp4Boxes(file)
    brand = parsed.brand
    creationTime = macSecondsToIso(parsed.creationSec)
    modificationTime = macSecondsToIso(parsed.modificationSec)
    containerDuration = parsed.durationSec
    metaText = parsed.metaText
    tracks = parsed.tracks
  } else if (isWebm) {
    brand = 'WebM / Matroska'
    const headChunk = await readSlice(file, 0, Math.min(file.size, 256 * 1024))
    const tailChunk = file.size > 256 * 1024 ? await readSlice(file, Math.max(0, file.size - 64 * 1024), 64 * 1024) : new Uint8Array(0)
    metaText = new TextDecoder('utf-8').decode(headChunk) + '\n' + new TextDecoder('utf-8').decode(tailChunk)
  } else {
    brand = file.type || '视频容器'
    const headChunk = await readSlice(file, 0, Math.min(file.size, 256 * 1024))
    metaText = new TextDecoder('utf-8').decode(headChunk)
  }

  const findings: ForensicFinding[] = []
  const encoders: string[] = []
  const videoLoc = isMp4 ? 'MP4/MOV 容器 moov / udta / meta 原子盒' : isWebm ? 'WebM 容器 EBML 头部与尾部元数据段' : '视频文件头元数据区'

  // 1. GB 45438-2025 国标 AI 隐式标识
  const aigc = findAigcLabel(metaText)
  if (aigc) {
    const meaning = AIGC_LABELS[String(aigc.Label)] ?? `标识值为 ${aigc.Label}`
    const maker = aigc.ContentProducer ? `，生成方编码 ${aigc.ContentProducer}` : ''
    findings.push({
      category: 'AI 隐式标识',
      state: 'warn',
      title: '带有国家标准的 AI 生成视频标识',
      detail: `视频容器元数据中检测到 GB 45438-2025 隐式标识：${meaning}${maker}。说明该视频由 AI 平台按国标写入生成标记。`,
      location: videoLoc,
      raw: `AIGC = ${JSON.stringify(aigc)}`,
    })
  }

  // 2. C2PA 内容凭证
  if (/c2pa|jumb/i.test(metaText) && /c2pa/i.test(metaText)) {
    const maker = metaText.match(C2PA_AI_MAKERS)
    const idx = metaText.search(/c2pa/i)
    const snippet = metaText.slice(Math.max(0, idx), Math.min(metaText.length, idx + 140)).replace(/[\x00-\x1f]+/g, ' ').trim()
    findings.push(maker
      ? { category: '内容凭证（C2PA）', state: 'warn', title: `C2PA 凭证显示由 AI 工具生成（${maker[0]}）`, detail: `视频容器内带有 C2PA 内容凭证且出现「${maker[0]}」，表明视频经过该 AI 工具生成或合成。`, location: videoLoc, raw: snippet }
      : { category: '内容凭证（C2PA）', state: 'info', title: '视频带有 C2PA 内容凭证', detail: '文件包含 C2PA 来源凭证记录，未直接匹配到常见 AI 生成商名称。', location: videoLoc, raw: snippet })
  }

  // 3. AI 生成器特征字符串
  const aiHits = VIDEO_AI_PATTERNS.map(([re, name]) => ({ name, m: metaText.match(re) })).filter(x => x.m)
  const aiTools = [...new Set(aiHits.map(x => x.name))]
  if (aiTools.length) {
    findings.push({
      category: 'AI 生成痕迹',
      state: 'warn',
      title: `检测到 AI 视频工具标识（${aiTools.join('、')}）`,
      detail: `视频元数据中出现 ${aiTools.join('、')} 特征，说明该视频很可能由 AI 生成或合成，而非真实拍摄/录屏。`,
      location: videoLoc,
      raw: aiHits.map(x => x.m![0]).join(' · '),
    })
  }

  // 4. 剪辑 / 二次转码软件痕迹
  const editorHits = VIDEO_EDITOR_PATTERNS.map(([re, name]) => ({ name, m: metaText.match(re) })).filter(x => x.m)
  const editors = [...new Set(editorHits.map(x => x.name))]
  encoders.push(...editors)
  if (editors.length) {
    findings.push({
      category: '剪辑与二次封装',
      state: 'warn',
      title: `检测到剪辑或二次封装痕迹（${editors.join('、')}）`,
      detail: `视频头部记录着 ${editors.join('、')}。如果是对方声称的“刚用手机随手录的屏/实拍原视频”，出现剪辑或转码软件说明经过了后期处理或合成导出。`,
      location: videoLoc,
      raw: editorHits.map(x => x.m![0]).join(' · '),
    })
  } else if (!aigc && !aiTools.length) {
    const nativeHits = [...new Set(NATIVE_DEVICE_PATTERNS.filter(([re]) => re.test(metaText)).map(([, name]) => name))]
    findings.push(nativeHits.length
      ? { category: '容器与编码器', state: 'ok', title: '未见剪辑/AI 标识，含设备原生封装特征', detail: `元数据可见 ${nativeHits.join('、')} 标记，未发现国标 AI 标识或剪辑软件名称。` }
      : { category: '容器与编码器', state: 'info', title: '未发现 AI 标识或剪辑软件记录', detail: '视频元数据中未见国标 AIGC、C2PA 或剪映/PR/FFmpeg 等痕迹。注意：微信等聊天软件发送视频通常会重新压缩并抹掉原始元数据。' })
  }

  // 5. 时间戳与音轨检查
  if (creationTime && modificationTime && creationTime !== modificationTime) {
    findings.push({
      category: '容器时间戳',
      state: 'warn',
      title: '创建时间与修改时间不一致',
      detail: `容器记录创建于 ${creationTime}，修改于 ${modificationTime}，说明视频在录制后曾被重新编辑或修改元信息。`,
    })
  } else if (creationTime) {
    findings.push({
      category: '容器时间戳',
      state: 'ok',
      title: `容器记录创建时间：${creationTime}`,
      detail: '创建时间与修改时间一致。请结合对方声称的拍摄/转账时间核对是否吻合。',
    })
  }

  if (tracks.length && !tracks.includes('音频轨')) {
    findings.push({
      category: '音视频轨道',
      state: 'info',
      title: '该视频不包含音频轨（纯画面）',
      detail: '纯画面视频常见于手机静音录屏、动图转 MP4 或早期无声 AI 生成视频；若对方声称是现场实拍却完全无音轨，值得多留心。',
    })
  }

  return {
    meta: {
      container: isMp4 ? (brand === 'qt' ? 'MOV / QuickTime' : 'MP4') : isWebm ? 'WebM' : '视频',
      brand: brand || '未知',
      durationSec: videoDims.duration || containerDuration,
      width: videoDims.width,
      height: videoDims.height,
      creationTime,
      modificationTime,
      encoders,
      tracks,
    },
    findings,
  }
}

// 从浏览器 <video> 等距抽取 6 帧关键帧用于胶片条展示与单帧像素取证
export async function extractVideoFrames(video: HTMLVideoElement, count = 6): Promise<VideoFrame[]> {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
  const width = video.videoWidth
  const height = video.videoHeight
  if (!width || !height) return []

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return []

  const timestamps = duration > 0.4
    ? Array.from({ length: count }, (_, i) => Number((duration * (0.06 + (0.88 * i) / Math.max(1, count - 1))).toFixed(2)))
    : [0]

  const frames: VideoFrame[] = []
  const prevTime = video.currentTime

  for (const t of timestamps) {
    await new Promise<void>(resolve => {
      let done = false
      const finish = () => { if (!done) { done = true; video.removeEventListener('seeked', finish); resolve() } }
      video.addEventListener('seeked', finish, { once: true })
      setTimeout(finish, 1200)
      try { video.currentTime = Math.min(t, Math.max(0, duration - 0.05)) } catch { finish() }
    })
    ctx.drawImage(video, 0, 0, width, height)
    frames.push({
      timeSec: t,
      label: formatDuration(t),
      dataUrl: canvas.toDataURL('image/jpeg', 0.92),
      width,
      height,
    })
  }
  try { video.currentTime = prevTime } catch { /* ignore */ }
  return frames
}

export function captureCurrentVideoFrame(video: HTMLVideoElement): VideoFrame | null {
  if (!video.videoWidth || !video.videoHeight) return null
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
  return {
    timeSec: video.currentTime,
    label: `当前帧 ${formatDuration(video.currentTime)}`,
    dataUrl: canvas.toDataURL('image/jpeg', 0.92),
    width: canvas.width,
    height: canvas.height,
  }
}


// ============================================================================
// 二、PDF 电子凭证真实性核查（Info字典 + XMP + %%EOF修订次数 + 编辑工具 + 脚本/外链/贴图）
// ============================================================================

export interface PdfMeta {
  version: string
  pages: number
  revisions: number
  creator: string
  producer: string
  author: string
  title: string
  creationDate: string | null
  modDate: string | null
  hasSignature: boolean
  fontCount: number
  imageCount: number
  urls: string[]
}

export interface PdfReport {
  meta: PdfMeta
  findings: ForensicFinding[]
}

const PDF_SUSPICIOUS_EDITORS: [RegExp, string][] = [
  [/Adobe Photoshop|Photoshop/i, 'Adobe Photoshop（图片修图软件）'],
  [/Adobe Illustrator/i, 'Adobe Illustrator（矢量制图软件）'],
  [/Canva/i, 'Canva（在线海报/制图工具）'],
  [/iLovePDF|Smallpdf|Sejda|PDFescape|PDF24|Soda\s*PDF|LightPDF|PDFelement|Wondershare/i, '在线/第三方 PDF 编辑器'],
  [/WPS|Kingsoft/i, 'WPS Office'],
  [/Microsoft.*Word|Word/i, 'Microsoft Word'],
  [/LibreOffice|OpenOffice/i, 'LibreOffice'],
  [/Acrobat\s*Pro|Foxit\s*Phantom|Nitro\s*PDF/i, 'PDF 专业编辑软件'],
  [/PyMuPDF|fitz|ReportLab|FPDF|pdf-lib/i, '脚本/程序临时生成 PDF'],
]

function decodePdfString(raw: string): string {
  const s = raw.trim()
  // Hex string <FEFF...> or <...>
  if (s.startsWith('<') && s.endsWith('>')) {
    const hex = s.slice(1, -1).replace(/\s+/g, '')
    if (hex.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(hex)) {
      const bytes = new Uint8Array(hex.length / 2)
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
      if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(bytes.subarray(2)).replace(/\0/g, '').trim()
      }
      return new TextDecoder('utf-8').decode(bytes).replace(/\0/g, '').trim()
    }
  }
  // Literal string (...)
  const inner = s.startsWith('(') && s.endsWith(')') ? s.slice(1, -1) : s
  // Check UTF-16BE BOM (\xfe\xff)
  if (inner.length >= 2 && inner.charCodeAt(0) === 0xfe && inner.charCodeAt(1) === 0xff) {
    const bytes = new Uint8Array(inner.length - 2)
    for (let i = 2; i < inner.length; i++) bytes[i - 2] = inner.charCodeAt(i) & 0xff
    return new TextDecoder('utf-16be').decode(bytes).replace(/\0/g, '').trim()
  }
  return inner
    .replace(/\\([()\\])/g, '$1')
    .replace(/\\n/g, ' ')
    .replace(/\\r/g, '')
    .trim()
}

function parsePdfDate(raw: string): { display: string; ms: number | null } | null {
  const clean = decodePdfString(raw)
  const m = clean.match(/D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/)
  if (!m) {
    // ISO date inside XMP (e.g. 2026-12-15T10:28:14+08:00)
    const iso = clean.match(/(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/)
    if (!iso) return null
    const ms = Date.parse(clean)
    return { display: `${iso[1]} ${iso[2]}`, ms: Number.isFinite(ms) ? ms : null }
  }
  const [yr, mo = '01', da = '01', hr = '00', mi = '00', se = '00'] = m.slice(1)
  const display = `${yr}-${mo}-${da} ${hr}:${mi}:${se}`
  const ms = Date.parse(`${yr}-${mo}-${da}T${hr}:${mi}:${se}Z`)
  return { display, ms: Number.isFinite(ms) ? ms : null }
}

function extractPdfDictField(latin: string, key: string): string {
  // Match the LAST occurrence (later incremental revisions override earlier metadata!)
  const re = new RegExp(`\\/${key}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9a-fA-F\\s]+>)`, 'g')
  let last = ''
  for (const match of latin.matchAll(re)) last = match[1]
  return last ? decodePdfString(last) : ''
}

function extractXmpTag(utf8: string, tag: string): string {
  const re = new RegExp(`<[^>]*:?${tag}[^>]*>([^<]{1,200})<\\/[^>]*:?${tag}>`, 'i')
  return utf8.match(re)?.[1]?.trim() || ''
}

export async function inspectPdfFile(file: File): Promise<PdfReport> {
  const MAX_PDF_READ = 16 * 1024 * 1024
  const bytes = await readSlice(file, 0, Math.min(file.size, MAX_PDF_READ))
  const latin = new TextDecoder('latin1').decode(bytes)
  const utf8 = new TextDecoder('utf-8').decode(bytes)

  const verMatch = latin.slice(0, 32).match(/%PDF-(\d+\.\d+)/)
  if (!verMatch) throw new Error('这不是有效的 PDF 文件（未找到 %PDF 文件头）。')

  const version = verMatch[1]
  const revisions = (latin.match(/%%EOF/g) || []).length
  const pages = Math.max(1, (latin.match(/\/Type\s*\/Page\b(?!s)/g) || []).length)
  const fontCount = (latin.match(/\/Type\s*\/Font\b/g) || []).length
  const imageCount = (latin.match(/\/Subtype\s*\/Image\b/g) || []).length
  const hasSignature = /\/Type\s*\/Sig\b|\/ByteRange\s*\[/.test(latin)
  const hasJs = /\/JavaScript\b|\/JS\s*[(\[<]/.test(latin)
  const hasAutoAction = /\/OpenAction\b|\/Launch\b/.test(latin)

  const creator = extractPdfDictField(latin, 'Creator') || extractXmpTag(utf8, 'CreatorTool')
  const producer = extractPdfDictField(latin, 'Producer') || extractXmpTag(utf8, 'Producer')
  const author = extractPdfDictField(latin, 'Author')
  const title = extractPdfDictField(latin, 'Title')
  const rawCreate = extractPdfDictField(latin, 'CreationDate') || extractXmpTag(utf8, 'CreateDate')
  const rawMod = extractPdfDictField(latin, 'ModDate') || extractXmpTag(utf8, 'ModifyDate')
  const created = rawCreate ? parsePdfDate(rawCreate) : null
  const modified = rawMod ? parsePdfDate(rawMod) : null

  const urls = [...new Set(
    [...latin.matchAll(/\/URI\s*\((https?:\/\/[^)\s]{4,240})\)/gi)].map(m => m[1])
  )].slice(0, 8)

  const findings: ForensicFinding[] = []

  // 1. GB 45438-2025 国标 AIGC 标识与 C2PA
  const aigc = findAigcLabel(utf8)
  if (aigc) {
    const meaning = AIGC_LABELS[String(aigc.Label)] ?? `标识值为 ${aigc.Label}`
    findings.push({
      category: 'AI 隐式标识',
      state: 'warn',
      title: 'PDF 元数据带有国家标准 AI 生成标识',
      detail: `文档内检测到 GB 45438-2025 隐式标识：${meaning}。说明该文档由 AI 工具生成或合成。`,
      location: 'PDF /Metadata XMP 或 /AIGC 字典字段',
      raw: `AIGC = ${JSON.stringify(aigc)}`,
    })
  }
  if (/c2pa/i.test(utf8)) {
    const maker = utf8.match(C2PA_AI_MAKERS)
    findings.push({
      category: '内容凭证（C2PA）',
      state: maker ? 'warn' : 'info',
      title: maker ? `C2PA 凭证显示由 AI 工具生成（${maker[0]}）` : '文档带有 C2PA 内容凭证',
      detail: maker ? `文档元数据包含 C2PA 凭证并指向「${maker[0]}」。` : '文档带有 C2PA 国际来源凭证。',
      location: 'PDF /Metadata XMP 流',
    })
  }

  // 2. 生成/修改软件溯源（/Creator & /Producer）
  const toolText = `${creator} ${producer}`.trim()
  const editorHits = [...new Set(PDF_SUSPICIOUS_EDITORS.filter(([re]) => re.test(toolText)).map(([, name]) => name))]
  if (editorHits.length) {
    findings.push({
      category: '制作与编辑工具',
      state: 'warn',
      title: `由常见桌面/修图工具导出（${editorHits.join('、')}）`,
      detail: '正规银行电子回执、法院文书或政府红头文件通常由专用业务系统生成，若显示为 Photoshop、Word、WPS 或在线 PDF 编辑器制作，需高度警惕伪造。',
      location: 'PDF 尾部 /Info 文档信息字典',
      raw: `/Creator (${creator || '无'})  /Producer (${producer || '无'})`,
    })
  } else if (toolText) {
    findings.push({
      category: '制作与编辑工具',
      state: 'info',
      title: `文档生成引擎：${producer || creator}`,
      detail: '请核对是否与出具机构应有的系统一致。',
      location: 'PDF 尾部 /Info 文档信息字典',
      raw: `/Creator (${creator || '未写'})  /Producer (${producer || '未写'})`,
    })
  } else {
    findings.push({
      category: '制作与编辑工具',
      state: 'info',
      title: '未记录生成工具信息',
      detail: '文档未填写 Creator / Producer，可能被刻意清空或由精简工具导出。',
    })
  }

  // 3. 增量修订次数（%%EOF）与修改时间差
  if (revisions > 1) {
    findings.push({
      category: '二次修订痕迹',
      state: 'warn',
      title: `检测到 ${revisions} 次保存写入记录（存在增量修改）`,
      detail: `PDF 内部包含 ${revisions} 个 %%EOF 结束标记。银行或机构系统一次生成的电子回执通常只有 1 次写入；出现多次写入说明文档在生成后被打开修改并二次保存过（常见于篡改金额、姓名或公章）。`,
    })
  } else {
    findings.push({
      category: '二次修订痕迹',
      state: 'ok',
      title: '单次写入生成，未见增量修订标记',
      detail: '文档仅包含 1 个 %%EOF 结束标记（注意：整份重新另存或打印为新 PDF 会重置该计数）。',
    })
  }

  if (created && modified && created.display !== modified.display) {
    const gapSec = created.ms && modified.ms ? Math.round((modified.ms - created.ms) / 1000) : null
    if (gapSec === null || Math.abs(gapSec) > 60) {
      findings.push({
        category: '文档时间戳',
        state: 'warn',
        title: '修改时间晚于创建时间',
        detail: `创建时间：${created.display}；最后修改时间：${modified.display}。电子回执或正式公文在出具后通常不应再被修改。`,
      })
    }
  } else if (created) {
    findings.push({
      category: '文档时间戳',
      state: 'ok',
      title: `文档创建时间：${created.display}`,
      detail: '创建时间与修改时间一致（或未记录修改时间），可对照转账/发文时间核对。',
    })
  }

  // 4. 贴图伪造 / 危险脚本 / 外链 / 数字签名
  if (fontCount === 0 && imageCount > 0) {
    findings.push({
      category: '版式与贴图结构',
      state: 'warn',
      title: '文档内无文字字体，疑似纯图片拼接而成',
      detail: `共检测到 ${imageCount} 个嵌入图像对象、0 个字体对象。正规银行电子回执多为可选中文字的矢量 PDF；把 P 好的图片直接转成 PDF 是伪造回执和假红头文件的常见手法。`,
    })
  }

  if (hasJs || hasAutoAction) {
    findings.push({
      category: '主动脚本与动作',
      state: 'warn',
      title: '包含脚本或自动执行动作标记',
      detail: `检测到 ${[hasJs ? '/JavaScript' : '', hasAutoAction ? '/OpenAction 或 /Launch' : ''].filter(Boolean).join('、')}。普通电子回执或合同不应含可执行脚本，请勿随意在本地打开。`,
    })
  }

  if (urls.length) {
    findings.push({
      category: '文档内嵌链接',
      state: 'info',
      title: `检测到 ${urls.length} 条外链（已隔离，未访问）`,
      detail: `文档内含外部链接：${urls.slice(0, 3).join(' 、 ')}。如声称是官方核验链接，请先用「二维码与链接预览」核对真实主机名。`,
    })
  }

  findings.push(hasSignature
    ? { category: '电子签章结构', state: 'ok', title: '包含 PDF 数字签名结构（/Sig）', detail: '文档带有电子签章字段。本机静态检查不验证 CA 证书链真伪，最终请在官方阅读器或银行官网查验签章有效性。' }
    : { category: '电子签章结构', state: 'info', title: '未检测到 PDF 数字签名结构', detail: '文档不包含加密数字签名（/Sig）。多数正规银行官方电子回执自带防篡改电子签章，无签章的电子回执务必登录官方 App 查账。' })

  return {
    meta: {
      version,
      pages,
      revisions,
      creator,
      producer,
      author,
      title,
      creationDate: created?.display || null,
      modDate: modified?.display || null,
      hasSignature,
      fontCount,
      imageCount,
      urls,
    },
    findings,
  }
}
