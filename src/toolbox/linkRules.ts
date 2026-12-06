// 二维码与链接预览的本地提示：判断内容是什么类型，链接本身有哪些可疑之处。不联网。

export type Level = '高' | '中' | '低' | '官方'

export interface Hint {
  level: Level
  title: string
  detail: string
}

export interface ContentKind {
  label: string       // 显示给用户的类型名称
  url: URL | null     // 是网页链接时解析好的地址
}

// 收款码：扫了是你付钱给对方，不是对方给你钱
const PAYMENT = [
  /^https?:\/\/qr\.alipay\.com\//i,
  /^wxp:\/\//i,
  /^https?:\/\/wx\.tenpay\.com\/f2f/i,
  /^https?:\/\/payapp\.weixin\.qq\.com\//i,
]

export function isPaymentCode(text: string) {
  return PAYMENT.some(pattern => pattern.test(text.trim()))
}

// 把内容解析成网页地址；没写协议的“example.com/xx”也当成网址
export function parseUrl(text: string): URL | null {
  const value = text.trim()
  const explicit = /^[a-z][a-z0-9+.-]*:/i.test(value)
  const bareDomain = /^(?:[\w-]+\.)+[a-z]{2,}(?:[/:?#]|$)/i.test(value)
  if (!explicit && !bareDomain) return null
  try {
    const url = new URL(explicit ? value : 'https://' + value)
    return ['http:', 'https:'].includes(url.protocol) ? url : null
  } catch {
    return null
  }
}

export function classify(text: string): ContentKind {
  const value = text.trim()
  if (isPaymentCode(value)) return { label: '收款码', url: parseUrl(value) }
  const url = parseUrl(value)
  if (url) return { label: '网页链接', url }
  if (/^WIFI:/i.test(value)) return { label: 'Wi‑Fi 连接信息', url: null }
  if (/^(?:BEGIN:VCARD|MECARD:)/i.test(value)) return { label: '名片', url: null }
  if (/^tel:/i.test(value)) return { label: '拨打电话', url: null }
  if (/^(?:sms|smsto):/i.test(value)) return { label: '发送短信', url: null }
  if (/^mailto:/i.test(value)) return { label: '发送邮件', url: null }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return { label: '打开某个 App 的指令', url: null }
  return { label: '纯文本', url: null }
}

// 常见机构的官方主域名，以及仿冒时常用的品牌词
const OFFICIAL: { name: string, domains: string[], brands: string[] }[] = [
  { name: '中国工商银行', domains: ['icbc.com.cn'], brands: ['icbc'] },
  { name: '中国建设银行', domains: ['ccb.com'], brands: ['ccb'] },
  { name: '中国农业银行', domains: ['abchina.com'], brands: ['abchina'] },
  { name: '中国银行', domains: ['boc.cn', 'bankofchina.com'], brands: ['bankofchina'] },
  { name: '交通银行', domains: ['bankcomm.com'], brands: ['bankcomm'] },
  { name: '招商银行', domains: ['cmbchina.com'], brands: ['cmbchina'] },
  { name: '中国邮政储蓄银行', domains: ['psbc.com'], brands: ['psbc'] },
  { name: '支付宝', domains: ['alipay.com', 'alipay.cn'], brands: ['alipay'] },
  { name: '淘宝 / 天猫', domains: ['taobao.com', 'tmall.com'], brands: ['taobao', 'tmall'] },
  { name: '京东', domains: ['jd.com'], brands: ['jingdong'] },
  { name: '拼多多', domains: ['pinduoduo.com', 'yangkeduo.com'], brands: ['pinduoduo'] },
  { name: '腾讯 / 微信', domains: ['qq.com', 'tenpay.com', 'wechat.com'], brands: ['tenpay', 'wechat', 'weixin'] },
  { name: '中国银联', domains: ['unionpay.com', '95516.com'], brands: ['unionpay'] },
  { name: '中国移动', domains: ['10086.cn'], brands: ['10086'] },
  { name: '中国联通', domains: ['10010.com', 'chinaunicom.cn'], brands: ['chinaunicom', '10010'] },
  { name: '中国电信', domains: ['189.cn', 'chinatelecom.com.cn'], brands: ['chinatelecom'] },
  { name: '铁路 12306', domains: ['12306.cn'], brands: ['12306'] },
  { name: '顺丰速运', domains: ['sf-express.com'], brands: ['sfexpress'] },
  { name: '中国邮政 EMS', domains: ['ems.com.cn'], brands: [] },
]

const SHORTENERS = ['t.cn', 'dwz.cn', 'url.cn', 'suo.im', 'bit.ly', 'tinyurl.com', 'is.gd', 'j.mp', 'rb.gy', 'cutt.ly', 's.id', 'ow.ly']
const RARE_TLDS = ['top', 'xyz', 'vip', 'icu', 'buzz', 'shop', 'club', 'work', 'cc', 'tk', 'ml', 'ga', 'cf', 'gq', 'rest', 'cyou', 'sbs']
// 这些后缀由两段组成，取主域名时要多带一段
const TWO_PART_SUFFIXES = ['com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn', 'ac.cn', 'com.hk', 'com.tw', 'co.uk', 'com.sg']

// 主域名：去掉子域名后真正注册的那部分，例如 icbc.com.cn.verify.top → verify.top
export function mainDomain(host: string) {
  const labels = host.toLowerCase().replace(/\.$/, '').split('.')
  const lastTwo = labels.slice(-2).join('.')
  const take = TWO_PART_SUFFIXES.includes(lastTwo) ? 3 : 2
  return labels.slice(-take).join('.')
}

// 两个字符串之间最少改几个字符能变成另一个（编辑距离），用来找 a1ipay 这种只差一点的仿冒
function editDistance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const saved = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
      previous = saved
    }
  }
  return row[b.length]
}

export function linkHints(url: URL): Hint[] {
  const hints: Hint[] = []
  const host = url.hostname.toLowerCase()
  const main = mainDomain(host)

  if (url.username || url.password) {
    hints.push({ level: '高', title: '网址里藏着伪装文字', detail: `链接中 @ 前面的「${decodeURIComponent(url.username)}」不是网站地址，真正访问的是 ${host}。这是常见的伪装手法。` })
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.startsWith('[')) {
    hints.push({ level: '高', title: '直接使用 IP 地址', detail: '正规网站都有域名，直接用一串数字地址的链接很少见，常见于临时搭建的钓鱼网站。' })
  }
  if (host.split('.').some(label => label.startsWith('xn--'))) {
    hints.push({ level: '高', title: '域名含有特殊字符', detail: '这个域名用了国际化字符（xn-- 开头），可以做出和正规网站长得几乎一样的地址。' })
  }

  const official = OFFICIAL.find(org => org.domains.includes(main))
  if (official || host.endsWith('.gov.cn')) {
    hints.push({ level: '官方', title: official ? `${official.name}官方域名` : '政府网站域名', detail: `主域名 ${main} 属于${official ? official.name : '政府机关'}。不过仍要确认是谁、为什么把这个链接发给你。` })
  } else {
    const label = main.split('.')[0].replace(/-/g, '')
    const brandHit = OFFICIAL.find(org => org.brands.some(brand => host.replace(/-/g, '').includes(brand)))
    const lookalike = OFFICIAL.find(org => org.domains.some(domain => {
      const officialLabel = domain.split('.')[0]
      return officialLabel.length >= 5 && editDistance(label, officialLabel) === 1
    }))
    if (brandHit) {
      hints.push({ level: '高', title: `冒用「${brandHit.name}」的名字`, detail: `网址里出现了 ${brandHit.name} 的英文名，但主域名是 ${main}，不是它的官方域名 ${brandHit.domains.join('、')}。` })
    } else if (lookalike) {
      hints.push({ level: '高', title: `和${lookalike.name}官网只差一点`, detail: `主域名 ${main} 和官方的 ${lookalike.domains.join('、')} 只差一个字符，很可能是故意仿冒。` })
    }
  }

  if (SHORTENERS.includes(main) || SHORTENERS.includes(host)) {
    hints.push({ level: '中', title: '短链接', detail: '短链接把真实地址藏起来了。上面的预览已经代为展开，请看最终跳转到了哪里。' })
  }
  const tld = host.split('.').pop() ?? ''
  if (RARE_TLDS.includes(tld)) {
    hints.push({ level: '中', title: `少见的域名后缀 .${tld}`, detail: '这类后缀注册便宜、审核少，正规机构很少使用，钓鱼网站用得较多。' })
  }
  if (url.port && !['80', '443'].includes(url.port)) {
    hints.push({ level: '中', title: `使用了非常规端口 ${url.port}`, detail: '正规网站一般不需要在地址里写端口号。' })
  }
  if (url.protocol === 'http:') {
    hints.push({ level: '低', title: '没有使用 https 加密', detail: '在这种页面上输入的账号密码可能被中途截获。正规的登录和付款页面都会用 https。' })
  }
  return hints
}

// 内容级别的提示：收款码、跳转到了别的网站
export function contentHints(text: string, finalUrl: URL | null): Hint[] {
  const hints: Hint[] = []
  const kind = classify(text)
  if (isPaymentCode(text)) {
    hints.push({ level: '高', title: '这是收款码', detail: '扫这个码是你付钱给对方，不是对方给你退款或返钱。“扫码领退款”“扫码激活”这类说法都是骗局。' })
  }
  if (kind.url && finalUrl && mainDomain(kind.url.hostname) !== mainDomain(finalUrl.hostname)) {
    hints.push({ level: '中', title: '跳转到了另一个网站', detail: `链接写的是 ${kind.url.hostname}，访问后实际到达 ${finalUrl.hostname}。以最终到达的网站为准判断。` })
  }
  return hints
}
