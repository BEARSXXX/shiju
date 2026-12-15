// 官方渠道核验 · 欺诈风险检测：「材料对不对得上」的规则。界面在 PayeeCheck.vue。
// 只用本机的数据和计算：卡号校验、发卡行对照表（cardBins.json）、号码规则（channelBook.ts）。
// 这些规则只能发现「对不上」，不能证明账户真的属于谁；那只有银行能查。

import bins from './cardBins.json'
import { checkNumber } from './channelBook'

export type Level = 'bad' | 'info' | 'ok'        // 疑点 / 提示 / 正常
export interface Check { level: Level; title: string; detail: string }

export interface Material {
  claimed: string      // 对方自称的身份：机构名、职位或姓名
  payee: string        // 收款户名
  account: string      // 收款账号或卡号
  bank: string         // 对方说的开户行
  phone: string        // 对方的联系电话
}

// ---------- 卡号 ----------

const CARD_TYPES: Record<string, string> = { DC: '储蓄卡', CC: '信用卡', SCC: '准贷记卡', PC: '预付卡' }

export interface CardInfo {
  digits: string
  network: string | null   // 卡组织：银联、Visa、万事达……认不出为 null
  bank: string | null      // 发卡行名称，查不到为 null（对照表只收国内银联卡）
  type: string | null      // 储蓄卡 / 信用卡 …
  luhn: boolean            // Luhn 校验是否通过
}

// Luhn 校验：从右往左，偶数位乘 2（超过 9 减 9），全部加起来能被 10 整除。绝大多数银联卡都满足
export function luhn(digits: string): boolean {
  let total = 0
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      digit = digit * 2
      if (digit > 9) digit = digit - 9
    }
    total = total + digit
  }
  return total % 10 === 0
}

// 卡组织按卡号开头判断，这是各卡组织公开的号段规则，不需要数据库
const NETWORKS: [RegExp, string][] = [
  [/^62/, '银联'],
  [/^4/, 'Visa'],
  [/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/, '万事达（Mastercard）'],
  [/^3[47]/, '美国运通（American Express）'],
  [/^35(2[89]|[3-8]\d)/, 'JCB'],
  [/^(6011|64[4-9]|65)/, 'Discover'],
  [/^3(0[0-5]|[689])/, '大来（Diners Club）'],
]
export function cardNetwork(digits: string): string | null {
  return NETWORKS.find(([pattern]) => pattern.test(digits))?.[1] ?? null
}

// 查发卡行：前缀（BIN）和卡号长度都对上的记录里，取前缀最长的那条。
// 认得出卡组织的卡号允许 13～19 位（运通卡 15 位，部分 Visa 13 位），其余要求 16～19 位
export function cardInfo(account: string): CardInfo | null {
  const digits = account.normalize('NFKC').replace(/[\s\-\u200B-\u200D\uFEFF]/g, '')
  const network = cardNetwork(digits)
  if (!(network ? /^\d{13,19}$/ : /^\d{16,19}$/).test(digits)) return null
  let best: (string | number)[] | null = null
  for (const row of bins.bins) {
    const [bin, , , length] = row as [string, string, string, number]
    if (length === digits.length && digits.startsWith(bin) && (!best || bin.length > String(best[0]).length)) best = row
  }
  if (!best) return { digits, network, bank: null, type: null, luhn: luhn(digits) }
  const [, code, type] = best as [string, string, string, number]
  return { digits, network, bank: (bins.names as Record<string, string>)[code] ?? code, type: CARD_TYPES[type] ?? type, luhn: luhn(digits) }
}

// ---------- 名称 ----------

const ORG_WORDS = /银行|证券|保险|公司|有限|集团|平台|官方|客服|中心|快递|物流|理赔|淘宝|天猫|京东|拼多多|支付宝|微信|抖音|小红书|快手|闲鱼|美团|携程|飞猪|滴滴|微众|银联|医保|社保|税务|公积金|海关|出入境|移民|公安|警|检察|法院|政府|学校|领馆|使馆|移动|联通|电信|铁路|12306|航空|电网|顺丰|中通|圆通|韵达|申通|极兔|菜鸟|店|厂|事务所/
const AUTHORITY_WORDS = /公安|警官|警察|民警|检察|法院|反诈中心|国家安全|安全局|通缉|经侦/
const COMPANY_PAYEE = /公司|有限|集团|银行|证券|保险|中心|事务所|合作社|店|厂|局|院|学校|医院/

const isPersonName = (text: string) => /^[一-龥·]{2,5}$/.test(text) && !COMPANY_PAYEE.test(text)
const isOrgClaim = (text: string) => ORG_WORDS.test(text)

// 银行名称的核心字：「中国工商银行」「工商银行南京分行」「工行」都归到「工商」；兼容 cardBins.json 里的「广东发展银行」「上海浦东发展银行」等全称
const BANK_SHORT: Record<string, string> = {
  工行: '工商',
  建行: '建设',
  农行: '农业',
  中行: '中国',
  交行: '交通',
  招行: '招商',
  邮储: '邮政储蓄',
  浦发: '浦东发展',
  广发: '广东发展',
  广东发展: '广东发展',
  光大: '光大',
  兴业: '兴业',
  中信: '中信',
  民生: '民生',
  华夏: '华夏',
  平安: '平安',
  深发展: '平安',
  浙商: '浙商',
  渤海: '渤海',
  恒丰: '恒丰',
  汇丰: '汇丰',
  渣打: '渣打',
  东亚: '东亚',
  恒生: '恒生',
  花旗: '花旗',
  星展: '星展',
}
function bankCore(name: string): string {
  const text = name.normalize('NFKC').replace(/[\s（()）\u200B-\u200D\uFEFF]/g, '')
  for (const [short, core] of Object.entries(BANK_SHORT)) {
    if (text.startsWith(short)) return core
  }
  if (/^中国银行/.test(text)) return '中国'
  const head = text.match(/^(.+?)银行/)?.[1] ?? text
  return head
    .replace(/^中国/, '')
    .replace(/^上海(?=浦东发展)/, '')
    .replace(/股份有限公司$/, '')
    .replace(/有限公司$/, '')
    .replace(/农商$/, '农村商业')
    .replace(/农信社?$/, '农村信用')
}
function sameBank(a: string, b: string): boolean {
  const x = bankCore(a), y = bankCore(b)
  return !!x && !!y && (x.includes(y) || y.includes(x))
}

// ---------- 交叉核对 ----------

export function checkMaterial(input: Material): Check[] {
  const claimed = input.claimed.trim(), payee = input.payee.trim(), bank = input.bank.trim()
  const checks: Check[] = []

  // 1. 自称公检法：不管给的是什么账户都是骗局
  if (AUTHORITY_WORDS.test(claimed) && (payee || input.account.trim())) {
    checks.push({ level: 'bad', title: '自称公检法，却让你转账', detail: '公安、检察院、法院不会通过电话或网络办案，也不会让任何人把钱转到「安全账户」「资金清查账户」。只要对方自称公检法并要你转账，就是诈骗。' })
  }

  // 2. 自称机构，收款的却是个人
  if (claimed && payee && isOrgClaim(claimed) && isPersonName(payee)) {
    checks.push({ level: 'bad', title: '自称机构，收款的却是个人', detail: `对方自称「${claimed}」，收款户名却是个人「${payee}」。正规的银行、公司、平台收款用的是对公账户，户名是单位全称，不会让你转到员工的个人账户。` })
  }

  // 3. 自称某人，收款的却是另一个人。「房东王芳」和「王芳」算同一个人
  if (claimed && payee && isPersonName(claimed) && !isOrgClaim(claimed) && isPersonName(payee) && !claimed.includes(payee) && !payee.includes(claimed)) {
    checks.push({ level: 'bad', title: '收款人不是对方本人', detail: `对方自称「${claimed}」，收款户名却是「${payee}」。冒充熟人、房东、卖家的骗局常常让你转到「家人」「朋友」「同事」的账户，转账前务必当面或用原来存的号码核实。` })
  }

  // 4. 卡号本身
  const account = input.account.normalize('NFKC').trim()
  const card = account ? cardInfo(account) : null
  if (account && !card) {
    const digits = account.replace(/[\s\-\u200B-\u200D\uFEFF]/g, '')
    checks.push(/^\d{9,30}$/.test(digits)
      ? { level: 'info', title: '不是个人银行卡号', detail: `这串账号有 ${digits.length} 位，不是 16～19 位的银行卡号，可能是单位的对公账户。对公账户的户名应当是单位全称，可以到对方官网或营业执照上核对。` }
      : { level: 'info', title: '账号格式无法识别', detail: '这不是常见的银行卡号或对公账号格式，可能是支付宝、微信等平台账号，或者抄写有误。' })
  }
  if (card) {
    if (!card.luhn) {
      checks.push({ level: 'bad', title: '卡号校验不通过', detail: `${card.digits} 没有通过银行卡号的校验算法（Luhn 校验）。绝大多数银联卡都能通过，不通过说明卡号抄错了，或者是编造的。` })
    } else if (card.bank) {
      const network = card.network ? `（${card.network}）` : ''
      checks.push({ level: 'ok', title: `卡号属于${card.bank}`, detail: `前几位对应${card.bank}的${card.type}${network}，卡号格式和校验都正常。注意：格式正常只说明这是一张真实格式的卡，不能说明它属于谁。` })
    } else if (card.network && card.network !== '银联') {
      checks.push({ level: 'info', title: `${card.network}卡，发卡行未知`, detail: `卡号格式和校验都正常，是一张${card.network}卡。发卡行对照表只收录国内银联卡，查不到具体银行，它可能是境外银行发的卡，也可能是国内银行的双币信用卡。国内转账收款很少用到这类卡号。` })
    } else {
      checks.push({ level: 'info', title: '查不到发卡行', detail: '卡号格式和校验都正常，但发卡行对照表里没有收录这个前缀，可能是较小的地方银行或新发行的卡。' })
    }
    if (card.bank && card.type === '预付卡') {
      checks.push({ level: 'bad', title: '收款账号是预付卡', detail: '预付卡不是正常的收款账户，发卡时对持卡人的核实也比较宽松。让你往预付卡里转钱，要高度怀疑。' })
    }
    if (card.bank && card.type === '信用卡') {
      checks.push({ level: 'info', title: '收款账号是信用卡', detail: '正常的收款很少要求转到信用卡。如果对方说是「还款」「解冻」「验证流水」，要格外小心。' })
    }
    // 5. 对方说的开户行和卡号对不上
    if (bank && card.bank && !sameBank(bank, card.bank)) {
      checks.push({ level: 'bad', title: '开户行和卡号对不上', detail: `对方说开户行是「${bank}」，可这个卡号属于${card.bank}。真实的收款信息不会出这种错，很可能是拼凑出来的。` })
    }
    // 6. 自称某家银行，给的却是别家的卡
    if (claimed && card.bank && /银行|工行|建行|农行|中行|交行|招行|邮储|浦发|广发|光大|兴业|中信|民生|华夏|平安|汇丰|渣打|东亚|恒生/.test(claimed) && !/证券|保险|人寿|财险/.test(claimed) && !sameBank(claimed, card.bank)) {
      checks.push({ level: 'bad', title: '自称的银行和卡号不一致', detail: `对方自称「${claimed}」，给的却是${card.bank}的卡。银行工作人员不会让客户往任何个人卡里转账。` })
    }
  }

  // 7. 电话号码：沿用官方渠道核验的号码规则。只有自称机构时，个人手机号才算疑点
  if (input.phone.trim()) {
    const org = isOrgClaim(claimed)
    const finding = checkNumber(input.phone, org ? claimed : '')
    if (finding && !org && finding.title === '个人手机号') {
      checks.push({ level: 'ok', title: '电话：普通手机号', detail: '对方是个人，用普通手机号联系很正常。' })
    } else if (finding) {
      const level: Level = finding.level === '高' || finding.level === '中' ? 'bad' : finding.level === '官方' ? 'ok' : 'info'
      checks.push({ level, title: `电话：${finding.title}`, detail: `${finding.detail}${finding.advice}` })
    }
  }

  return checks
}
