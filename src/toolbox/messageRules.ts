// 消息疑点检查的本地规则：不联网、不调模型，只按写好的规则查原文。
// 分两层：
//   1. 话术（scripts）：整段消息像哪一类常见骗局。要同时出现几组关键词才算命中，避免一个词就误报。
//   2. 请求（requests）：消息里有没有具体的危险要求，比如索要验证码。逐句检查，并引用原句作依据。
// 每条规则都带风险等级，整段消息的等级取命中规则里最高的那个。

export type Level = '高' | '中' | '低'

export interface RuleMatch {
  title: string
  level: Level
  advice: string
  evidence: string[]
}

export interface MessageReport {
  level: Level | null      // 没有命中任何规则时为 null
  scripts: RuleMatch[]     // 命中的骗局话术，按等级从高到低
  requests: RuleMatch[]    // 命中的危险请求，按等级从高到低
}

interface Script {
  title: string
  level: Level
  // 每组至少命中一个，所有组都命中才算这类话术
  groups: RegExp[]
  advice: string
}

interface Request {
  title: string
  level: Level
  request: RegExp
  advice: string
  // 这条规则本身就是“不要……”的句式，不能按提醒语排除
  keepWarnings?: true
}

const scripts: Script[] = [
  {
    title: '冒充快递理赔', level: '高',
    groups: [/快递|包裹|物流|运单|快件/, /丢失|丢件|破损|理赔|赔付|赔偿|退款/],
    advice: '打开你下单的购物平台或快递公司官方 App，用运单号查询。快递理赔不需要添加私人客服，也不需要在陌生页面验证账户。'
  },
  {
    title: '冒充电商客服退款', level: '高',
    groups: [/客服|售后|店家|商家/, /退款|退货|双倍赔|三倍赔|质量问题|商品.{0,6}问题|订单.{0,6}异常/, /淘宝|京东|拼多多|抖音|网购|店铺|商品|订单/],
    advice: '退款只会原路退回，不需要你转账、开通借款额度或提供验证码。去购物平台的订单详情里核对售后记录。'
  },
  {
    title: '冒充公检法', level: '高',
    groups: [/公安|警官|民警|检察|法院|通缉|逮捕令|立案/, /涉嫌|洗钱|安全账户|资金核查|清查资金|配合调查|保密|冻结/],
    advice: '公检法不会通过电话、短信或社交软件办案，也没有“安全账户”。挂断后拨打 110 或自己去派出所核实。'
  },
  {
    title: '刷单返利', level: '高',
    groups: [/刷单|做任务|点赞|关注.{0,4}截图|兼职|躺赚/, /返利|返现|佣金|垫付|本金|提现/],
    advice: '刷单本身违法，先返小钱、再要你垫付大额是固定套路。不要继续垫钱，保留聊天记录。'
  },
  {
    title: '虚假投资理财', level: '高',
    groups: [/投资|理财|炒股|股票|基金|虚拟币|数字货币|USDT|期货|外汇|带单|导师|内幕/i, /高收益|稳赚|保本|翻倍|收益率|回报|稳定盈利|内部消息|不亏/],
    advice: '承诺保本、稳赚的投资都要警惕。只在持牌机构的官方渠道交易，不要下载对方发来的交易软件。'
  },
  {
    title: '网贷或征信骗局', level: '高',
    groups: [/贷款|网贷|借款|额度|征信|放款/, /解冻|刷流水|还款能力|保证金|手续费|修复征信|消除.{0,4}记录|注销/],
    advice: '正规贷款在放款前不收任何费用。征信只能由征信机构依法更正，不存在付费“修复”。'
  },
  {
    title: '注销账户或关闭服务', level: '高',
    groups: [/校园贷|学生账户|百万保障|会员|自动续费|分期账户/, /注销|关闭|取消|扣费|影响征信/],
    advice: '自己打开对应的官方 App 查看是否真的开通了这项服务。不要按对方指引转账或借款来“注销”。'
  },
  {
    title: '冒充熟人或领导', level: '高',
    groups: [/我是你|领导|老板|老同学|老朋友|换号|新号|这是我新/, /借|转账|急用|周转|打款|帮我付|垫一下/],
    advice: '先用你原来存的号码打电话或当面确认身份。不要只凭聊天头像和名字就转账。'
  },
  {
    title: '中奖或领奖', level: '中',
    groups: [/中奖|抽中|获奖|幸运用户|奖品|红包/, /手续费|税费|运费|领取|填写|兑换/],
    advice: '没参加过的活动不会中奖。要你先交钱才能领奖的，基本都是骗局。'
  },
  {
    title: '账户异常通知', level: '中',
    groups: [/账户异常|账号异常|冻结|风险账户|违规|即将停用|ETC|医保|社保/, /认证|验证|更新|解除|激活|登录|点击/],
    advice: '不要点短信里的链接，自己打开官方 App 或拨打官方客服电话查询账户状态。'
  }
]

const requests: Request[] = [
  {
    title: '索要验证码或密码', level: '高',
    request: /(?:发给|告诉|报给|提供|转发|发送|告知).{0,16}(?:验证码|密码)|(?:验证码|密码).{0,12}(?:发给|发送给|告诉|报给|发过来|报一下|发一下|发来|发我)/,
    advice: '回到你自己打开的应用，确认验证码对应哪项操作。验证码和支付密码只由本人使用。'
  },
  {
    title: '要求共享屏幕或远程控制', level: '高',
    request: /(?:请|需要|先|开启|打开|接受|同意|加入|点击|允许).{0,12}(?:共享屏幕|屏幕共享|远程控制|远程协助)|(?:共享屏幕|屏幕共享).{0,8}(?:打开|开启|发起)/,
    advice: '先退出共享邀请，从原服务的帮助中心核实是否真有这项业务。'
  },
  {
    title: '要求转到其他收款渠道', level: '高',
    request: /(?:转入|转到|转给|打到|汇入|汇到).{0,16}(?:个人账户|私人账户|指定账户|安全账户|朋友的卡)|(?:私下转账|绕开平台|银行卡对转|银行卡直接转)/,
    advice: '从原订单核对收款方与交易的关系。对方发来的截图只能说明对方展示了什么。'
  },
  {
    title: '办事前要求垫钱', level: '高',
    request: /(?:先|需|请|必须|要求).{0,12}(?:缴纳|支付|缴|交|垫付).{0,8}(?:保证金|解冻金|解冻费|认证金|手续费)|(?:转账验证|转账解冻)/,
    advice: '通过你原先使用的平台查询收费规则和收款对象，再决定是否办理。'
  },
  {
    title: '要求转账或借钱', level: '中',
    request: /(?:帮我|给我|请|先|马上|赶紧|尽快|立即).{0,6}(?:转账|打款|汇款|付款|转\s*\d)|借.{0,4}(?:钱|\d+)|急用钱/,
    advice: '转账前用你自己存的号码联系对方本人确认，或者回到原来的交易平台付款。'
  },
  {
    title: '索要身份证或银行卡信息', level: '高',
    request: /(?:提供|发|拍|上传|填写|告诉|报).{0,10}(?:身份证|银行卡号|卡号|卡片正反面|手持照|手持身份证)/,
    advice: '身份证和银行卡信息只在你自己打开的官方页面里填写，不要发给聊天对象。'
  },
  {
    title: '要求下载陌生应用', level: '中',
    request: /(?:下载|安装).{0,10}(?:App|APP|app|软件|应用|客户端|会议)|向日葵|ToDesk|Zoom/,
    advice: '只从手机自带的应用商店下载，并核对开发者名称。对方发来的安装包和下载链接都不要点。'
  },
  {
    title: '要求从消息入口操作', level: '中',
    request: /(?:点开|点击|登录|打开|扫描|扫一下|识别).{0,8}(?:链接|网址|二维码).{0,20}(?:认证|领奖|退费|理赔|退款|缴费|更新账户)|(?:页面|网页|链接|网址).{0,12}(?:办理|验证|认证|登录|填写)/,
    advice: '自己打开原有应用查找同一笔业务。也可以用工具箱预览链接写的是哪个域名。'
  },
  {
    title: '引导添加陌生联系方式', level: '中',
    request: /(?:添加|加一下|加个|加我|联系|私聊).{0,6}(?:客服|专员|微信|QQ|好友|企业微信|群)|(?:客服|专员).{0,4}(?:微信|QQ)/,
    advice: '正规机构的客服在官方 App 里就能找到，不会让你另加私人微信或 QQ。'
  },
  {
    title: '要求对身边人保密', level: '中',
    request: /(?:不要|别|不能|不许|不准).{0,4}(?:告诉|透露给|让).{0,6}(?:家人|家里|父母|老公|老婆|朋友|同事|银行|警察|民警)|(?:要求|注意|严格|绝对|必须).{0,2}保密/,
    advice: '要你瞒着家人和银行的事情，正好最该找人商量。先停下来，跟信任的人说一说。',
    keepWarnings: true
  },
  {
    title: '制造紧迫感', level: '低',
    request: /限时|今天之内|今日内|\d+\s*(?:小时|分钟)内|逾期|过期作废|否则.{0,10}(?:冻结|起诉|影响征信|注销|扣费|失效)/,
    advice: '催得越急越要放慢。真正的业务不会因为你多花十分钟核实就无法办理。'
  }
]

const LEVEL_ORDER: Record<Level, number> = { '高': 0, '中': 1, '低': 2 }

function byLevel(a: RuleMatch, b: RuleMatch) {
  return LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]
}

// 句子前面出现“不要提供”这类提醒语时，说明这句是在劝人别做，不算危险请求。
const WARNING = /(?:切勿|谨防|警惕|不会|无需|不需要|不要|禁止|勿|不能|请勿|别向)[^但却]{0,18}(?:提供|转发|告诉|发给|开启|共享|扫码|点击|转账|支付|缴纳|打开|告知|发送|添加|下载|安装|填写|上传)/

function splitClauses(input: string) {
  return input.split(/[。！？；，,;!?\n]+/u).map(value => value.trim()).filter(Boolean)
}

function matchScripts(clauses: string[]): RuleMatch[] {
  const whole = clauses.join('，')
  return scripts.flatMap(script => {
    if (!script.groups.every(group => group.test(whole))) return []
    // 依据：命中任意一组关键词的句子，最多列三句
    const evidence = clauses.filter(clause => script.groups.some(group => group.test(clause)))
    return [{ title: script.title, level: script.level, advice: script.advice, evidence: [...new Set(evidence)].slice(0, 3) }]
  })
}

function matchRequests(clauses: string[]): RuleMatch[] {
  return requests.flatMap(rule => {
    const evidence = clauses.filter(clause => {
      const match = rule.request.exec(clause)
      if (!match) return false
      // 只看命中位置之前的部分，判断是不是“不要……”这种提醒
      const context = clause.slice(0, match.index + match[0].length)
      return rule.keepWarnings || !WARNING.test(context)
    })
    return evidence.length ? [{ title: rule.title, level: rule.level, advice: rule.advice, evidence: [...new Set(evidence)] }] : []
  })
}

export function checkMessage(input: string): MessageReport {
  const clauses = splitClauses(input)
  const requestHits = matchRequests(clauses).sort(byLevel)
  // 话术是整体判断，单独看容易误报：只在同时出现危险请求时才展示
  const scriptHits = requestHits.length ? matchScripts(clauses).sort(byLevel) : []
  const all = [...scriptHits, ...requestHits]
  const level = all.length ? all.sort(byLevel)[0].level : null
  return { level, scripts: scriptHits, requests: requestHits }
}
