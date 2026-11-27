import { mentionedApps, type AppInfo } from './appBook'

interface Check {
  title: string
  request: RegExp
  advice: string
  severe?: boolean   // 单独出现就足以判断为高风险
}

// 前五条是原有规则；后面几条按公安部公布的高发诈骗类型补充
const checks: Check[] = [
  { title: '索要验证码、密码或识别码', severe: true, request: /(?:发给|告诉|报给|提供|转发|发送|告知).{0,16}(?:验证码|密码|识别码)|(?:验证码|密码|识别码).{0,12}(?:发给|发送给|告诉|报给|发过来|报一下|发一下|发来|发我)/, advice: '回到你自己打开的应用，确认验证码对应哪项操作。验证码、支付密码和远程软件的识别码只由本人使用。' },
  { title: '要求共享屏幕或远程控制', severe: true, request: /(?:请|需要|先|开启|打开|接受|同意|加入|点击|允许).{0,12}(?:共享屏幕|屏幕共享|远程控制|远程协助)|(?:共享屏幕|屏幕共享).{0,8}(?:打开|开启|发起)/, advice: '先退出共享邀请，从原服务的帮助中心核实是否真有这项业务。' },
  { title: '要求转到其他收款渠道', severe: true, request: /(?:转入|转到|转给|打到|汇入|汇到).{0,16}(?:个人账户|私人账户|指定账户|安全账户|朋友的卡)|(?:私下转账|绕开平台|银行卡对转|银行卡直接转)/, advice: '从原订单核对收款方与交易的关系。对方发来的截图只能说明对方展示了什么。' },
  { title: '办事前要求垫钱', request: /(?:先|需|请|必须|要求).{0,12}(?:缴纳|支付|缴|交|垫付).{0,8}(?:保证金|解冻金|解冻费|认证金|手续费)|(?:转账验证|转账解冻)/, advice: '通过你原先使用的平台查询收费规则和收款对象，再决定是否办理。' },
  { title: '要求从消息入口操作', request: /(?:点开|点击|登录|打开|扫描|扫一下|识别).{0,8}(?:链接|网址|二维码).{0,20}(?:认证|领奖|退费|理赔|退款|缴费|更新账户)/, advice: '自己打开原有应用查找同一笔业务。也可以用工具箱预览链接写的是哪个域名。' },

  { title: '自称公检法、说你涉案', severe: true, request: /(?:公安局|检察院|法院|警官|民警|警察).{0,20}(?:涉嫌|洗钱|逮捕|通缉|冻结|调查)|(?:涉嫌|涉及).{0,8}(?:洗钱|诈骗案|非法出入境|贩毒)|(?:逮捕令|逮捕证|通缉令|冻结令|资产清查)/, advice: '公安机关不会通过电话、聊天软件办案，不会发“逮捕令”，更不会让你转账到“安全账户”。挂断后自己拨 110 核实。' },
  { title: '要求保密、不让告诉别人', severe: true, request: /(?:先别|千万别|不准|不许|别跟).{0,6}(?:告诉|说|声张)|(?:严格保密|秘密调查|涉密案件|保密协议)/, advice: '正当的业务不怕你和家人商量。越是要求你保密、独处，越要先找身边的人说一说。' },
  { title: '刷单、做任务返佣金', severe: true, request: /(?:刷单|点赞|关注|做任务|做单|接单|垫付).{0,16}(?:返利|返佣|佣金|提成|日结|返现)|(?:佣金|返利|返现).{0,10}(?:日结|秒到|立返)|(?:任务单|连单|卡单|复合任务)/, advice: '所有刷单都是诈骗。常见套路是先返几笔小钱，再以“连单”“卡单”为由让你越垫越多。' },
  { title: '承诺稳赚、有人带你投资', request: /(?:稳赚不赔|稳赚|保本保息|零风险|内幕消息|带单|荐股|导师带|老师带你|翻倍收益|日收益|高回报)/, advice: '承诺稳赚、高回报的投资基本都是骗局。在正规券商或银行 App 里查不到的平台，不要往里转钱。' },
  { title: '注销账户、修复征信、无抵押贷款', request: /(?:注销|关闭).{0,10}(?:校园贷|学生贷|网贷|贷款账户|借款账户|额度)|(?:校园贷|学生贷|网贷).{0,8}(?:注销|关闭)|(?:消除|修复|清除|洗白).{0,6}(?:征信|信用记录|不良记录)|(?:影响|损害).{0,4}征信|(?:无抵押|免征信|不看征信|秒批|快速放款)/, advice: '征信记录只能由征信机构依规处理，任何人都不能“消除”。贷款放款前就要你交钱的，都是诈骗。' },
  { title: '商品召回、双倍赔偿、关闭扣费', request: /(?:快递|包裹|商品|订单).{0,12}(?:丢失|损坏|召回).{0,16}(?:理赔|赔偿|退款|赔付)|(?:双倍赔偿|三倍赔偿|理赔款|关闭.{0,6}(?:扣费|会员|百万保障))/, advice: '自己打开购物或快递 App 查这笔订单。官方退款会原路退回，不需要你开借款额度、转账或共享屏幕。' },
  { title: '换了新号、找你借钱', request: /(?:换号了|换手机号了|这是我新号|加我新微信|我是你.{0,4}(?:领导|老板|老师|同学|表哥|舅舅))|(?:帮我|先帮我|替我).{0,8}(?:转|垫|打|汇).{0,6}(?:钱|款|账)/, advice: '用你自己存的旧号码打过去，或者视频确认是本人。视频也可能是合成的，可以问一件只有你们知道的事。' }
]

const negation = /(?:切勿|谨防|警惕|不会|无需|不需要|不要|禁止|勿|不能|请勿|别向)[^但却]{0,18}(?:提供|转发|告诉|发给|开启|共享|扫码|点击|转账|支付|缴纳|打开|告知|发送)/

export interface Evidence { text: string, start: number, end: number }
export interface Match { title: string, advice: string, severe: boolean, evidence: Evidence[] }

// 反诈宣传会原样复述骗子的话。一整句里如果在"说某事是诈骗"或"描述别人冒充"，这句就当作提醒，不算数。
// 故意不收"警方提醒""反诈提醒"这类抬头：骗子也会这样开头。
const warningSentence = /(?:都是诈骗|均为诈骗|就是诈骗|属于诈骗|不法分子|犯罪分子|诈骗分子|骗子|冒充)/

export function checkMessage(input: string): Match[] {
  // Keep the quoted evidence tied to the original wording.
  const sentences = input.split(/[。！？!?\n]+/u).filter(s => !warningSentence.test(s))
  const clauses = [...new Set(sentences.flatMap(s => s.split(/[；，,;]+/u)).map(value => value.trim()).filter(Boolean))]
  return checks.flatMap(check => {
    const evidence: Evidence[] = []
    for (const clause of clauses) {
      const match = check.request.exec(clause)
      if (!match) continue
      const context = clause.slice(0, match.index + match[0].length)
      if (negation.test(context)) continue
      evidence.push({ text: clause, start: match.index, end: match.index + match[0].length })
    }
    return evidence.length ? [{ title: check.title, advice: check.advice, severe: !!check.severe, evidence }] : []
  })
}

// 总体判断：有一条高风险，或者命中两类以上，就是高度疑似
export function riskLevel(matches: Match[]): 'none' | 'caution' | 'high' {
  if (!matches.length) return 'none'
  return matches.some(m => m.severe) || matches.length >= 2 ? 'high' : 'caution'
}

// 消息里提到的电话号码，交给"客服电话核对"
const phonePattern = /(?<!\d)(?:\+?86[\s-]?)?(?:400[\s-]?\d{3}[\s-]?\d{4}|1[3-9]\d{9}|0\d{2,3}[\s-]?\d{7,8}|9\d{4,7}|1\d{4})(?!\d)/g
export function mentionedPhones(input: string): string[] {
  return [...new Set(input.match(phonePattern) ?? [])]
}

// 消息里提到的软件，交给"这个 App 该不该装"
export function mentionedAppNames(input: string): AppInfo[] {
  return mentionedApps(input)
}
