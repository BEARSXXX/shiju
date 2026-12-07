// 官方渠道核验：号码规则、官方号码表、常被诈骗利用的软件表。界面在 ChannelCheck.vue。
// 号码表只收各机构长期公开的全国统一服务号，最终以机构官网或官方 App 为准。
// 号码规则不依赖号码表：不管对方自称是谁，先从号码本身的格式看出问题。

export type Level = '高' | '中' | '低'

export interface Contact {
  name: string
  number: string
  aliases: string[]   // 用户可能输入的简称，用来匹配“对方自称”
}

export const contacts: Contact[] = [
  { name: '中国工商银行', number: '95588', aliases: ['工商银行', '工行'] },
  { name: '中国建设银行', number: '95533', aliases: ['建设银行', '建行'] },
  { name: '中国农业银行', number: '95599', aliases: ['农业银行', '农行'] },
  { name: '中国银行', number: '95566', aliases: ['中国银行', '中行'] },
  { name: '交通银行', number: '95559', aliases: ['交通银行', '交行'] },
  { name: '招商银行', number: '95555', aliases: ['招商银行', '招行'] },
  { name: '中国邮政储蓄银行', number: '95580', aliases: ['邮储', '邮政储蓄'] },
  { name: '浦发银行', number: '95528', aliases: ['浦发'] },
  { name: '民生银行', number: '95568', aliases: ['民生银行'] },
  { name: '兴业银行', number: '95561', aliases: ['兴业'] },
  { name: '中信银行', number: '95558', aliases: ['中信银行'] },
  { name: '光大银行', number: '95595', aliases: ['光大'] },
  { name: '华夏银行', number: '95577', aliases: ['华夏银行'] },
  { name: '平安银行 / 中国平安', number: '95511', aliases: ['平安'] },
  { name: '中国人寿', number: '95519', aliases: ['人寿'] },
  { name: '中国人保', number: '95518', aliases: ['人保'] },
  { name: '支付宝', number: '95188', aliases: ['支付宝', '蚂蚁', '花呗', '借呗'] },
  { name: '微信支付', number: '95017', aliases: ['微信', '财付通'] },
  { name: '中国银联 / 云闪付', number: '95516', aliases: ['银联', '云闪付'] },
  { name: '京东', number: '950618', aliases: ['京东'] },
  { name: '顺丰速运', number: '95338', aliases: ['顺丰'] },
  { name: '中通快递', number: '95311', aliases: ['中通'] },
  { name: '圆通速递', number: '95554', aliases: ['圆通'] },
  { name: '韵达快递', number: '95546', aliases: ['韵达'] },
  { name: '申通快递', number: '95543', aliases: ['申通'] },
  { name: '中国邮政 EMS', number: '11183', aliases: ['ems', '邮政快递'] },
  { name: '中国移动', number: '10086', aliases: ['移动'] },
  { name: '中国联通', number: '10010', aliases: ['联通'] },
  { name: '中国电信', number: '10000', aliases: ['电信'] },
  { name: '国家反诈中心预警劝阻专线', number: '96110', aliases: ['反诈', '96110'] },
  { name: '工信部反诈预警短信', number: '12381', aliases: ['12381'] },
  { name: '国家医保服务热线', number: '12393', aliases: ['医保'] },
  { name: '市场监管投诉举报', number: '12315', aliases: ['12315', '市场监管'] },
  { name: '铁路 12306', number: '12306', aliases: ['12306', '铁路'] }
]

export interface Finding {
  level: Level | '官方'
  title: string
  detail: string
  advice: string
}

function clean(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s/g, '')
}

// 从“对方自称”里找出是哪家机构
export function findContact(claimed: string): Contact | null {
  const q = clean(claimed)
  if (!q) return null
  return contacts.find(c => c.aliases.some(a => q.includes(clean(a)))) ?? null
}

// 号码规则：按顺序判断，先命中的先返回
export function checkNumber(input: string, claimed: string): Finding | null {
  const raw = input.replace(/[\s\-()（）]/g, '')
  if (!raw) return null
  const digits = raw.replace(/^(?:\+86|0086)/, '').replace(/\D/g, '')
  const claimedContact = findContact(claimed)

  // 1. 境外号码：+ 或 00 开头，但不是 +86 / 0086
  if (/^(?:\+|00)/.test(raw) && !/^(?:\+86|0086)/.test(raw)) {
    return {
      level: '高', title: '境外号码',
      detail: `这是从境外打来的号码。国内银行、平台、快递和公检法的客服都不会用境外号码联系你${claimed ? `，自称「${claimed}」却用境外号码，基本可以判断是冒充` : ''}。`,
      advice: '直接挂断，不要回拨。很多手机可以开启“拦截境外来电”。'
    }
  }

  const exact = contacts.find(c => c.number === digits)
  // 2. 自称某机构，但号码是另一家的（或根本不是它的）
  if (claimedContact && exact && exact !== claimedContact) {
    return {
      level: '高', title: `号码不属于${claimedContact.name}`,
      detail: `这个号码是${exact.name}的官方号码，而${claimedContact.name}的官方号码是 ${claimedContact.number}。身份和号码对不上。`,
      advice: `需要联系${claimedContact.name}时，自己拨 ${claimedContact.number}，或从官方 App 里找客服。`
    }
  }
  // 3. 完全一致：号码是真的官方号码，但来电显示可以伪造
  if (exact) {
    return {
      level: '官方', title: `官方号码：${exact.name}`,
      detail: `这是${exact.name}公开的官方服务号码。不过来电显示可以伪造，号码对得上不代表这通电话就是真的。`,
      advice: `稳妥的做法：先挂断，再自己拨 ${exact.number} 回去核实。官方客服不会让你转账到“安全账户”，也不会索要验证码。`
    }
  }
  // 4. 虚拟运营商号段：实名管理较松，诈骗使用比例高（手机号要先于“藏着官方号码”判断，免得 138 1008 6123 被当成冒充 10086）
  if (/^1(?:70|71|62|65|67)\d{8}$/.test(digits)) {
    return {
      level: '高', title: '虚拟运营商号段',
      detail: '170、171、162、165、167 开头的是虚拟运营商号段，开卡和转手都比较容易，诈骗电话使用的比例很高。正规机构的客服不会用这类号码。',
      advice: '自称客服、警察或熟人用这类号码联系你时，先挂断，再用你原来存的联系方式核实。'
    }
  }
  // 5. 普通手机号自称官方
  if (/^1[3-9]\d{9}$/.test(digits)) {
    return {
      level: claimed ? '高' : '中', title: '个人手机号',
      detail: `这是一个普通手机号。银行、支付平台、快递公司的客服不会用个人手机号联系你${claimed ? `，自称「${claimed}」却用手机号，要格外小心` : ''}。`,
      advice: '需要办业务的话，从机构官网、官方 App 或银行卡背面找客服号码，自己打过去。'
    }
  }
  // 6. 号码里藏着官方号码，但前后多了数字：让号码看起来眼熟
  const inside = contacts.find(c => digits.includes(c.number))
  if (inside) {
    return {
      level: '高', title: `形似${inside.name}，但多了别的数字`,
      detail: `官方号码是 ${inside.number}，这个号码在它前后加了数字。诈骗电话常用这种办法让号码看起来眼熟。`,
      advice: `不要回拨这个号码。需要联系${inside.name}时，直接拨 ${inside.number}。`
    }
  }
  // 7. 106 开头：短信群发通道号，任何公司都能申请
  if (/^106\d{5,}$/.test(digits)) {
    return {
      level: '中', title: '短信群发通道号',
      detail: '106 开头的是企业短信通道号，任何公司都能申请，用来群发通知和广告。号码本身不能证明发送方是谁。',
      advice: '短信里的链接不要点，到对应的官方 App 里查同一件事。'
    }
  }
  // 8. 400 / 800：企业热线，任何企业都能申请
  if (/^[48]00\d{7}$/.test(digits)) {
    return {
      level: '中', title: '400 / 800 企业热线',
      detail: `400 和 800 是企业热线，任何企业都能申请，不能证明对方就是它自称的机构${claimedContact ? `。${claimedContact.name}的官方号码是 ${claimedContact.number}` : ''}。`,
      advice: '到机构官网或官方 App 里核对客服号码，自己打过去。'
    }
  }
  // 9. 95 / 96 开头的短号：形似全国服务号，但不在收录里
  if (/^9[56]\d{3,6}$/.test(digits)) {
    return {
      level: claimedContact ? '高' : '低', title: '形似全国服务号，但未收录',
      detail: `95、96 开头的是全国统一服务号段，这里没有收录这个号码${claimedContact ? `，而${claimedContact.name}的官方号码是 ${claimedContact.number}` : ''}。`,
      advice: '到对方自称的那家机构官网或官方 App 里核对号码。'
    }
  }
  // 10. 地方固话
  if (/^0\d{9,11}$/.test(digits)) {
    return {
      level: '中', title: '地方固定电话',
      detail: '这是一个地方座机号码。银行、平台的全国客服一般用 95 开头的统一号码，自称公检法的电话更要警惕：警方不会电话办案。',
      advice: '挂断后，自己查对应单位的官方电话打过去核实。'
    }
  }
  return {
    level: '中', title: '无法识别的号码格式',
    detail: '这个号码不符合常见的国内号码格式，可能是改号软件或网络电话打来的。',
    advice: '不要回拨，也不要按对方指引操作。'
  }
}

// 常被诈骗利用的软件：只按功能分类，同一个软件自己用没问题，被陌生人要求安装才危险
export type AppKind = '远程控制' | '屏幕共享' | '转移聊天' | '官方反诈'

const apps: { name: string, kind: AppKind, aliases: string[] }[] = [
  { name: '向日葵远程控制', kind: '远程控制', aliases: ['向日葵', 'sunlogin'] },
  { name: 'ToDesk', kind: '远程控制', aliases: ['todesk'] },
  { name: 'TeamViewer', kind: '远程控制', aliases: ['teamviewer'] },
  { name: 'AnyDesk', kind: '远程控制', aliases: ['anydesk'] },
  { name: 'RustDesk', kind: '远程控制', aliases: ['rustdesk'] },
  { name: 'QQ 远程协助', kind: '远程控制', aliases: ['qq远程', '远程协助'] },
  { name: 'Windows 快速助手', kind: '远程控制', aliases: ['快速助手', 'quickassist'] },
  { name: 'Chrome 远程桌面', kind: '远程控制', aliases: ['chrome远程', '远程桌面'] },
  { name: '腾讯会议', kind: '屏幕共享', aliases: ['腾讯会议', 'voov'] },
  { name: '钉钉', kind: '屏幕共享', aliases: ['钉钉', 'dingtalk'] },
  { name: '飞书', kind: '屏幕共享', aliases: ['飞书', 'lark', 'feishu'] },
  { name: 'Zoom', kind: '屏幕共享', aliases: ['zoom'] },
  { name: '华为云会议', kind: '屏幕共享', aliases: ['华为云会议', 'welink'] },
  { name: 'Telegram（电报）', kind: '转移聊天', aliases: ['telegram', '电报', '纸飞机'] },
  { name: '蝙蝠聊天', kind: '转移聊天', aliases: ['蝙蝠'] },
  { name: 'Potato Chat（土豆）', kind: '转移聊天', aliases: ['potato', '土豆聊天'] },
  { name: 'WhatsApp', kind: '转移聊天', aliases: ['whatsapp'] },
  { name: 'LINE', kind: '转移聊天', aliases: ['line'] },
  { name: '国家反诈中心', kind: '官方反诈', aliases: ['国家反诈', '反诈中心'] }
]

const appNotes: Record<AppKind, Finding> = {
  '远程控制': {
    level: '高', title: '',
    detail: '装上并把识别码、验证码告诉对方后，对方能直接操作你的手机或电脑：打开支付软件、看验证码、替你转账。',
    advice: '自称客服、警察、贷款或退款人员让你装的，立刻停止。已经装了就断网、卸载，再用另一台设备修改支付密码。'
  },
  '屏幕共享': {
    level: '高', title: '',
    detail: '这本身是正常的会议软件。但开启屏幕共享后，你屏幕上的银行卡号、余额、短信验证码，对方都能实时看到。',
    advice: '正规客服、警察不会要求你进会议、开屏幕共享来处理业务。已经共享了就马上结束，并修改相关密码。'
  },
  '转移聊天': {
    level: '高', title: '',
    detail: '这类软件本身不违法，但聊天记录难以追查。骗子常以“更安全”“内部渠道”为由，把人从原平台拉到这里继续骗。',
    advice: '原平台认识的人突然要求换到这类软件聊天，尤其谈到投资、兼职、转账时，基本可以判断是诈骗。'
  },
  '官方反诈': {
    level: '官方', title: '',
    detail: '这是公安部推出的官方反诈应用，可以举报可疑号码、网址，也会对诈骗来电做预警。',
    advice: '请从手机自带的应用商店下载，不要点陌生人发来的下载链接或二维码。'
  }
}

// 在一整段消息里找提到了哪些软件（给消息疑点检查跳转用）
// 英文名要求前后不是字母或数字，免得 online 里的 line 被当成 LINE
export function mentionedApps(text: string): { name: string, kind: AppKind }[] {
  const q = text.normalize('NFKC').toLowerCase()
  return apps.filter(app => app.aliases.some(a =>
    /^[a-z]+$/.test(a) ? new RegExp(`(?<![a-z0-9])${a}(?![a-z0-9])`).test(q) : q.includes(a)
  ))
}

export function checkApp(input: string): Finding[] {
  const q = clean(input)
  if (!q) return []
  const exact = apps.filter(app => clean(app.name) === q || app.aliases.includes(q))
  const found = exact.length || !/^\p{Script=Han}{2,}$/u.test(q)
    ? exact
    : apps.filter(app => clean(app.name).includes(q) || app.aliases.some(alias => alias.includes(q)))
  if (!found.length) {
    return [{
      level: '中', title: '没有收录这个软件',
      detail: '查不到不代表它安全。如果是刚认识的人、自称客服或警察的人让你装，并且装完要你开权限、共享屏幕或转账，就先别装。',
      advice: '真要安装软件，只从手机自带的应用商店下载，不要点对方发来的链接或二维码。'
    }]
  }
  return found.map(app => ({ ...appNotes[app.kind], title: `${app.name}（${app.kind}）` }))
}
