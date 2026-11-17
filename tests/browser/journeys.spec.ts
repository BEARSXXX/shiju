import { expect, test, type Page } from '@playwright/test'

async function choose(page: Page, ...labels: string[]) {
  for (const name of labels) await page.getByRole('button', {name, exact:true}).click()
}
async function start(page: Page) {
  await page.goto('/')
  await expect(page.getByText('取消之后', {exact:true})).toHaveCount(0)
  await choose(page,'进入这段经历','我已了解，进入情境','打开买家留言')
}
async function downstairs(page: Page) {
  await start(page)
  await choose(page,'还在，九千三，今天自提。','对，在单元门外那排自行车旁碰头。','等入账消息','拿上手机，下楼见面','走近，和他们打个招呼')
  await expect(page.locator('.speech b')).toHaveText('浅夹克男子')
}
test('同城卖家核对两位来人的身份后暂缓交接', async ({page})=>{
  await downstairs(page)
  await choose(page,'刚才在平台上跟我聊的是你吗？','转向另一人：你认识买家吗？')
  await expect(page.locator('.speech b')).toHaveText('蓝外套男子')
  await page.screenshot({path:'qa/courtyard-desktop.png'})
  await choose(page,'钱是你们谁转的？','保留手机，请银行协助核对入账')
  await expect(page.locator('.score-value')).toContainText('100 / 100')
  await expect(page.locator('.review-hero')).toContainText('入账待核实')
})
for(const [decision,score,text] of [
  ['只把手机交给他们',40,'手机已被取走'],
  ['交出手机，并给他们700元',15,'手机和700元都已交出'],
  ['留下手机，只给他们700元',75,'手机在，700元已交出'],
] as const) {
  test(decision,async ({page})=>{
    await downstairs(page)
    await choose(page,'嗯，手机带下来了。','我想好了，处理这笔交接',decision)
    await expect(page.getByRole('heading',{name:'防骗失败'})).toBeVisible()
    await expect(page.locator('.score-value')).toContainText(score+' / 100')
    await expect(page.locator('.review-hero')).toContainText(text)
  })
}
test('手机视口查看入账，再当面问付款人',async ({page})=>{
  await page.setViewportSize({width:360,height:640})
  await start(page)
  await expect(page.getByRole('button',{name:'收款明细'})).toHaveCount(0)
  await choose(page,'要先看看成色吗？','好，还是按标价，楼下见。','对，在单元门外那排自行车旁碰头。','等入账消息','收款明细')
  await expect(page.locator('.app-body')).toContainText('于女士')
  await choose(page,'返回买家会话','说好九千三，怎么多了七百？','带上手机，当面谈','走近，和他们打个招呼','嗯，手机带下来了。','你认识转账的于女士吗？')
  await expect(page.locator('.speech')).toContainText('没听过这个名字')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:'qa/courtyard-mobile.png',fullPage:true})
  await choose(page,'把手机收好，联系银行核实')
  await expect(page.locator('.score-value')).toContainText('100 / 100')
})
test('线上坚持通过订单交易，无需下楼',async ({page})=>{
  await start(page)
  await choose(page,'还在，九千三，今天自提。','就在这个订单里结算吧。','到约定时间，再看买家的消息','今天先收起手机')
  await expect(page.locator('.review-hero')).toContainText('双方没有发生款项往来')
})
test('暂停、退出和重新开始',async ({page})=>{
  await start(page)
  await choose(page,'暂停','继续体验','暂停','退出本次，回到首页','进入这段经历','我已了解，进入情境','打开买家留言','暂缓交易')
  await expect(page.locator('.review-hero')).toContainText('你暂缓了交易')
})
