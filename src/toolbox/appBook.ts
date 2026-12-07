// "对方让我装的 App 安全吗"：数据和判断逻辑放在这里，界面在 AppCheck.vue。
// 只按软件的功能分类，不评价软件本身好坏——同一个软件，自己用没问题，被陌生人要求安装才危险。

export type AppKind = '远程控制' | '屏幕共享' | '转移聊天' | '官方反诈'

export interface AppInfo {
  name: string
  kind: AppKind
  aliases: string[]   // 小写、无空格，用来匹配用户输入
}

export const apps: AppInfo[] = [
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
  { name: '小鱼易连', kind: '屏幕共享', aliases: ['小鱼易连'] },
  { name: 'Telegram（电报）', kind: '转移聊天', aliases: ['telegram', '电报', '纸飞机'] },
  { name: '蝙蝠聊天', kind: '转移聊天', aliases: ['蝙蝠'] },
  { name: 'Potato Chat（土豆）', kind: '转移聊天', aliases: ['potato', '土豆聊天'] },
  { name: 'WhatsApp', kind: '转移聊天', aliases: ['whatsapp'] },
  { name: 'LINE', kind: '转移聊天', aliases: ['line'] },
  { name: '国家反诈中心', kind: '官方反诈', aliases: ['国家反诈', '反诈中心'] }
]

// 每一类在"被陌生人要求安装"时意味着什么
export const kindNotes: Record<AppKind, { risk: 'high' | 'safe', what: string, advice: string }> = {
  '远程控制': {
    risk: 'high',
    what: '装上并把识别码、验证码告诉对方后，对方能直接操作你的手机或电脑：打开支付软件、看验证码、替你转账。',
    advice: '如果是自称客服、警察、贷款或退款人员让你装的，立刻停止。已经装了就断网、卸载，再用另一台设备修改支付密码。'
  },
  '屏幕共享': {
    risk: 'high',
    what: '这本身是正常的会议软件。但开启屏幕共享后，你屏幕上的银行卡号、余额、短信验证码，对方都能实时看到。',
    advice: '正规客服、警察不会要求你进会议、开屏幕共享来"处理业务"。已经共享了就马上结束共享，并修改相关密码。'
  },
  '转移聊天': {
    risk: 'high',
    what: '这类软件本身不违法，但聊天记录难以追查。骗子常以"更安全""内部渠道"为由，把人从原平台拉到这里继续骗。',
    advice: '如果对方换平台后提出投资、兼职或转账，先回到原来的平台核实身份和业务。'
  },
  '官方反诈': {
    risk: 'safe',
    what: '这是公安部推出的官方反诈应用，可以举报可疑号码、网址，也会对诈骗来电做预警。',
    advice: '请从手机自带的应用商店下载，不要点陌生人发来的下载链接或二维码。'
  }
}

function clean(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s/g, '')
}

// 在一整段消息里找提到了哪些软件（给消息疑点检查用）
// 英文名要求前后不是字母，免得 online 里的 line 被当成 LINE
export function mentionedApps(text: string): AppInfo[] {
  const q = text.normalize('NFKC').toLowerCase()
  return apps.filter(app => app.aliases.some(a =>
    /^[a-z]+$/.test(a) ? new RegExp(`(?<![a-z0-9])${a}(?![a-z0-9])`).test(q) : q.includes(a)
  ))
}

// 返回所有匹配到的软件；输入"会议"这种宽泛的词时可能匹配多个
export function checkApp(input: string): AppInfo[] {
  const q = clean(input)
  if (!q) return []
  const exact = apps.filter(app => clean(app.name) === q || app.aliases.includes(q))
  if (exact.length || !/^\p{Script=Han}{2,}$/u.test(q)) return exact

  return apps.filter(app =>
    clean(app.name).includes(q) || app.aliases.some(alias => alias.includes(q))
  )
}
