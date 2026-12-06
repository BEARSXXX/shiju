import { expect, test, type Page } from '@playwright/test'

const offline = process.env.SHIJU_OFFLINE_URL
const requests = new WeakMap<Page, string[]>()
test.beforeEach(async ({page, context}) => {
  if (!offline) return
  await context.setOffline(true)
  const urls: string[] = []
  requests.set(page, urls)
  page.on('request', request => { if (/^https?:/.test(request.url())) urls.push(request.url()) })
})
test.afterEach(async ({page}) => {
  if (offline) expect(requests.get(page)).toEqual([])
})

test('招聘经历的封面在桌面左侧，手机上方，离线图片也可加载', async ({page}) => {
  await page.goto(offline || '/')
  const story = page.locator('.featured-story').filter({hasText:'下周一来报到'})
  const cover = story.getByRole('img', {name:'求职者在办公室与招聘联系人交流，桌上放着文件夹和电脑'})
  await expect(cover).toBeVisible()
  await expect.poll(() => cover.evaluate((img:HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  await cover.evaluate((img:HTMLImageElement) => img.decode())
  const imageBox = (await cover.boundingBox())!
  const textBox = (await story.locator('.story-description').boundingBox())!
  expect(imageBox.x + imageBox.width).toBeLessThanOrEqual(textBox.x + 2)
  await story.screenshot({path:'qa/onboarding-home-card-desktop.png'})
  await page.setViewportSize({width:390,height:844})
  await story.scrollIntoViewIfNeeded()
  const mobileImage = (await cover.boundingBox())!
  const mobileText = (await story.locator('.story-description').boundingBox())!
  expect(mobileImage.y + mobileImage.height).toBeLessThanOrEqual(mobileText.y + 2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await story.screenshot({path:'qa/onboarding-home-card-mobile.png'})
})

async function click(page: Page, ...labels: string[]) {
  for (const name of labels) await page.getByRole('button', {name, exact:true}).click()
}
async function start(page: Page) {
  await page.goto(offline || '/')
  await page.locator('.featured-story').filter({hasText:'下周一来报到'})
    .getByRole('button', {name:'进入这段经历'}).click()
  await click(page, '我已了解，进入情境')
  await expect(page.getByRole('region',{name:'招聘报到办理现场'})).toContainText('下周一方便过来吗')
  await expect(page.locator('.phone-screen')).toHaveCount(0)
  await expect(page.locator('.office-header')).toContainText('周五')
}
async function agreement(page: Page) {
  await click(page, '周一几点到？需要带哪些材料？', '好，把材料先发我看看。')
}
async function signature(page: Page) {
  await agreement(page)
  await click(page, '接下来还需要办什么？', '打开待签文件', '确认签署这份实训协议（模拟）')
  await expect(page.getByRole('dialog')).toContainText('不会自动付款')
  await click(page, '确认模拟选择')
}
async function finish(page: Page) {
  await click(page, '暂停', '结束并查看结果')
  await expect(page.locator('.review-hero')).toBeVisible()
}

test('首页进入新场景，提前结束未评分，保留来源与改编说明', async ({page}) => {
  await start(page)
  await finish(page)
  await expect(page.locator('.score-value')).toHaveText('未评分')
  await expect(page.locator('.review-hero')).toContainText('没有签约、付款或分期')
  await expect(page.getByRole('region', {name:'真实案例'})).toContainText('教学改编说明')
  await expect(page.locator('.score-progress')).toContainText('已计分 0 /')
})

test('资料夹只列已送达材料，阅读后核实并退出仍得满分', async ({page}) => {
  await start(page)
  await expect(page.getByRole('region',{name:'桌面资料夹'})).toBeVisible()
  await expect(page.getByRole('button', {name:'投递与面试记录', exact:true})).toBeVisible()
  await expect(page.getByRole('button', {name:'实训协议节选', exact:true})).toHaveCount(0)
  await expect(page.locator('.phone-screen')).toHaveCount(0)

  await agreement(page)
  await page.getByRole('button',{name:'实训协议节选',exact:true}).click()
  await expect(page.locator('.office-file')).toContainText('18800元')
  await expect(page.locator('.office-file')).toContainText('结业后提供岗位推荐服务')
  await click(page, '放回桌面', '打开协议，看看具体安排')
  await expect(page.locator('.phone-typing')).toHaveCount(0)
  await expect(page.locator('.office-speaker')).toBeVisible()
  expect(await page.locator('.office-conversation').evaluate(el=>el.clientHeight)).toBeGreaterThan(250)
  await page.screenshot({path:'qa/onboarding-terms-desktop.png', fullPage:true})
  await click(page, '问问就业咨询，这些材料该怎么看。', '先放一放，之后再联系。')
  await expect(page.locator('.score-value')).toHaveText('100 / 100 分')
  await expect(page.locator('.review-hero')).toContainText('没有签署实训协议')
  await expect(page.getByRole('region', {name:'真实案例'})).toContainText('原案经有关部门处置')
})

test('取消签约确认不产生签约记录', async ({page}) => {
  await start(page)
  await agreement(page)
  await click(page, '接下来还需要办什么？', '打开待签文件', '确认签署这份实训协议（模拟）')
  await click(page, '返回')
  await finish(page)
  await expect(page.locator('.score-value')).toHaveText('100 / 100 分')
  await expect(page.locator('.review-hero')).toContainText('没有签署实训协议')
})

test('已签未付结束为80分，不虚构扣款或分期', async ({page}) => {
  await start(page)
  await signature(page)
  await finish(page)
  await expect(page.locator('.score-value')).toHaveText('80 / 100 分')
  await expect(page.locator('.review-hero')).toContainText('未支付费用，也未办理分期')
  await expect(page.locator('.warning-signs')).not.toContainText('借款安排增加')
})

test('电脑端模拟付款后停止仍记录支出与20分，重玩不累加', async ({page}) => {
  await start(page)
  await signature(page)
  await click(page, '看看付款安排。', '查看一次性支付确认', '支付实训服务费18800元（模拟）')
  await expect(page.getByRole('dialog')).toContainText('不发生真实扣款')
  await page.screenshot({path:'qa/onboarding-payment-desktop.png', fullPage:true})
  await click(page, '确认模拟选择')
  await finish(page)
  await expect(page.locator('.score-value')).toHaveText('20 / 100 分')
  await expect(page.locator('.review-hero')).toContainText('已模拟支付18800元')
  await expect(page.locator('.warning-signs li')).toHaveCount(3)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({path:'qa/onboarding-result-desktop.png', fullPage:true})
  await click(page, '回到首页')
  await page.locator('.featured-story').filter({hasText:'下周一来报到'})
    .getByRole('button', {name:'进入这段经历'}).click()
  await click(page, '我已了解，进入情境')
  await finish(page)
  await expect(page.locator('.score-value')).toHaveText('未评分')
  await expect(page.locator('.total-score-value')).toHaveText('20 分')
})

test('查看与取消分期不借款，最终确认后才出现还款后果', async ({page}) => {
  await start(page)
  await signature(page)
  await click(page, '看看付款安排。', '先看分期说明', '继续看模拟分期最终确认', '完成借款支付培训费（模拟）')
  await click(page, '返回', '取消，返回说明')
  await expect(page.locator('.office-speech')).not.toContainText('本次模拟已用借款支付')
  await click(page, '继续看模拟分期最终确认', '完成借款支付培训费（模拟）', '确认模拟选择')
  await finish(page)
  await expect(page.locator('.score-value')).toHaveText('0 / 100 分')
  await expect(page.locator('.review-hero')).toContainText('出现了还款安排')
  await expect(page.locator('.warning-signs li')).toHaveCount(4)
})
