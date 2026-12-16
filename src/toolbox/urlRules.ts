import { checkSiteOrEmail, findContactBySite, type Contact } from './channelBook'

export interface UrlFeature { id: string; level?: 'high' | 'mid'; title: string; evidence: string; advice: string }
export interface QrPayloadKind {
  kind: 'web' | 'payment' | 'wifi' | 'action' | 'text'
  badge: string
  label: string
  summary: string
  risk: 'high' | 'mid' | 'ok'
}

const shortHosts = new Set([
  't.cn', 'dwz.cn', 'bit.ly', 'tinyurl.com', 't.co', 'is.gd', 'v.gd', 'u.nu', 'url.cn',
  'suo.im', 'reurl.cc', 'rb.gy', 'shorturl.at', 'mrw.so', 'v.douyin.com', 'c.tb.cn', '3.cn'
])
const riskyTlds = /\.(?:xyz|top|vip|icu|cc|loan|buzz|click|work|club|shop|site|online|win|tk|ml|ga|cf|pw|cyou|cfd|sbs)$/i
const dangerousDownload = /\.(?:apk|exe|msi|dmg|pkg|bat|cmd|ps1|vbs|scr|jar|ipa|mobileconfig|hta|lnk)$/i
const sensitiveKey = /pass(word|wd)?|pwd|token|secret|auth|session|cookie|code|otp|phone|mobile|tel|email|account|card|identity|id_?no|name|address|密码|验证码|手机|身份证|银行卡|姓名|地址/i

function mayBeSensitive(key: string, value: string) {
  return sensitiveKey.test(key) || /(?:\d[ -]?){7,}/.test(value) || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(value) || /^[\w+/=-]{24,}$/.test(value)
}

export interface InspectedUrl {
  web: boolean
  scheme: string
  host: string
  port: string
  path: string
  query: { key: string; value: string; sensitive: boolean }[]
  features: UrlFeature[]
  inferred: boolean
  fragment: boolean
  officialOrg: Contact | null
  spoofedOrg: Contact | null
  riskLevel: 'high' | 'mid' | 'ok'
}

// URL performs host parsing and canonicalization, including IPv4 alternate forms.
// Runs 100% locally in browser memory with zero network requests (true quarantine preview).
export function inspectUrl(raw: string): InspectedUrl | null {
  const text = raw.trim()
  const hostWithPort = /^(?:[^\s/:?#]+\.)+[^\s/:?#]+:\d+(?:[/?#]|$)/u.test(text)
  const explicit = /^[a-z][a-z0-9+.-]*:/i.test(text) && !hostWithPort
  const bare = /^(?:[^\s/:?#]+\.)+[^\s/:?#]+(?::\d+)?(?:[/?#]|$)/u.test(text) || /^\[[\da-f:]+\](?::\d+)?(?:[/?#]|$)/i.test(text)
  if (!explicit && !bare && !text.startsWith('//')) return null
  let url: URL
  try {
    url = new URL(explicit ? text : (text.startsWith('//') ? 'https:' : 'https://') + text)
  } catch {
    return null
  }
  const web = ['http:', 'https:'].includes(url.protocol)
  const query = Array.from(url.searchParams, ([key, value]) => ({
    key,
    value: mayBeSensitive(key, value) ? '已隐藏（可能包含敏感信息）' : value,
    sensitive: mayBeSensitive(key, value)
  }))
  const features: UrlFeature[] = []
  const add = (id: string, title: string, evidence: string, advice: string, level: 'high' | 'mid' = 'mid') =>
    features.push({ id, level, title, evidence, advice })

  if (url.protocol === 'http:') {
    add('http', '使用 HTTP 协议', '协议：http:', '连接未使用 HTTPS 加密；请通过独立官方入口核实，勿在此地址提交敏感信息。', 'mid')
  }
  if (url.username || url.password) {
    add('credentials', '包含用户信息', 'URL 的用户名或密码字段非空，具体内容已隐藏。@ 前面的文字不属于主机名。', '以实际主机名为准；这是经典钓鱼视觉伪装手法，切勿点开。', 'high')
  }
  const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) || url.hostname.startsWith('[')
  if (isIp) {
    add('ip', '使用 IP 地址', url.hostname, '正规银行、平台与政务机构不会用纯 IP 地址提供登录或理赔页，高度疑似临时搭建的钓鱼站。', 'high')
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (shortHosts.has(host)) {
    add('short', '常见短链接服务', host, '短链接隐藏了最终跳转去向；本工具不会访问它，请直接打开对应官方 App 核查同一件事。', 'high')
  }
  if (host.split('.').some(part => part.startsWith('xn--'))) {
    add('idn', '国际化域名编码', host, '编码域名可能利用形似字符仿冒知名官网；请逐字核对官方主域名。', 'high')
  }
  if (url.port) {
    add('port', '使用非默认端口', url.port, '非默认端口常见于临时架设的服务或涉诈下载页；请核实端口及用途。', 'mid')
  }
  if (!web) {
    add('scheme', '非 HTTP/HTTPS 协议', url.protocol, '可能是唤起本机应用、拨号或脚本指令；本工具已隔离不执行，请先核实来源。', /^(?:javascript|data|vbscript):$/i.test(url.protocol) ? 'high' : 'mid')
  }
  if (query.some(q => q.sensitive)) {
    add('sensitive', '查询参数可能包含敏感信息', '命中参数：' + query.filter(q => q.sensitive).map(q => q.key).join('、') + '（值已隐藏）', '分享前移除敏感参数；参数名和内容检测可能遗漏，请自行检查原始内容。', 'mid')
  }

  // 打通 260 家官方主域名库（仅对真实网页域名做高仿钓鱼检测与官方正牌对照）
  let officialOrg: Contact | null = null
  let spoofedOrg: Contact | null = null
  if (web && host && !isIp && !shortHosts.has(host)) {
    const channelRes = checkSiteOrEmail(host, '')
    const matched = findContactBySite(host)
    if (channelRes?.level === '官方' && matched) {
      officialOrg = matched
    } else if (channelRes?.level === '高' && channelRes.title.includes('仿冒') && matched) {
      spoofedOrg = matched
      add(
        'spoof',
        `疑似仿冒「${matched.name}」的钓鱼域名`,
        `${host}（真官网：${matched.domains[0]}）`,
        `真实主域名并非${matched.name}官方域名，绝对不要打开或填写验证码；请直接拨打 ${matched.number} 或打开官方 App。`,
        'high'
      )
    }
    if (!officialOrg && riskyTlds.test(host)) {
      add(
        'risky-tld',
        '使用高危非常规顶级后缀',
        host,
        '此类廉价/非常规后缀极少用于国内正规银行、平台与政务官网，常被批量用于诈骗网页。',
        'high'
      )
    }
    const cleanPath = decodeURIComponentSafe(url.pathname)
    if (dangerousDownload.test(cleanPath)) {
      const ext = cleanPath.slice(cleanPath.lastIndexOf('.')).toLowerCase()
      add(
        'download-path',
        `链接指向安装包或可执行程序（${ext}）`,
        cleanPath,
        '切勿扫码或点击陌生链接直接下载安装 App/程序（尤其是假冒“银联会议”“国家反诈”的 .apk/.exe），安装软件务必走手机自带应用商店。',
        'high'
      )
    }
  }

  const hasHigh = features.some(f => f.level === 'high')
  const riskLevel: 'high' | 'mid' | 'ok' = hasHigh ? 'high' : features.length ? 'mid' : 'ok'

  return {
    web,
    scheme: url.protocol,
    host: url.hostname,
    port: url.port || (url.protocol === 'https:' ? '443（默认）' : url.protocol === 'http:' ? '80（默认）' : '未指定'),
    path: web ? url.pathname : '非网页协议内容已折叠，请按需查看原始内容',
    query,
    features,
    inferred: !explicit,
    fragment: !!url.hash,
    officialOrg,
    spoofedOrg,
    riskLevel,
  }
}

function decodeURIComponentSafe(input: string): string {
  try { return decodeURIComponent(input) } catch { return input }
}

// 识别二维码里的非网页常见载体（收款码、Wi-Fi、通讯录、短信指令、纯文本）
export function classifyQrPayload(raw: string, parsed: InspectedUrl | null): QrPayloadKind {
  const text = raw.trim()
  if (/^wxp:\/\//i.test(text) || /^https?:\/\/qr\.alipay\.com\//i.test(text) || /^alipays?:\/\//i.test(text)) {
    return {
      kind: 'payment',
      badge: '收款 / 支付二维码',
      label: /^wxp:/i.test(text) ? '微信个人收款码' : '支付宝收款 / 唤起码',
      summary: '这是一个收款或支付跳转码。若对方以“扫码退款、扫码领补贴、扫码解冻”为由发来此码，基本是诱导你向外转账！',
      risk: 'high',
    }
  }
  if (/^WIFI:/i.test(text)) {
    const ssid = text.match(/S:([^;]+)/i)?.[1] || '未知热点'
    return {
      kind: 'wifi',
      badge: 'Wi-Fi 自动连网码',
      label: `无线网络配置：${ssid}`,
      summary: '扫描后会引导设备自动连接陌生 Wi-Fi 热点。陌生公共热点可能劫持流量，谨慎连接。',
      risk: 'mid',
    }
  }
  if (parsed?.web) {
    return {
      kind: 'web',
      badge: '网页链接（已隔离未访问）',
      label: parsed.host,
      summary: parsed.riskLevel === 'high'
        ? '已安全拦截并提取出真实主机名，命中高风险特征，请勿在浏览器或微信中打开。'
        : parsed.officialOrg
          ? `主域名匹配「${parsed.officialOrg.name}」官方范围，但仍建议手动从官方 App 进入，谨防页面内二级跳转。`
          : '页面未被访问、未加载任何脚本；请仔细核对下方真实主机名与特征。',
      risk: parsed.riskLevel,
    }
  }
  if (parsed) {
    return {
      kind: 'action',
      badge: '应用指令 / 特殊协议',
      label: parsed.scheme,
      summary: `该内容包含非网页协议（${parsed.scheme}），正常手机扫码可能直接唤起 App、拨号或执行指令，本工具已完全隔离。`,
      risk: parsed.riskLevel === 'high' ? 'high' : 'mid',
    }
  }
  return {
    kind: 'text',
    badge: '纯文本内容',
    label: '未包含可执行网址或指令',
    summary: '这是一段普通文本（如取件码、编号或文字说明），本工具仅做静态显示，不执行任何操作。',
    risk: 'ok',
  }
}
