export interface SanitizedItem {
  label: string
  original: string
  replacement: string
}

export interface SanitizeResult {
  sanitized: string
  count: number
  labels: string[]
  items: SanitizedItem[]
}

const VIRTUAL_PREFIXES = /^(?:170|171|162|165|167)/

/**
 * 纯本机文本脱敏：在发往云端大模型做深度语义分析之前，自动隐藏身份证号、银行卡号、
 * 个人手机号、短信验证码与详细门牌室号，同时保留反诈研判所需的上下文与虚拟号段特征。
 */
export function sanitizeForCloud(raw: string): SanitizeResult {
  const items: SanitizedItem[] = []
  let text = raw

  const record = (label: string, original: string, replacement: string) => {
    items.push({ label, original, replacement })
    return replacement
  }

  // 1. 银行卡号（13～19 位常见 62/4/5 开头，优先于手机号避免误拆）
  text = text.replace(/(?<!\d)(?:62|4\d|5[1-5])\d(?:[\s-]?\d){12,17}(?!\d)/g, (m) => {
    const digits = m.replace(/\D/g, '')
    if (digits.length < 13 || digits.length > 19) return m
    return record('银行卡号', m, '[已脱敏银行卡号]')
  })

  // 2. 18 位中国大陆居民身份证号
  text = text.replace(/(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)/g, (m) =>
    record('身份证号', m, '[已脱敏身份证号]')
  )

  // 3. 短信验证码 / 动态码（保留前导词让模型知道对方在索要验证码，仅隐藏具体数字）
  text = text.replace(/((?:验证码|校验码|动态码|动态密码|确认码)[：:\s为是]{0,4})(\d{4,8})(?!\d)/g, (_, prefix: string, code: string) =>
    prefix + record('验证码', code, '[已脱敏验证码]')
  )

  // 4. 11 位大陆手机号（保留虚拟号段标记以便大模型识别“170/171 虚拟号段”，但隐藏真实号码）
  text = text.replace(/(?<!\d)(1[3-9]\d)([\s-]?)(\d{4})\2(\d{4})(?!\d)/g, (m, p1: string) => {
    const tag = VIRTUAL_PREFIXES.test(p1) ? `[已脱敏虚拟号段${p1}手机号]` : '[已脱敏手机号]'
    return record('手机号', m, tag)
  })

  // 5. 详细门牌号（如“3号楼2单元1204室”仅抹去楼栋单元室号，保留语境）
  text = text.replace(/(?:\d{1,3}|[一二三四五六七八九十]{1,3})(?:号楼|栋|幢)(?:\d{1,2}单元)?(?:\d{2,5}[室号房])/g, (m) =>
    record('详细门牌', m, '[已脱敏门牌号]')
  )

  const labels = Array.from(new Set(items.map(i => i.label)))
  return {
    sanitized: text,
    count: items.length,
    labels,
    items,
  }
}
