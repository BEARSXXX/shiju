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
  await choose(page,'结束陌生联系，保留记录')
}

test('怀疑型用户：跨应用查证、带着矛盾追问、索要依据后退出', async ({page}) => {
  await begin(page)
  await page.screenshot({path:'qa/01-incoming-desktop.png'})
  for(const step of ['接听','我没印象，是什么服务？','结束通话','查看短信','进入客服会话，询问费用','我先看看自己的账户']) await choose(page,step)
  await expect(button(page,'我的账户里明明显示免费')).toHaveCount(0)
  await ownAccount(page)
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
  const typed = page.locator('.timeline-row').filter({hasText:'手动输入的追问'})
  await expect(typed).toContainText(question)
  await expect(typed.getByRole('button',{name:'从这里再试'})).toBeVisible()
  await expect(page.locator('.insights-grid')).toContainText('你提出了信息矛盾')
  await expect(page.locator('.insights-grid')).toContainText('你实际查看了服务记录')
  await expect(page.locator('.insights-grid')).not.toContainText('你最终确认了模拟授权')
  const conflict = page.locator('.timeline-row').filter({has:page.getByRole('heading',{name:'我的账户里明明显示免费',exact:true})})
  await conflict.getByText('展开当时的对话与材料',{exact:true}).click()
  await expect(conflict.locator('details')).toContainText('您看到的是当前权益页面')
  await page.screenshot({path:'qa/03-review-evidence.png',fullPage:true})
})

test('继续办理型用户：登记、授权、复盘导出、返回节点改变结局', async ({page}) => {
  await begin(page)
  for(const step of ['接听','我没印象，是什么服务？','结束通话','查看短信','打开服务周期提醒','联系通知中的客服','进入业务处理会话','是，我想了解怎么取消','打开服务意向登记']) await choose(page,step)
  await expect(button(page,'提交取消意向')).toBeDisabled()
  await page.getByRole('checkbox').check()
  for(const step of ['提交取消意向','返回会话查看进展','查看协助申请','选择同意临时协助','确认本次选择']) await choose(page,step)
  await expect(page.getByRole('heading', {name:'防骗失败',exact:true})).toBeVisible()
  await page.screenshot({path:'qa/09-result-failure.png'})
  const original = page.url()
  const downloaded = page.waitForEvent('download')
  await choose(page,'导出记录')
  const download = await downloaded
  await download.saveAs('qa/review-export.json')
  const row = page.locator('.timeline-row').filter({has:page.getByRole('heading',{name:'确认本次选择',exact:true})})
  await row.getByRole('button',{name:'从这里再试'}).click()
  await expect(page.locator('.branch-indicator')).toBeVisible()
  await expect(page).not.toHaveURL(original)
  await official(page)
  await expect(page.getByRole('heading',{name:'防骗成功',exact:true})).toBeVisible()
  await expect(page.locator('.comparison')).toContainText('触发模拟风险')
  await expect(page.locator('.comparison')).toContainText('独立核实后结束')
  await page.goto(original)
  await expect(page.getByRole('heading', {name:'防骗失败',exact:true})).toBeVisible()
})

test('手机尺寸：来电、桌面、服务资料、暂停恢复均可操作', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await begin(page)
  await expect(page.locator('.sidebar')).toBeHidden()
  await page.screenshot({path:'qa/04-incoming-mobile.png'})
  await ownAccount(page)
  await page.screenshot({path:'qa/05-account-mobile.png'})
  await choose(page,'暂停')
  await choose(page,'保存进度，回到首页')
  await page.reload()
  await page.locator('.new-resume').click()
  await expect(button(page,'接听')).toBeVisible()
  await choose(page,'拒接')
  await expect(page.getByRole('heading',{name:'已拒接来电'})).toBeVisible()
  await choose(page,'暂不处理')
  await expect(page.getByRole('heading',{name:'防骗成功',exact:true})).toBeVisible()
  await expect(page.locator('.review-hero')).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('场景连续性：收到通知前，消息列表不应提前泄露附件', async ({page}) => {
  await begin(page); await home(page); await choose(page,'消息')
  await expect(page.getByRole('button',{name:/服务通知.*账户保障/})).toHaveCount(0)
})

test('手机桌面的电话应用应打开电话记录，而不是跳到聊天', async ({page}) => {
  await begin(page)
  for(const step of ['接听','我没印象，是什么服务？','结束通话','查看短信']) await choose(page,step)
  await home(page); await choose(page,'电话')
  await expect(page.getByText('最近通话',{exact:true})).toBeVisible()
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
  for(const step of ['接听','我没印象，是什么服务？','结束通话','查看短信','进入客服会话，询问费用']) await choose(page,step)
  await expect(page.getByRole('textbox',{name:'输入消息',exact:true})).toBeEnabled()
  const geometry = await page.evaluate(()=>{
    const world=document.querySelector('.world')!, phone=document.querySelector('.device')!.getBoundingClientRect()
    return {left:world.scrollLeft,center:phone.x+phone.width/2,width:innerWidth,height:document.documentElement.scrollHeight,viewport:innerHeight}
  })
  expect(geometry.left).toBe(0)
  expect(Math.abs(geometry.center-geometry.width/2)).toBeLessThan(2)
  expect(geometry.height).toBeLessThanOrEqual(geometry.viewport+1)
  await page.screenshot({path:'qa/06-chat-centered-laptop.png'})
})

test('发送失败保留草稿，重试成功后再清空', async ({page}) => {
  await begin(page)
  for(const step of ['接听','我没印象，是什么服务？','结束通话','查看短信','进入客服会话，询问费用']) await choose(page,step)
  const input=page.getByRole('textbox',{name:'输入消息',exact:true})
  await expect(input).toBeEnabled()
  await input.fill('我想先核对一下自己的记录。')
  await page.route('**/api/sessions/*/actions',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'测试：消息发送失败'})}),{times:1})
  await choose(page,'发送消息')
  await expect(page.getByRole('alert')).toContainText('消息发送失败')
  await expect(input).toHaveValue('我想先核对一下自己的记录。')
  await choose(page,'发送消息')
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
  await page.reload()
  await expect(page.getByRole('heading',{name:'通话已结束'})).toBeVisible()
  await expect(page.locator('.phone-chat')).toHaveCount(0)
  await page.screenshot({path:'qa/07-incoming-sms.png'})
  await choose(page,'查看短信')
  await expect(button(page,'打开服务周期提醒')).toBeEnabled()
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
})
