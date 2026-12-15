// 陌生文件本机内存隔离内容预览引擎（只读、不执行、不落盘）
// 支持：纯文本/脚本源码高亮危险命令、Word(.docx)正文提取、ZIP/APK 单条点击在线窥视、
// PDF 内嵌外链/脚本原文提取、图片安全像素重绘、二进制文件头 Hex + 可读字符串（Strings）透视。

import { unzipSync, strFromU8 } from 'fflate'
import { fileExtension, type FileInspection } from './fileRules'
import { inspectUrl } from './urlRules'

export interface DangerHit {
  pattern: string
  reason: string
}

export interface ZipEntryScan {
  name: string
  size: number
  isScript: boolean
  status: 'danger' | 'clean'
  dangerHits: DangerHit[]
  riskyUrls: string[]
  evidenceLines: string[]
}

export interface ZipDeepScan {
  scannedCount: number
  skippedBinaryCount: number
  encryptedCount: number
  entries: ZipEntryScan[]
}

export interface FileContentPreview {
  kind: 'text' | 'docx' | 'pdf' | 'image' | 'hex' | 'zip'
  title: string
  note: string
  text?: string
  truncated?: boolean
  dangerHits?: DangerHit[]
  pdfUris?: string[]
  pdfScripts?: string[]
  hexDump?: string
  strings?: string[]
  imageDataUrl?: string
  canInspectZip?: boolean
  zipScan?: ZipDeepScan
}

const TEXT_LIKE_EXTS = new Set([
  'txt', 'csv', 'json', 'xml', 'md', 'log', 'ini', 'cfg', 'yaml', 'yml', 'toml',
  'html', 'htm', 'svg', 'js', 'mjs', 'cjs', 'ts', 'css', 'bat', 'cmd', 'ps1', 'vbs', 'vbe', 'hta', 'sh', 'bash', 'py', 'reg', 'url',
])

const DANGER_PATTERNS: { re: RegExp; label: string; reason: string }[] = [
  { re: /\bpowershell(?:\.exe)?\b/i, label: 'powershell', reason: '调用 PowerShell 执行系统命令' },
  { re: /\b(?:invoke-webrequest|invoke-expression|iex|iwr|downloadstring)\b/i, label: '远程下载执行', reason: '常见于从远端拉取并运行恶意载荷' },
  { re: /\b(?:curl|wget|certutil|bitsadmin|mshta|regsvr32|rundll32)\b/i, label: '下载/系统调用工具', reason: '常被脚本用于静默下载程序或绕过拦截' },
  { re: /\b(?:cmd\s*\/c|wscript|cscript|start\s+\/b)\b/i, label: '命令行隐蔽启动', reason: '试图在后台拉起其他命令或程序' },
  { re: /\b(?:reg\s+add|schtasks|net\s+user|icacls|del\s+\/[fq])\b/i, label: '修改系统/注册表', reason: '尝试修改开机自启、权限或删除文件' },
  { re: /\b(?:eval\s*\(|Function\s*\(|document\.cookie|window\.location|atob\s*\()\b/i, label: '高危网页脚本函数', reason: '动态执行代码、读取 Cookie 或强制跳转' },
  { re: /<script\b/i, label: '<script> 标签', reason: '网页内嵌可执行脚本（隔离区仅作纯文本展示，不运行）' },
]

const SCRIPT_EXTS = new Set(['bat', 'cmd', 'ps1', 'js', 'mjs', 'cjs', 'vbs', 'vbe', 'hta', 'sh', 'bash', 'py', 'reg', 'html', 'htm', 'svg'])

function extractRiskyUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s"'<>`()\[\]，。；！？]+/gi) ?? []
  const risky: string[] = []
  const seen = new Set<string>()
  for (const raw of matches) {
    const clean = raw.replace(/[.,;!?'"`)\]]+$/, '')
    if (seen.has(clean)) continue
    seen.add(clean)
    const parsed = inspectUrl(clean)
    if (parsed && (parsed.riskLevel === 'high' || parsed.spoofedOrg)) {
      risky.push(clean)
    }
  }
  return risky.slice(0, 6)
}

function findMatchingLines(text: string, hits: DangerHit[], riskyUrls: string[]): string[] {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const matched: string[] = []
  for (const ln of lines) {
    const hasCmd = DANGER_PATTERNS.some(p => p.re.test(ln))
    const hasUrl = riskyUrls.some(u => ln.includes(u))
    if (hasCmd || hasUrl) {
      matched.push(ln.slice(0, 160))
      if (matched.length >= 4) break
    }
  }
  return matched
}

const BINARY_CONTAINER_EXTS = new Set([
  'zip', 'rar', '7z', 'gz', 'tar', 'pdf', 'exe', 'dll', 'apk', 'msi', 'dmg', 'iso',
  'doc', 'docx', 'docm', 'xls', 'xlsx', 'xlsm', 'ppt', 'pptx', 'pptm',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'mp4', 'mov', 'mp3', 'wav',
])

async function scanZipInMemory(file: File, inspection: FileInspection): Promise<ZipDeepScan | undefined> {
  if (!inspection.zip || file.size > 24 * 1024 * 1024) return undefined
  const entries = inspection.zip.entries.filter(e => !e.directory)
  const encryptedCount = entries.filter(e => e.encrypted).length
  const candidates = entries
    .filter(e => !e.encrypted && e.size > 0 && e.size <= 512 * 1024)
    .slice(0, 24)
  if (!candidates.length) {
    return { scannedCount: 0, skippedBinaryCount: entries.length - encryptedCount, encryptedCount, entries: [] }
  }
  const allowNames = new Set(candidates.map(c => c.name))
  let unzipped: Record<string, Uint8Array> = {}
  try {
    const buf = new Uint8Array(await file.arrayBuffer())
    unzipped = unzipSync(buf, { filter: f => allowNames.has(f.name) && f.originalSize <= 512 * 1024 })
  } catch {
    return undefined
  }
  const scanned: ZipEntryScan[] = []
  let skippedBinaryCount = 0
  for (const meta of candidates) {
    const bytes = unzipped[meta.name]
    if (!bytes) continue
    const ext = fileExtension(meta.name)
    const isScript = SCRIPT_EXTS.has(ext)
    if (BINARY_CONTAINER_EXTS.has(ext) || (!TEXT_LIKE_EXTS.has(ext) && !looksLikeText(bytes))) {
      skippedBinaryCount++
      continue
    }
    const text = strFromU8(bytes.subarray(0, Math.min(bytes.length, 65536)))
    const dangerHits = scanDangerCommands(text)
    const riskyUrls = extractRiskyUrls(text)
    const hasDanger = dangerHits.length > 0 || riskyUrls.length > 0
    scanned.push({
      name: meta.name,
      size: meta.size,
      isScript,
      status: hasDanger ? 'danger' : 'clean',
      dangerHits,
      riskyUrls,
      evidenceLines: hasDanger ? findMatchingLines(text, dangerHits, riskyUrls) : [],
    })
  }
  // 命中实锤危险代码的排最前面
  scanned.sort((a, b) => (a.status === b.status ? 0 : a.status === 'danger' ? -1 : 1))
  return {
    scannedCount: scanned.length,
    skippedBinaryCount: skippedBinaryCount + Math.max(0, entries.length - encryptedCount - candidates.length),
    encryptedCount,
    entries: scanned,
  }
}

export function scanDangerCommands(text: string): DangerHit[] {
  const hits: DangerHit[] = []
  for (const p of DANGER_PATTERNS) {
    if (p.re.test(text)) hits.push({ pattern: p.label, reason: p.reason })
  }
  return hits
}

function formatHexDump(bytes: Uint8Array, limit = 256): string {
  const slice = bytes.subarray(0, Math.min(bytes.length, limit))
  const lines: string[] = []
  for (let off = 0; off < slice.length; off += 16) {
    const row = slice.subarray(off, Math.min(slice.length, off + 16))
    const hex = Array.from(row, b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')
    const ascii = Array.from(row, b => (b >= 32 && b <= 126) ? String.fromCharCode(b) : '.').join('')
    lines.push(`${off.toString(16).toUpperCase().padStart(4, '0')}  ${hex.padEnd(47, ' ')}  |${ascii}|`)
  }
  return lines.join('\n')
}

function extractAsciiStrings(bytes: Uint8Array, limit = 24): string[] {
  const text = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 65536)))
  const matches = text.match(/[ -~]{5,80}/g) ?? []
  const unique: string[] = []
  const seen = new Set<string>()
  for (const m of matches) {
    const clean = m.trim()
    if (clean.length < 5 || seen.has(clean)) continue
    seen.add(clean)
    unique.push(clean)
    if (unique.length >= limit) break
  }
  return unique
}

function looksLikeText(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.length, 4096))
  if (!sample.length) return false
  let suspicious = 0
  for (const b of sample) {
    if (b === 0) return false
    if (b < 9 || (b > 13 && b < 32)) suspicious++
  }
  return suspicious / sample.length < 0.08
}

function stripXmlToText(xml: string): string {
  return xml
    .replace(/<\/w:p>/gi, '\n')
    .replace(/<\/w:tr>/gi, '\n')
    .replace(/<\/w:tc>/gi, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

// 在浏览器内存安全提取文件内容，绝不执行任何脚本或调用外部程序
export async function buildFileContentPreview(file: File, inspection: FileInspection): Promise<FileContentPreview | null> {
  if (!file.size || file.size > 32 * 1024 * 1024) return null
  const formatId = inspection.format?.id ?? ''
  const ext = fileExtension(file.name)

  // 1. Word (.docx)：内存直接解出 word/document.xml，不启动 Office、不运行宏
  if (formatId === 'word') {
    try {
      const buf = new Uint8Array(await file.arrayBuffer())
      const unzipped = unzipSync(buf, { filter: f => f.name === 'word/document.xml' && f.originalSize <= 4 * 1024 * 1024 })
      const docXml = unzipped['word/document.xml']
      if (docXml) {
        const plain = stripXmlToText(strFromU8(docXml))
        return {
          kind: 'docx',
          title: 'Word 文档正文（纯文本隔离提取）',
          note: '直接从文档内部 XML 提取文字，未启动 Office、未加载宏或外部模板。',
          text: plain.slice(0, 12000) || '（文档正文为空或仅包含图片/表格）',
          truncated: plain.length > 12000,
        }
      }
    } catch { /* fallback below */ }
  }

  // 2. PDF：提取隐藏 /URI 外链清单与 /JavaScript 脚本片段，供隔离查看
  if (formatId === 'pdf') {
    const slice = new Uint8Array(await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer())
    const latin = new TextDecoder('latin1').decode(slice)
    const uris = Array.from(latin.matchAll(/\/URI\s*\(([^()]{3,300})\)/g), m => m[1].trim())
    const scripts = Array.from(latin.matchAll(/\/JS\s*\(([^()]{1,400})\)/g), m => m[1].trim())
    const textRuns = Array.from(latin.matchAll(/\(([ -~]{4,120})\)\s*Tj/g), m => m[1].trim()).slice(0, 40)
    return {
      kind: 'pdf',
      title: 'PDF 隔离透视（不执行脚本、不跳转链接）',
      note: '已静态提取文档内的隐藏外链与脚本代码；下方还可一键转成纯静态图片查看版面。',
      pdfUris: [...new Set(uris)].slice(0, 20),
      pdfScripts: [...new Set(scripts)].slice(0, 10),
      text: textRuns.join('\n'),
    }
  }

  // 3. 合法图片（PNG/JPG/WebP/GIF）：通过离屏 Canvas 重绘成干净像素预览，剥离尾部附加数据
  if (['png', 'jpg', 'webp', 'gif'].includes(formatId) && file.size <= 16 * 1024 * 1024) {
    try {
      const url = URL.createObjectURL(file)
      try {
        const img = new Image()
        img.src = url
        await img.decode()
        const maxSide = 720
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          return {
            kind: 'image',
            title: '图片像素重绘预览（已剥离元数据与附加字节）',
            note: `原始尺寸 ${img.naturalWidth} × ${img.naturalHeight}，此处展示的是重绘后的干净像素副本。`,
            imageDataUrl: canvas.toDataURL('image/png'),
          }
        }
      } finally {
        URL.revokeObjectURL(url)
      }
    } catch { /* fallback below */ }
  }

  // 4. ZIP / APK / Office 容器：自动在内存深扫文本/脚本条目给实锤，并支持点击单条查看源码
  if (inspection.zip) {
    const zipScan = await scanZipInMemory(file, inspection)
    const dangerCount = zipScan?.entries.filter(e => e.status === 'danger').length ?? 0
    return {
      kind: 'zip',
      title: formatId === 'apk'
        ? 'APK 安装包内部结构（可点选查看清单文本）'
        : dangerCount > 0
          ? `压缩包内容深扫：在 ${dangerCount} 个文件中检出实锤高危指令`
          : '压缩包内容深扫：可直接点选安全阅读包内文件',
      note: dangerCount > 0
        ? '已在浏览器内存读取包内脚本源码（未解压到硬盘、未运行），下方列出命中的危险命令原文。'
        : '已在浏览器内存扫描可读文本/脚本条目，点击下方任意文件名即可直接安全阅读，确认是否为需要的文件。',
      canInspectZip: true,
      zipScan,
    }
  }

  // 5. 纯文本 / 脚本 / HTML / BAT / JSON 等：只按纯文本显示 + 高亮可疑命令
  const headBytes = new Uint8Array(await file.slice(0, Math.min(file.size, 65536)).arrayBuffer())
  if (!formatId && (TEXT_LIKE_EXTS.has(ext) || looksLikeText(headBytes))) {
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(headBytes)
    const dangerHits = scanDangerCommands(decoded)
    return {
      kind: 'text',
      title: '纯文本 / 源码隔离预览（绝不渲染或执行）',
      note: '脚本、HTML 或批处理文件在这里只作为普通文本展示，任何代码都不会运行。',
      text: decoded.slice(0, 16000),
      truncated: file.size > 65536 || decoded.length > 16000,
      dangerHits,
    }
  }

  // 6. 可执行程序（PE/ELF）或未知二进制：Hex 文件头 + 可读字符串（Strings）
  return {
    kind: 'hex',
    title: '二进制文件头与可读字符串（绝不运行）',
    note: '只读取文件前部原始字节用于确认结构特征，不会执行任何程序指令。',
    hexDump: formatHexDump(headBytes, 256),
    strings: extractAsciiStrings(headBytes, 24),
  }
}

// 在浏览器内存里单独提取压缩包内某一个文本/脚本条目（最大 128 KB），不解压到硬盘
export async function previewZipEntryContent(file: File, entryName: string): Promise<{ text: string; dangerHits: DangerHit[]; isBinary: boolean; note: string }> {
  if (file.size > 24 * 1024 * 1024) {
    return { text: '', dangerHits: [], isBinary: true, note: '压缩包超过 24 MB，为保护内存暂不在线提取单条内容。' }
  }
  const buf = new Uint8Array(await file.arrayBuffer())
  const extracted = unzipSync(buf, {
    filter: f => f.name === entryName && f.originalSize <= 512 * 1024,
  })
  const entryBytes = extracted[entryName]
  if (!entryBytes) {
    return { text: '', dangerHits: [], isBinary: true, note: '该条目可能已加密、体积超过 512 KB 或无法直接解压读取。' }
  }
  if (!entryBytes.length) {
    return { text: '（空文件，0 字节）', dangerHits: [], isBinary: false, note: '该条目为空文件。' }
  }
  if (!looksLikeText(entryBytes)) {
    return {
      text: formatHexDump(entryBytes, 256),
      dangerHits: [],
      isBinary: true,
      note: '该条目为二进制数据（非纯文本），已展示前 256 字节十六进制头。',
    }
  }
  const text = strFromU8(entryBytes.subarray(0, Math.min(entryBytes.length, 65536)))
  return {
    text: text.slice(0, 12000),
    dangerHits: scanDangerCommands(text),
    isBinary: false,
    note: '已在浏览器内存单独解压读取为纯文本，未写入磁盘、未执行任何脚本。',
  }
}
