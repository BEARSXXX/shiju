// 客服电话核对：数据和判断逻辑放在这里，界面在 PhoneCheck.vue。
// 号码表只收各机构长期公开的全国统一服务号，最终以机构官网或官方 App 为准。

export interface Contact {
  name: string
  number: string
  group: '银行' | '支付' | '运营商' | '公共服务'
}

export const contacts: Contact[] = [
  { name: '中国工商银行', number: '95588', group: '银行' },
  { name: '中国建设银行', number: '95533', group: '银行' },
  { name: '中国农业银行', number: '95599', group: '银行' },
  { name: '中国银行', number: '95566', group: '银行' },
  { name: '交通银行', number: '95559', group: '银行' },
  { name: '招商银行', number: '95555', group: '银行' },
  { name: '中国邮政储蓄银行', number: '95580', group: '银行' },
  { name: '浦发银行', number: '95528', group: '银行' },
  { name: '民生银行', number: '95568', group: '银行' },
  { name: '兴业银行', number: '95561', group: '银行' },
  { name: '中信银行', number: '95558', group: '银行' },
  { name: '光大银行', number: '95595', group: '银行' },
  { name: '华夏银行', number: '95577', group: '银行' },
  { name: '平安银行', number: '95511', group: '银行' },
  { name: '支付宝', number: '95188', group: '支付' },
  { name: '微信支付', number: '95017', group: '支付' },
  { name: '中国银联 / 云闪付', number: '95516', group: '支付' },
  { name: '中国移动', number: '10086', group: '运营商' },
  { name: '中国联通', number: '10010', group: '运营商' },
  { name: '中国电信', number: '10000', group: '运营商' },
  { name: '国家反诈中心预警劝阻专线', number: '96110', group: '公共服务' },
  { name: '铁路 12306', number: '12306', group: '公共服务' }
]

// 四种结果：完全一致 / 藏着官方号码但多了别的数字 / 个人手机号 / 表里没有
export type PhoneResult =
  | { kind: 'exact', digits: string, contact: Contact }
  | { kind: 'lookalike', digits: string, contact: Contact }
  | { kind: 'mobile', digits: string }
  | { kind: 'unknown', digits: string }

// 去掉开头的 +86 / 0086，再只留下数字
export function normalize(input: string) {
  return input.replace(/[\s\-()（）]/g, '').replace(/^(?:\+86|0086)/, '').replace(/\D/g, '')
}

export function checkPhone(input: string): PhoneResult {
  const digits = normalize(input)
  const exact = contacts.find(c => c.number === digits)
  if (exact) return { kind: 'exact', digits, contact: exact }
  // 手机号要先判断，不然 138 1008 6123 这种会被误认成“冒充 10086”
  if (/^1[3-9]\d{9}$/.test(digits)) return { kind: 'mobile', digits }
  const inside = contacts.find(c => digits.includes(c.number))
  if (inside) return { kind: 'lookalike', digits, contact: inside }
  return { kind: 'unknown', digits }
}
