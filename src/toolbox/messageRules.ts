interface Check {
  title: string
  request: RegExp
  advice: string
}

const checks: Check[] = [
  { title: '索要验证码或密码', request: /(?:发给|告诉|报给|提供|转发|发送|告知).{0,16}(?:验证码|密码)|(?:验证码|密码).{0,12}(?:发给|发送给|告诉|报给|发过来|报一下|发一下|发来|发我)/, advice: '回到你自己打开的应用，确认验证码对应哪项操作。验证码和支付密码只由本人使用。' },
  { title: '要求共享屏幕或远程控制', request: /(?:请|需要|先|开启|打开|接受|同意|加入|点击|允许).{0,12}(?:共享屏幕|屏幕共享|远程控制|远程协助)|(?:共享屏幕|屏幕共享).{0,8}(?:打开|开启|发起)/, advice: '先退出共享邀请，从原服务的帮助中心核实是否真有这项业务。' },
  { title: '要求转到其他收款渠道', request: /(?:转入|转到|转给|打到|汇入|汇到).{0,16}(?:个人账户|私人账户|指定账户|安全账户|朋友的卡)|(?:私下转账|绕开平台|银行卡对转|银行卡直接转)/, advice: '从原订单核对收款方与交易的关系。对方发来的截图只能说明对方展示了什么。' },
  { title: '办事前要求垫钱', request: /(?:先|需|请|必须|要求).{0,12}(?:缴纳|支付|缴|交|垫付).{0,8}(?:保证金|解冻金|解冻费|认证金|手续费)|(?:转账验证|转账解冻)/, advice: '通过你原先使用的平台查询收费规则和收款对象，再决定是否办理。' },
  { title: '要求从消息入口操作', request: /(?:点开|点击|登录|打开|扫描|扫一下|识别).{0,8}(?:链接|网址|二维码).{0,20}(?:认证|领奖|退费|理赔|退款|缴费|更新账户)/, advice: '自己打开原有应用查找同一笔业务。也可以用工具箱预览链接写的是哪个域名。' }
]

export function checkMessage(input: string) {
  // Keep the quoted evidence tied to the original wording.
  const clauses = input.split(/[。！？；，,;!?\n]+/u).map(value => value.trim()).filter(Boolean)
  return checks.flatMap(check => {
    const evidence = clauses.filter(clause => {
      const match = check.request.exec(clause)
      if (!match) return false
      const context = clause.slice(0, match.index + match[0].length)
      return !/(?:切勿|谨防|警惕|不会|无需|不需要|不要|禁止|勿|不能|请勿|别向)[^但却]{0,18}(?:提供|转发|告诉|发给|开启|共享|扫码|点击|转账|支付|缴纳|打开|告知|发送)/.test(context)
    })
    return evidence.length ? [{title: check.title, advice: check.advice, evidence: [...new Set(evidence)]}] : []
  })
}
