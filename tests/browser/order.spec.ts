import {test, expect, type Page} from '@playwright/test'

const offline = process.env.SHIJU_OFFLINE_URL
const requests = new WeakMap<Page,string[]>()
test.beforeEach(async ({page}) => {
  requests.set(page, [])
  page.on('request', request => {if (/^https?:/.test(request.url())) requests.get(page)!.push(request.url())})
})
test.afterEach(async ({page}) => {if (offline) expect(requests.get(page)).toEqual([])})

async function click(page:Page, ...labels:string[]) {
  for (const name of labels) await page.getByRole('button', {name,exact:true}).click()
}
async function start(page:Page) {
  await page.goto(offline || '/')
  await page.locator('.featured-story').filter({hasText:'一年前的那笔订单'})
    .getByRole('button', {name:'进入这段经历'}).click()
  await click(page, '我已了解，进入情境')
  await expect(page.getByRole('region',{name:'旧订单售后电脑桌面'})).toContainText('需要退还300元差价')
  await expect(page.locator('.phone-screen')).toHaveCount(0)
}
async function explain(page:Page) {await click(page, '是哪一次购买？发我看看。')}
async function batch(page:Page) {
  await explain(page)
  await click(page, '我按原小票上的入口，自己联系门店问问。', '进入原小票上的门店服务台', '门店最近确实在处理这类退差价吗？')
}
async function verify(page:Page) {
  await batch(page)
  await click(page, '用我保存的订单编号，核对金额、工单和联系人。')
  await expect(page.locator('.aftersales-window')).toContainText('处理人确实是售后周琪')
}
async function finish(page:Page) {
  await click(page, '暂停', '结束并查看结果')
  await expect(page.locator('.review-hero')).toBeVisible()
}
async function neutralResult(page:Page, score:string, status:string) {
  await expect(page.locator('.score-value')).toHaveText(score)
  await expect(page.locator('.review-hero h1')).toHaveText(status)
  await expect(page.getByRole('region',{name:'事件来源',exact:true})).toBeVisible()
  await expect(page.getByRole('region',{name:'真实案例',exact:true})).toHaveCount(0)
  for (const text of ['防骗成功','部分止损','防骗失败','已触发受骗结局']) {
    await expect(page.locator('.review-page')).not.toContainText(text)
  }
}

test('四段经历齐全，新封面在桌面居中、手机上方', async ({page}) => {
  await page.goto(offline || '/')
  await expect(page.locator('.featured-story')).toHaveCount(4)
  await expect(page.getByRole('region',{name:'待添加的案例'})).toHaveCount(0)
  const story = page.locator('.featured-story').filter({hasText:'一年前的那笔订单'})
  const cover = story.getByRole('img',{name:'书桌上的耳机、旧包装、购物袋与收据，旁边放着手机'})
  await expect(cover).toBeVisible()
  await cover.evaluate((img:HTMLImageElement) => img.decode())
  const imageBox = (await cover.boundingBox())!
  const parent = (await story.locator('.cover-scene').boundingBox())!
  const textBox = (await story.locator('.story-description').boundingBox())!
  expect(imageBox.x + imageBox.width).toBeLessThanOrEqual(textBox.x + 2)
  expect(Math.abs(imageBox.width / imageBox.height - 1000 / 395)).toBeLessThan(.02)
  expect(Math.abs(imageBox.y + imageBox.height / 2 - parent.y - parent.height / 2)).toBeLessThan(2)
  await story.screenshot({path:'qa/order-home-desktop.png'})
  await page.setViewportSize({width:390,height:844})
  const mobileCover = (await cover.boundingBox())!
  const mobileText = (await story.locator('.story-description').boundingBox())!
  expect(mobileCover.y + mobileCover.height).toBeLessThanOrEqual(mobileText.y + 2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await story.screenshot({path:'qa/order-home-mobile.png'})
})

test('开场只能看自己的旧记录，提前退出使用正常经历的未评分结果', async ({page}) => {
  await start(page)
  await page.getByRole('button',{name:'我的订单与资料',exact:true}).click()
  await expect(page.getByRole('button',{name:'去年的购物小票',exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'退款到账凭证',exact:true})).toHaveCount(0)
  await expect(page.getByRole('button',{name:'本单工单核对记录',exact:true})).toHaveCount(0)
  await click(page, '返回当前事项')
  await finish(page)
  await neutralResult(page, '未评分', '暂未作出决定')
  await expect(page.locator('.review-hero')).toContainText('未收款、无扣款')
})

test('未核实便暂缓是80分，不判定对方诈骗或虚构损失', async ({page}) => {
  await start(page)
  await explain(page)
  await click(page, '我先放一放，之后再处理。')
  await neutralResult(page, '80 / 100 分', '办理暂缓')
  await expect(page.locator('.review-hero')).toContainText('300元未领取')
  await expect(page.getByRole('heading',{name:'这次办理，你核实了什么？'})).toBeVisible()
  await expect(page.locator('.warning-signs')).not.toContainText('核对具体订单、金额和联系人工单')
})

test('确认存在售后批次仍未完成本单核查，暂缓得80分', async ({page}) => {
  await start(page)
  await batch(page)
  await finish(page)
  await neutralResult(page, '80 / 100 分', '办理暂缓')
  await expect(page.locator('.warning-signs')).toContainText('确认门店确有这批售后事项')
  await expect(page.locator('.warning-signs')).not.toContainText('核对具体订单、金额和联系人工单')
})

test('核对具体订单后线上领取300元，正常办理为100分', async ({page}) => {
  await start(page)
  await verify(page)
  await click(page, '在我自己进入的门店服务页办理', '确认收取退款300元（模拟）')
  await expect(page.getByRole('dialog')).toContainText('不会扣款')
  await click(page, '确认模拟选择')
  await page.getByRole('button',{name:'我的订单与资料',exact:true}).click(); await click(page,'退款到账凭证')
  await expect(page.locator('.browser-file-overlay')).toContainText('300元')
  await click(page, '关闭资料，返回工作台','返回当前事项','保存到账凭证，查看结果')
  await neutralResult(page, '100 / 100 分', '办理完成')
  await expect(page.locator('.review-hero')).toContainText('本次模拟收到300元')
  await expect(page.locator('.warning-signs')).toContainText('核对具体订单、金额和联系人工单')
  await page.screenshot({path:'qa/order-online-result-desktop.png',fullPage:true})
})

test('核实后取消领取为90分，不生成到账记录', async ({page}) => {
  await start(page)
  await verify(page)
  await click(page, '在我自己进入的门店服务页办理', '确认收取退款300元（模拟）', '返回', '返回，暂不领取')
  await finish(page)
  await neutralResult(page, '90 / 100 分', '办理暂缓')
  await expect(page.locator('.review-hero')).toContainText('退款仍待领取')
  await expect(page.locator('.warning-signs')).not.toContainText('本次实际收到300元')
})

test('预约到店不等于到账，暂缓仍为90分', async ({page}) => {
  await start(page)
  await verify(page)
  await click(page, '我想带着订单到门店办理。', '先保存安排，今天就到这里。')
  await neutralResult(page, '90 / 100 分', '办理暂缓')
  await expect(page.locator('.review-hero')).toContainText('预约不等于到账')
})

test('电脑端到店领取，周四上午与100分结果正确', async ({page}) => {
  await start(page)
  await verify(page)
  await click(page, '我想带着订单到门店办理。', '按安排前往门店')
  await expect(page.locator('.desktop-menubar')).toContainText('周四 10:30')
  await expect(page.locator('.aftersales-window')).toBeVisible()
  await click(page, '查看到店退款确认', '确认收取退款300元（模拟）')
  await expect(page.getByRole('dialog')).toContainText('本次模拟操作')
  await expect(page.getByRole('dialog')).not.toContainText('这个下午')
  await click(page, '确认模拟选择')
  await expect(page.locator('.phone-typing')).toHaveCount(0)
  await page.screenshot({path:'qa/order-onsite-desktop.png',fullPage:true})
  await finish(page)
  await neutralResult(page, '100 / 100 分', '办理完成')
  await expect(page.locator('.review-hero')).toContainText('到店核对并确认领取')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({path:'qa/order-onsite-result-desktop.png',fullPage:true})
})

test('未经核实直接领取确实到账，70分使用核查不足的正常结果', async ({page}) => {
  await start(page)
  await explain(page)
  await click(page, '看看这300元怎么领取', '确认收取退款300元（模拟）', '确认模拟选择', '保存到账凭证，查看结果')
  await neutralResult(page, '70 / 100 分', '办理完成，核查不足')
  await expect(page.locator('.review-hero')).toContainText('已模拟收到300元')
  await expect(page.locator('.warning-signs')).not.toContainText('核对具体订单、金额和联系人工单')
})

test('未经核实取消领取保持未到账，重玩按最高分累计', async ({page}) => {
  await start(page)
  await explain(page)
  await click(page, '看看这300元怎么领取', '确认收取退款300元（模拟）', '返回', '返回，暂不领取')
  await finish(page)
  await neutralResult(page, '80 / 100 分', '办理暂缓')
  await click(page, '回到首页')
  await page.locator('.featured-story').filter({hasText:'一年前的那笔订单'}).getByRole('button',{name:'进入这段经历'}).click()
  await click(page, '我已了解，进入情境')
  await explain(page)
  await click(page, '看看这300元怎么领取', '确认收取退款300元（模拟）', '确认模拟选择')
  await finish(page)
  await neutralResult(page, '70 / 100 分', '办理完成，核查不足')
  await expect(page.locator('.total-score-value')).toHaveText('80 分')
  await expect(page.locator('.score-progress')).toContainText('已计分 1 / 4 段经历')
})
