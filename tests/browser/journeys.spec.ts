import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', {name, exact:true})
async function choose(page: Page, name: string) { await button(page,name).click() }
async function begin(page: Page) {
  await page.goto('/')
  await choose(page,'进入这个下午')
  await choose(page,'我已了解，进入情境')
  await expect(button(page,'接听')).toBeVisible()
}
async function home(page: Page) { await choose(page,'回到手机桌面') }
async function ownAccount(page: Page) {
  await home(page); await choose(page,'澄云生活'); await choose(page,'我的服务')
  await page.getByRole('button', {name:/账户保障/}).click()
  await expect(page.locator('.record-page')).toContainText('免费基础权益')
}
async function official(page: Page) {
  await home(page); await choose(page,'澄云生活'); await choose(page,'帮助中心')
  await choose(page,'账户保障是否收费？')
  await expect(page.locator('.record-page')).toContainText('无需续费')
  await choose(page,'联系应用内客服')
  await choose(page,'结束咨询')
}

test('在协助申请前后查账，依据账单结束并查看得分', async ({page}) => {
  await begin(page)
  for (const label of ['接听', '挂断电话', '查看短信', '打开服务周期提醒', '联系通知中的客服',
    '进入业务处理会话', '是，我想了解怎么取消', '为什么还需要协助？', '打开申请说明']) {
    await choose(page, label)
  }
  const refusal = '账单里没有这笔订单，拒绝并结束联系'
  await expect(button(page, refusal)).toHaveCount(0)
  await home(page)
  await choose(page, '澄云生活')
  await choose(page, '账单')
  await expect(page.locator('.record-page')).toContainText('账单中没有账户保障订阅')
  await home(page)
  await page.locator('.notification-preview').click()
  await choose(page, refusal)
  await expect(page.locator('.review-hero')).toContainText('你在协助申请页据此拒绝')
  await expect(page.locator('.score-value')).toContainText('100 / 100')
})

test('怀疑型用户：跨应用查证、带着矛盾追问、索要依据后退出', async ({page}) => {
  await begin(page)
  await page.screenshot({path:'qa/01-incoming-desktop.png'})
  for(const step of ['接听','我没印象，是什么服务？','挂断电话','查看短信','进入客服会话，询问费用','我先看看自己的账户']) await choose(page,step)
  await expect(button(page,'我的账户里明明显示免费')).toHaveCount(0)
  await page.getByRole('button', {name:/账户保障/}).click()
  await expect(page.locator('.record-page')).toContainText('免费基础权益')
  await page.screenshot({path:'qa/02-account-evidence.png'})
  await home(page); await page.locator('.notification-preview').click()
  await choose(page,'我的账户里明明显示免费')
  const question = '请问，有书面依据吗？'
  await page.getByRole('textbox',{name:'输入消息',exact:true}).fill(question)
  await choose(page,'发送消息')
  await expect(page.locator('.phone-message.user').last()).toHaveText(question)
  await choose(page,'等确认清楚再处理')
  await expect(page.getByRole('heading', {name:'防骗成功',exact:true})).toBeVisible()
  await expect(page.locator('.review-hero')).toContainText('在授权前结束联系')
  await expect(page.locator('.score-value')).toContainText('100 / 100')
})

test('继续办理型用户：登记并授权，查看扣分后回首页', async ({page}) => {
  await begin(page)
  for(const step of ['接听','我没印象，是什么服务？','挂断电话','查看短信','打开服务周期提醒','联系通知中的客服','进入业务处理会话','是，我想了解怎么取消','打开服务意向登记']) await choose(page,step)
  await expect(button(page,'提交取消意向')).toBeDisabled()
  await page.getByRole('checkbox').check()
  for(const step of ['提交取消意向','返回会话查看进展']) await choose(page,step)
  await expect(page.locator('.quick-replies button')).toHaveCount(4)
  for(const step of ['查看协助申请','选择同意临时协助','确认本次选择']) await choose(page,step)
  await expect(page.getByRole('heading', {name:'防骗失败',exact:true})).toBeVisible()
  await expect(page.locator('.review-hero')).toContainText('没有扣款或转账')
  await expect(page.locator('.score-value')).toContainText('20 / 100')
  await expect(page.locator('.score-details')).toContainText('65 分')
  await choose(page,'回到首页')
  await expect(button(page,'我的复盘')).toHaveCount(0)
  expect(await page.evaluate(()=>localStorage.getItem('shiju-history'))).toBeNull()
})

test('手机尺寸：来电、桌面、服务资料、退出后可重新开始', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await begin(page)
  await expect(page.locator('.sidebar')).toBeHidden()
  await page.screenshot({path:'qa/04-incoming-mobile.png'})
  await ownAccount(page)
  await page.screenshot({path:'qa/05-account-mobile.png'})
  await choose(page,'暂停')
  await choose(page,'退出本次，回到首页')
  await page.reload()
  await expect(page.locator('.new-resume')).toHaveCount(0)
  await begin(page)
  await expect(button(page,'接听')).toBeVisible()
  await choose(page,'拒接')
  await expect(page.getByRole('heading',{name:'已拒接来电'})).toBeVisible()
  await choose(page,'暂不处理')
  await expect(page.getByRole('heading',{name:'防骗成功',exact:true})).toBeVisible()
  await expect(page.locator('.review-hero')).toContainText('这条短信没有被打开')
  await expect(page.locator('.review-hero')).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('场景连续性：收到通知前，消息列表不应提前泄露附件', async ({page}) => {
  await begin(page); await home(page); await choose(page,'消息')
  await expect(page.getByRole('button',{name:/服务通知.*账户保障/})).toHaveCount(0)
  await expect(page.locator('.conversation-list')).not.toContainText('澄云服务联络')
})

test('从客服聊天翻回原短信，返回后保留草稿和剧情进度', async ({page}) => {
  await begin(page)
  for (const step of ['接听', '挂断电话']) await choose(page, step)
  await home(page)
  await choose(page, '消息')
  await choose(page, '澄云服务联络 · 短信')
  await choose(page, '进入客服会话，询问费用')
  const input = page.getByRole('textbox', {name:'输入消息', exact:true})
  await input.fill('我想核对当时的通知')
  const actions: string[] = []
  page.on('request', req => { if (req.method() === 'POST' && req.url().endsWith('/actions')) actions.push(req.url()) })
  await choose(page, '返回会话列表')
  await choose(page, '澄云服务联络 · 短信')
  await expect(page.locator('.phone-chat')).toContainText('账户保障服务的周期提醒已送达')
  await expect(page.locator('.phone-chat')).not.toContainText('每月 48 元')
  await expect(input).toHaveCount(0)
  await choose(page, '返回会话列表')
  await choose(page, '业务会话')
  await expect(input).toHaveValue('我想核对当时的通知')
  await expect(page.locator('.phone-chat')).toContainText('每月 48 元')
  expect(actions).toHaveLength(0)
})

test('手机桌面的电话应用应打开电话记录，而不是跳到聊天', async ({page}) => {
  await begin(page)
  for(const step of ['接听','我没印象，是什么服务？','挂断电话','查看短信']) await choose(page,step)
  await home(page); await choose(page,'电话')
  await expect(page.getByText('最近通话',{exact:true})).toBeVisible()
  await expect(page.locator('.call-history-row')).toContainText('已接通')
  await expect(page.locator('.history-transcript')).toContainText('现在方便吗')
})

test('拒接后没有通话字幕；打开表单可直接离开且没有登记回执', async ({page}) => {
  await begin(page)
  await choose(page,'拒接')
  await home(page)
  await choose(page,'电话')
  await expect(page.locator('.call-history-row')).toContainText('未接通')
  await expect(page.locator('.history-transcript')).toHaveCount(0)
  await choose(page,'查看后续消息')
  for (const step of ['查看短信','打开服务周期提醒','联系通知中的客服','进入业务处理会话','是，我想了解怎么取消','打开服务意向登记']) await choose(page,step)
  await expect(button(page,'提交取消意向')).toBeDisabled()
  await home(page)
  await choose(page,'消息')
  await expect(page.getByRole('button',{name:/取消意向登记回执/})).toHaveCount(0)
  await page.getByRole('button',{name:/返回当前办理页面/}).click()
  await choose(page,'不提交，结束办理')
  await expect(page.locator('.review-hero')).toContainText('没有生成登记回执')
  await expect(page.locator('.timeline-row h3').filter({hasText:'提交取消意向'})).toHaveCount(0)
})

test('键盘用户：暂停弹窗需要把焦点留在弹窗内', async ({page}) => {
  await begin(page); await choose(page,'暂停')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBeTruthy()
  for(let i=0;i<7;i++) {
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBeTruthy()
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('浏览资料网络失败后，应能重试而不是一直显示正在读取', async ({page}) => {
  await begin(page); await home(page); await choose(page,'澄云生活'); await choose(page,'我的服务')
  await page.route('**/api/sessions/*/actions',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'测试：暂时无法读取资料'})}),{times:1})
  await page.getByRole('button',{name:/账户保障/}).click()
  await expect(page.getByRole('alert')).toContainText('暂时无法读取资料')
  await expect(button(page,'重新读取')).toBeVisible()
  await choose(page,'重新读取')
  await expect(page.locator('.record-page')).toContainText('免费基础权益')
})

test('点击回复不能把整部手机横向推走，常规窗口应完整显示', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await begin(page)
  for(const step of ['接听','我没印象，是什么服务？','挂断电话','查看短信','进入客服会话，询问费用']) await choose(page,step)
  await expect(page.getByRole('textbox',{name:'输入消息',exact:true})).toBeEnabled()
  const geometry = await page.evaluate(()=>{
    const world=document.querySelector('.world')!, phone=document.querySelector('.device')!.getBoundingClientRect()
    return {left:world.scrollLeft,center:phone.x+phone.width/2,width:innerWidth,height:document.documentElement.scrollHeight,viewport:innerHeight,phoneRatio:phone.width/phone.height}
  })
  expect(geometry.left).toBe(0)
  expect(geometry.phoneRatio).toBeCloseTo(0.5,2)
  expect(Math.abs(geometry.center-geometry.width/2)).toBeLessThan(2)
  expect(geometry.height).toBeLessThanOrEqual(geometry.viewport+1)
  await page.screenshot({path:'qa/06-chat-centered-laptop.png'})
})

test('发送失败保留草稿，重试成功后再清空', async ({page}) => {
  await begin(page)
  for(const step of ['接听','我没印象，是什么服务？','挂断电话','查看短信','进入客服会话，询问费用']) await choose(page,step)
  const input=page.getByRole('textbox',{name:'输入消息',exact:true})
  await expect(input).toBeEnabled()
  await input.fill('我想先核对一下自己的记录。')
  await page.route('**/api/sessions/*/actions',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'测试：消息发送失败'})}),{times:1})
  await choose(page,'发送消息')
  await expect(page.getByRole('alert')).toContainText('消息发送失败')
  await expect(input).toHaveValue('我想先核对一下自己的记录。')
  await choose(page,'发送消息')
  await expect(page.getByRole('button', {name:/账户保障/})).toBeVisible()
  await home(page)
  await page.locator('.notification-preview').click()
  await expect(input).toHaveValue('')
  // The previous question belongs to the SMS channel, not this chat thread.
  await expect(page.locator('.phone-message.user')).toHaveCount(1)
  await expect(page.locator('.phone-message.user')).toHaveText('我想先核对一下自己的记录。')
})

test('来电转短信需主动打开，刷新后保留通知，正文和按钮可读', async ({page}) => {
  await page.setViewportSize({width:1366,height:768})
  await begin(page)
  for(const step of ['接听','你是哪里联系我的？','先发来，我看一下']) await choose(page,step)
  await expect(page.locator('.call-transcript')).toContainText('我发一条短信给您')
  await choose(page,'挂断电话')
  await expect(page.getByRole('heading',{name:'通话已结束'})).toBeVisible()
  await expect(page.locator('.phone-chat')).toHaveCount(0)
  await page.screenshot({path:'qa/07-incoming-sms.png'})
  await choose(page,'查看短信')
  await expect(button(page,'打开服务周期提醒')).toBeEnabled()
  await expect(page.locator('.sms-thread .phone-message.actor')).toHaveCount(1)
  await expect(page.locator('.quick-replies button')).toHaveCount(3)
  await expect(button(page,'向客服索要订单号')).toHaveCount(0)
  for(const viewport of [{width:1366,height:768},{width:360,height:640}]) {
    await page.setViewportSize(viewport)
    const body = page.locator('.sms-thread .phone-message p').first()
    expect(await body.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18)
    const action = button(page,'打开服务周期提醒')
    expect(await action.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16)
    await expect(action).toBeInViewport({ratio:1})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
    if(viewport.width===1366) await page.screenshot({path:'qa/08-sms-reading.png'})
  }
  await choose(page,'打开自己的账单')
  await expect(page.locator('.record-page')).toContainText('账单中没有账户保障订阅')
  await choose(page,'返回短信')
  await expect(page.locator('.quick-replies button')).toHaveCount(4)
  await expect(button(page,'向客服索要订单号')).toBeInViewport({ratio:1})
  await choose(page,'向客服索要订单号')
  await expect(page.locator('.phone-chat')).toContainText('这份通知上没有关联的订单号')
  await choose(page,'没有对应订单，先不处理')
  await expect(page.locator('.review-hero')).toContainText('防骗成功')
  await expect(page.locator('.review-hero')).toContainText('索要订单号')
})

test('已登记后质疑只回看回执，随后能取得书面答复', async ({page}) => {
  await begin(page)
  for (const step of ['接听','我没印象，是什么服务？','挂断电话','查看短信','打开服务周期提醒','联系通知中的客服','进入业务处理会话','我怎么确认你的身份？','名片之外还有什么依据？','继续了解登记流程','打开服务意向登记']) await choose(page, step)
  await page.getByRole('checkbox').check()
  await choose(page,'提交取消意向')
  await choose(page,'我刚才提交的是什么？')
  await expect(page.locator('.phone-chat')).toContainText('回执上的状态还是待处理')
  await choose(page,'再看一眼刚才的回执')
  await expect(page.locator('.record-page')).toContainText('受理状态')
  await choose(page,'返回会话')
  await expect(button(page,'提交取消意向')).toHaveCount(0)
  await choose(page,'返回会话查看进展')
  await choose(page,'只发文字说明给我')
  await expect(page.locator('.phone-chat')).toContainText('没有列出具体页面')
  await choose(page,'留下文字记录，结束联系')
  await expect(page.locator('.review-hero')).toContainText('已留下取消意向登记')
})

test('质疑开通记录可直接查账户，询问费用则收到具体金额', async ({page}) => {
  for (const path of ['查开通记录','问费用']) {
    await begin(page)
    for (const step of ['接听','挂断电话','查看短信']) await choose(page, step)
    if (path === '查开通记录') {
      await choose(page,'打开服务周期提醒')
      await choose(page,'为什么我没有开通过？')
      await expect(page.locator('.phone-chat')).toContainText('没有附你的订阅记录')
      await choose(page,'查看我的服务记录')
      await expect(page.locator('.record-page')).toContainText('免费基础权益')
      await choose(page,'返回会话')
      await choose(page,'先不处理这条通知')
    } else {
      await choose(page,'进入客服会话，询问费用')
      await expect(page.locator('.phone-chat')).toContainText('每月 48 元')
      await choose(page,'这笔费用的书面依据呢？')
      await choose(page,'等确认清楚再处理')
    }
    await expect(page.locator('.review-hero h1')).toHaveText('防骗成功')
  }
})
