import { expect, test, type Page } from '@playwright/test'

const offlineEntry = process.env.SHIJU_OFFLINE_URL
const entry = offlineEntry || '/'
const networkAttempts = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page, context }) => {
  if (!offlineEntry) return
  await context.setOffline(true)
  const attempts: string[] = []
  networkAttempts.set(page, attempts)
  page.on('request', request => { if (/^https?:/.test(request.url())) attempts.push(request.url()) })
})
test.afterEach(async ({ page }) => {
  if (offlineEntry) expect(networkAttempts.get(page), 'Standalone file must never request a server').toEqual([])
})

async function choose(page: Page, ...labels: string[]) {
  for (const name of labels) await page.getByRole('button', {name, exact:true}).click()
}
async function start(page: Page) {
  await page.goto(entry)
  await expect(page.getByText('取消之后', {exact:true})).toHaveCount(0)
  await choose(page,'进入这段经历','我已了解，进入情境','拿起手机','打开买家留言')
}
async function arrangePickup(page: Page, allowProxy = true) {
  await choose(page,'还在，是道浅划痕。亮屏看字的时候不明显。','在，原盒和充电线都给你。','今天可以自提，不过我五点才方便下楼。','单元门外有排自行车，在那儿等我就行。')
  await expect(page.getByRole('log')).toContainText('请一个朋友替我取手机')
  await expect(page.getByRole('log')).toContainText('这台我看中了')
  await expect(page.locator('.quick-replies button')).toHaveText(['可以','那就改天，你本人来试机吧。'])
  await expect(page.locator('.item-strip strong')).toHaveText('¥9,300')
  if (allowProxy) await choose(page,'可以')
}
const bankSteps = ['可以，我找一下收款卡。','发送收款名片 · 尾号 0427','把手机和原盒装进纸袋','到玄关换鞋']
test('选卡和发送名片时尚未到账，付款后才可看流水',async ({page})=>{
  await start(page)
  await arrangePickup(page)
  await expect(page.getByRole('log')).toContainText('五点左右转你，银行卡对转')
  await expect(page.getByRole('log')).not.toContainText('支付账户')
  await expect(page.getByRole('button',{name:'为什么不在平台上付款？',exact:true})).toHaveCount(0)
  await choose(page,bankSteps[0])
  await expect(page.getByRole('log')).not.toContainText('支付账户')
  await expect(page.getByRole('button',{name:'收款明细'})).toHaveCount(0)
  await choose(page,bankSteps[1])
  await expect(page.getByRole('log')).toContainText('〔收款名片〕我的演练账户 · 尾号 0427')
  await expect(page.getByRole('button',{name:'收款明细'})).toHaveCount(0)
  await choose(page,bankSteps[2])
  await expect(page.getByRole('log')).toContainText('他快到了，说是在停自行车的那边等你。')
  await expect(page.getByRole('button',{name:'收款明细'})).toHaveCount(0)
  await choose(page,bankSteps[3])
  await expect(page.locator('.ledger-notice')).toContainText('我的银行')
  await expect(page.getByRole('log')).not.toContainText('尾号 0427 的账户有一笔新入账')
  const notice = page.locator('.ledger-notice')
  const status = await page.locator('.status-bar').boundingBox()
  const chatHeader = await page.locator('.mobile-bar').boundingBox()
  await expect.poll(async () => {
    const box = await notice.boundingBox()
    return !!box && !!status && !!chatHeader && box.y >= status.y + status.height - 1 && box.y + box.height <= chatHeader.y + 1
  }).toBe(true)
  await expect.poll(()=>page.getByRole('log').evaluate(el=>el.scrollHeight-el.scrollTop-el.clientHeight)).toBeLessThan(2)
  await page.locator('.phone-screen').screenshot({path:'qa/bank-notice.png'})
  await choose(page,'收款明细')
  await expect(notice).toHaveCount(0)
  await expect(page.locator('.app-body')).toContainText('于*')
  await expect(page.locator('dt').filter({hasText:'付款方户名'}).locator('..').locator('dd')).toHaveText('于*')
  await expect(page.locator('.app-body')).toContainText('我的演练账户 · 尾号 0427')
  await expect(page.locator('.app-body h2')).toHaveText('+ ¥10,000.00')
})

test('选卡后也可以改走平台订单',async ({page})=>{
  await start(page)
  await arrangePickup(page)
  await choose(page,bankSteps[0],'还是在平台下单吧。','我还是走平台，你下单付款了我再交。','今天先收起手机')
  await expect(page.locator('.review-hero')).toContainText('没有发生款项往来')
  await expect(page.locator('.score-value')).toContainText('85 / 100')
})

async function downstairs(page: Page) {
  await start(page)
  await arrangePickup(page)
  await choose(page,...bankSteps,'拿上手机，下楼见面','你好，是山禾请你来取手机的吗？')
  await expect(page.locator('.speech.light b')).toHaveText('浅夹克男子')
  await expect(page.locator('.person-caption')).toHaveText('浅夹克男子')
  await expect(page.locator('.courtyard')).toHaveAttribute('data-view','first-person')
  await expect(page.locator('.scene-stage.courtyard')).toHaveAttribute('data-renderer','three')
  await expect(page.locator('.seller-line')).toContainText('你好，是山禾请你来取手机的吗？')
}
test('同城卖家核对代取人的身份后暂缓交接', async ({page})=>{
  await downstairs(page)
  const responses = page.getByRole('group',{name:'你接下来说'}).getByRole('button')
  const rows = await responses.evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().toJSON()))
  expect(rows.length).toBeGreaterThan(2)
  expect(rows.every((row,i)=>row.x===rows[0].x && row.width===rows[0].width && (!i || row.top>=rows[i-1].bottom-1))).toBe(true)
  await page.screenshot({path:'qa/courtyard-choices.png'})
  await choose(page,'是这台，你看一眼。')
  await expect(page.locator('.speech')).toContainText('跟山禾照片里那个位置对得上')
  await expect(page.locator('.courtyard .scene-visual')).toHaveAccessibleName(/手机拿在手里给对方看/)
  await expect(page.locator('.courtyard')).toHaveAttribute('data-handset-visible','true')
  await expect(page.locator('.courtyard')).toHaveAttribute('data-parcel-holder','seller')
  await choose(page,'他跟你提过这台手机卖多少钱吗？','是山禾请你来取手机的？','他跟你说的是哪台手机？')
  await expect(page.locator('.speech b')).toHaveText('浅夹克男子')
  await page.screenshot({path:'qa/courtyard-desktop.png'})
  await choose(page,'那这笔钱是你转的吗？','手机我先收着。我得问问银行这笔入账。')
  await expect(page.locator('.score-value')).toContainText('65 / 100')
  await expect(page.locator('.earned-title strong')).toHaveText('冷静行家')
  await expect(page.locator('.review-hero')).toContainText('入账待核实')
})
for(const [choice,headline] of [
  ['手机你先带回去。那七百块，我得先跟付款人核对。','手机已被取走'],
  ['行，那七百我现在转给你。','手机和700元都已交出'],
  ['手机我先留着，那七百我转给你。','手机在，700元已交出'],
] as const) {
  test(choice,async ({page})=>{
    await downstairs(page)
    await choose(page,'嗯，手机带下来了。')
    await expect(page.locator('.speech')).toContainText('多出的七百块，让你转给我')
    await expect(page.locator('.meeting-picture').getByRole('button',{name:'交出纸袋',exact:true})).toHaveCount(0)
    if(choice==='手机我先留着，那七百我转给你。') {
      await choose(page,'手机先放我这儿。咱们说说那七百块。')
    } else {
      await choose(page,'都装好了，给你。')
      await expect(page.locator('.seller-line')).toContainText('都装好了，给你。')
      await expect(page.getByRole('status')).toHaveText('对方已接过纸袋')
      await expect(page.locator('.courtyard')).toHaveAttribute('data-parcel-holder','friend')
      await expect(page.getByRole('button',{name:'都装好了，给你。'})).toHaveCount(0)
      if(choice==='手机你先带回去。那七百块，我得先跟付款人核对。'){
        await expect(page.locator('.courtyard')).toHaveAttribute('data-handset-visible','false')
        await page.screenshot({path:'qa/courtyard-handover.png'})
      }
    }
    await choose(page,choice)
    if(choice==='手机你先带回去。那七百块，我得先跟付款人核对。') {
      await expect(page.locator('.speech')).toContainText('只带手机回去')
      await expect(page.locator('.seller-line')).toContainText(choice)
      await expect(page.locator('.courtyard')).toHaveAttribute('data-parcel-holder','friend')
      await choose(page,'对，只带手机。钱我会跟原付款人核对，你回去跟山禾说一声。')
      await expect(page.locator('.score-value')).toHaveText('10 / 100 分')
      await expect(page.locator('.review-hero h1')).toHaveText('部分止损')
      await expect(page.locator('.review-hero')).toContainText('拎着纸袋回去了')
    } else {
      await expect(page.locator('.score-value')).toHaveText('0 / 100 分')
  await expect(page.locator('.earned-title strong')).toHaveText('初入情境')
    }
    await expect(page.locator('.review-hero')).toContainText(headline)
  })
}
test('手机视口查看入账，再当面问付款人',async ({page})=>{
  await page.setViewportSize({width:360,height:640})
  await start(page)
  await expect(page.getByRole('button',{name:'收款明细'})).toHaveCount(0)
  await choose(page,'还在。是划痕，你是担心那块触屏不好用吗？','我用着正常。你看机的时候也可以自己试试。','嗯，原盒和线都一起给。','今天可以自提，不过我五点才方便下楼。','单元门外有排自行车，在那儿等我就行。','可以',...bankSteps,'收款明细')
  await expect(page.locator('.app-body')).toContainText('于*')
  await expect(page.locator('.app-body h2')).toHaveText('+ ¥10,000.00')
  await choose(page,'返回买家会话','说好九千三，怎么多了七百？')
  await expect(page.getByRole('log')).toContainText('见到我朋友，转给他就行')
  await choose(page,'带上手机，当面谈','你好，是山禾请你来取手机的吗？','嗯，手机带下来了。','给我转钱的人姓于，你认识吗？')
  await expect(page.locator('.speech')).toContainText('我不知道是谁付的钱')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:'qa/courtyard-mobile.png',fullPage:true})
  await choose(page,'那我先不交了，我找银行核对一下。')
  await expect(page.locator('.score-value')).toContainText('80 / 100')
  await expect(page.locator('.earned-title strong')).toHaveText('识局高手')
})
test('线上坚持通过订单交易，无需下楼',async ({page})=>{
  await start(page)
  await arrangePickup(page)
  await choose(page,'看好以后在平台拍吧，我收到订单再交。','我还是走平台，你下单付款了我再交。','今天先收起手机')
  await expect(page.locator('.review-hero')).toContainText('双方没有发生款项往来')
  await expect(page.locator('.score-value')).toContainText('95 / 100')
})

test('周五改约，周六查看消息、收款和面交后照常计分',async ({page})=>{
  await start(page)
  await choose(page,'还在，是道浅划痕。亮屏看字的时候不明显。','在，原盒和充电线都给你。','今天没时间，明天吧。')
  await expect(page.getByRole('log')).toContainText('可以，那就明天下午五点')
  await choose(page,'查看第二天下午的消息')
  await expect(page.getByRole('log').locator('.day')).toHaveText(['周五 · 商品会话','周六 · 商品会话'])
  await choose(page,'返回手机桌面')
  await expect(page.locator('.os-date')).toContainText('周六')
  await expect(page.locator('.os-clock')).toHaveText('16:45')
  await choose(page,'打开买家留言','方便，就在单元门外那排自行车旁边见。','可以',...bankSteps,'收款明细')
  await expect(page.locator('.app-body')).toContainText('+ ¥10,000.00')
  await choose(page,'返回买家会话','拿上手机，下楼见面','你好，是山禾请你来取手机的吗？','嗯，手机带下来了。','手机先放我这儿。咱们说说那七百块。')
  await expect(page.locator('.bar time')).toContainText('周六')
  await choose(page,'手机和钱都先放我这儿，等我问清楚银行再说。')
  await expect(page.locator('.score-value')).toContainText('20 / 100')
  await expect(page.locator('.earned-title strong')).toHaveText('观察新手')
})

test('最后交接时才留下货和钱，得到最后阶段的分数',async ({page})=>{
  await downstairs(page)
  await choose(page,'嗯，手机带下来了。','手机先放我这儿。咱们说说那七百块。','手机和钱都先放我这儿，等我问清楚银行再说。')
  await expect(page.locator('.score-value')).toContainText('20 / 100')
  await expect(page.getByText(/你首次选择了/)).toContainText('手机和钱都先放我这儿，等我问清楚银行再说。')
})

test('早先问过差额，交袋后改口转账，得零分',async ({page})=>{
  await start(page)
  await arrangePickup(page)
  await choose(page,...bankSteps,'收款明细','返回买家会话','说好九千三，怎么多了七百？','带上手机，当面谈','你好，是山禾请你来取手机的吗？','嗯，手机带下来了。','手机先放我这儿。咱们说说那七百块。','都装好了，给你。','手机你先带回去。那七百块，我得先跟付款人核对。','那好吧，七百也转给你。')
  await expect(page.locator('.score-value')).toHaveText('0 / 100 分')
})
test('暂停、退出和重新开始',async ({page})=>{
  await start(page)
  await choose(page,'暂停','继续体验','暂停','退出本次，回到首页','进入这段经历','我已了解，进入情境','拿起手机','打开买家留言','暂缓交易')
  await expect(page.locator('.review-hero')).toContainText('你暂缓了交易')
  await expect(page.locator('.review-hero')).toContainText('没有入账')
})

test('门口可读对方的消息，再用自己的流水追问付款人', async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  await downstairs(page)
  await choose(page,'嗯，手机带下来了。','能给我看一下山禾发给你的消息吗？')
  const chat = page.getByRole('region',{name:'和山禾的聊天'})
  await expect(chat).toContainText('照片发你了')
  await choose(page,'取手机的消息我看到了。那七百是谁托你收的？')
  const question = '我看了入账明细，付款人姓于。你知道是谁吗？'
  await expect(page.getByRole('button',{name:question})).toHaveCount(0)
  await choose(page,'查看我的手机','关闭到账通知','我的银行')
  await expect(page.locator('.ledger-notice')).toHaveCount(0)
  await page.getByRole('button',{name:/转账入账/}).click()
  await expect(page.locator('.app-body')).toContainText('于*')
  await choose(page,'回到现场',question,'那我先不交了，我找银行核对一下。')
  await expect(page.locator('.score-value')).toContainText('50 / 100')
  await expect(page.getByRole('region',{name:'真实案例'})).toContainText('三笔转出共7万元')
})

test('交接前仍能从口袋里的手机问买家，暂停后已入账的款项仍待处理', async ({page})=>{
  await downstairs(page)
  await choose(page,'嗯，手机带下来了。','手机先放我这儿。咱们说说那七百块。','查看我的手机','消息','给山禾发消息')
  await expect(page.getByRole('log')).toContainText('我在，你说。')
  await choose(page,'我这边没看到你下单，你在平台付款了吗？','暂缓交易')
  await expect(page.locator('.review-hero')).toContainText('账户已经收到10000元')
})

for (const loseSession of [false, true]) {
test('认机后回平台核对订单 · '+(loseSession?'服务端会话丢失':'正常会话'),async ({page})=>{
  test.skip(Boolean(offlineEntry && loseSession), 'Offline mode has no server session to lose')
  const creation=!offlineEntry ? page.waitForResponse(r=>r.url().endsWith('/api/sessions') && r.request().method()==='POST') : null
  await start(page)
  const initial=creation ? await (await creation).json() : null
  await expect(page.getByRole('log')).toContainText('是反光还是划痕')
  await expect(page.getByRole('button',{name:'今天没时间，明天吧。',exact:true})).toHaveCount(0)
  await page.locator('.item-strip').click()
  await expect(page.locator('.listing-photo')).toBeVisible()
  await choose(page,'返回买家会话','还在。是划痕，你是担心那块触屏不好用吗？','正常。我刚从那个角往下拉，通知栏能拉出来。','有线，没有充电头。你需要头的话得自己配。','对，手机连盒子和线，一共九千三。','今天可以自提，不过我五点才方便下楼。','单元门外有排自行车，在那儿等我就行。','可以','看好以后在平台拍吧，我收到订单再交。','我还是走平台，你下单付款了我再交。','对，就是那个门。你这边下单了吗？','可以当面看，手机我拿着。','拿上纸袋，下楼碰面','你看，照片里那道浅印子在这儿。')
  await expect(page.locator('.speech')).toContainText('右上角也有这么一道印子')
  await expect(page.locator('.courtyard')).toHaveAttribute('data-parcel-holder','seller')
  if (loseSession) expect((await page.request.delete('/api/sessions/'+initial.id)).status()).toBe(204)
  await choose(page,'对上了。我先看一下订单。','你稍等，我问问山禾下单了没有。','碰上了。你下单了吗？我这边没看到订单。')
  await expect(page.getByRole('log')).toContainText('还没下单')
  await choose(page,'你先在平台下单付款，我再交手机。','你在平台下单付款了，我就把手机给他。','收起手机和原盒')
  await expect(page.locator('.review-hero')).toContainText('双方没有发生款项往来')
})
}

test('改约本人面交，自提前结束',async ({page})=>{
  await start(page)
  await arrangePickup(page,false)
  await choose(page,'那就改天，你本人来试机吧。','把手机收好，结束这次联系')
  await expect(page.locator('.review-hero')).toContainText('已改约本人面交')
  await expect(page.locator('.score-value')).toContainText('100 / 100')
  await expect(page.locator('.review-hero')).toContainText('没有发生款项往来')
})

test('新版本不再匹配时，离开失效现场并可重新开始',async ({page})=>{
  test.skip(Boolean(offlineEntry), 'Requires a server version change')
  const creation=page.waitForResponse(r=>r.url().endsWith('/api/sessions') && r.request().method()==='POST')
  await downstairs(page)
  const initial=await (await creation).json()
  await page.request.delete('/api/sessions/'+initial.id)
  await page.route('**/api/sessions',async route=>{
    const res=await route.fetch()
    await route.fulfill({response:res,json:{...await res.json(),case_version:'changed'}})
  },{times:1})
  await choose(page,'嗯，手机带下来了。')
  await expect(page.getByRole('alert')).toContainText('请重新进入案例')
  await choose(page,'进入这段经历','我已了解，进入情境','拿起手机','打开买家留言')
  await expect(page.getByRole('log')).toContainText('反光还是划痕')
})

async function askPaymentDownstairs(page: Page) {
  await start(page)
  await arrangePickup(page)
  await choose(page,'看好以后在平台拍吧，我收到订单再交。','可以先看看机器，成交我只认平台订单。',
    '拿上纸袋，下楼碰面','你看，照片里那道浅印子在这儿。','对上了。我先看一下订单。',
    '你稍等，我问问山禾下单了没有。','碰上了。你下单了吗？我这边没看到订单。')
  await expect(page.getByRole('log')).toContainText('还没下单')
  await expect(page.getByRole('log')).not.toContainText('订单号')
}

test('楼下重新商量银行卡转账，发卡等待后才入账并按重新查证计分',async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  await askPaymentDownstairs(page)
  await expect(page.getByRole('button',{name:'收款明细'})).toHaveCount(0)
  await page.screenshot({path:'qa/pickup-payment-negotiation.png',fullPage:true})
  await choose(page,'那张银行卡不能在平台付款吗？','那就转卡吧，到账我再交。')
  await expect(page.getByRole('button',{name:'收款明细'})).toHaveCount(0)
  await choose(page,'发送收款名片 · 尾号 0427')
  await expect(page.getByRole('button',{name:'收款明细'})).toHaveCount(0)
  await choose(page,'等一会儿，查看到账通知','收款明细')
  await expect(page.locator('.app-body')).toContainText('周五 17:07')
  await expect(page.locator('.app-body h2')).toHaveText('+ ¥10,000.00')
  await expect(page.locator('.world-nav')).toContainText('单元门口')
  await choose(page,'返回买家会话','说好九千三，怎么转了一万？','我先不交手机，这笔款我得核实清楚。')
  await expect(page.locator('.score-value')).toHaveText('40 / 100 分')
  await expect(page.locator('.earned-title strong')).toHaveText('线索捕手')
  await expect(page.locator('.score-details').first()).toContainText('随后又选择了')
  await page.screenshot({path:'qa/reconsidered-score.png',fullPage:true})
})

test('同一商量节点坚持平台付款，结束前继续交涉并保留原得分',async ({page})=>{
  await askPaymentDownstairs(page)
  await choose(page,'你先在平台下单付款，我再交手机。')
  await expect(page.getByRole('log')).toContainText('再考虑一下')
  await expect(page.locator('.review-hero')).toHaveCount(0)
  await choose(page,'你在平台下单付款了，我就把手机给他。')
  await expect(page.getByRole('log')).toContainText('先不成交')
  await choose(page,'收起手机和原盒')
  await expect(page.locator('.score-value')).toHaveText('95 / 100 分')
})

test('先讨论付款方式再改为转卡，交袋后转出差额仍为零分',async ({page})=>{
  await start(page)
  await arrangePickup(page)
  await choose(page,'看好以后在平台拍吧，我收到订单再交。','银行卡也能在平台付，为什么要另转？',
    '那换张银行卡付款呢？','那就转卡吧，到账了再交手机。',
    ...bankSteps.slice(1),'拿上手机，下楼见面','你好，是山禾请你来取手机的吗？',
    '嗯，手机带下来了。','都装好了，给你。','行，那七百我现在转给你。')
  await expect(page.locator('.score-value')).toHaveText('0 / 100 分')
  await expect(page.locator('.review-hero')).toContainText('手机和700元都已交出')
})

test('到账后查平台订单，手机留言与当面回答分别显示且不借用上一轮发言',async ({page})=>{
  await downstairs(page)
  await choose(page,'嗯，手机带下来了。','你等一下，我在平台上问问山禾。')
  await expect(page.getByRole('log')).toContainText('你朋友到了，手机还在我手里。我想再问一下这笔钱。')
  await expect(page.getByRole('log')).not.toContainText('你等一下，我在平台上问问山禾。')
  await choose(page,'我这边没看到你下单，你在平台付款了吗？','返回手机桌面','闲置集市','卖出订单','返回买家会话','把自己的订单列表给取货人看')
  await expect(page.locator('.seller-line')).toContainText('你看，平台里还没有他的付款记录。')
  await expect(page.locator('.speech')).toContainText('平台里确实没有他的付款记录')
  await expect(page.locator('.speech')).not.toContainText('你这里还没收到他的付款')
  await page.screenshot({path:'qa/polish-order-after-bank.png'})
  await choose(page,'订单的事我知道了，咱们再说说怎么交。','稍等，我给山禾发条消息。','收起手机，回到交接')
  await expect(page.locator('.seller-line')).toHaveCount(0)
  await expect(page.locator('.stage-direction')).toContainText('纸袋还在你手里')
  await choose(page,'稍等，我给山禾发条消息。','返回手机桌面','我的银行')
  await page.getByRole('button',{name:/转账入账/}).click()
  await expect(page.locator('.app-body h2')).toHaveText('+ ¥10,000.00')
  await choose(page,'返回买家会话','我看了流水，付款人姓于。这笔钱是谁付的？','回到现场，跟取货人核对姓名')
  await expect(page.locator('.seller-line')).toContainText('流水里付款人姓于，你认识吗？')
  await expect(page.locator('.speech')).toContainText('我不知道是谁付的钱')
  await page.screenshot({path:'qa/polish-payer-return.png'})
  await choose(page,'那我先不交了，我找银行核对一下。')
  await expect(page.locator('.score-value')).toHaveText('50 / 100 分')
})

test('没展示手机也能核对付款，改约会收到不同答复',async ({page})=>{
  await start(page)
  await arrangePickup(page)
  await choose(page,'看好以后在平台拍吧，我收到订单再交。','可以先看看机器，成交我只认平台订单。',
    '拿上纸袋，下楼碰面','交手机之前，我们先对一下订单。','你稍等，我问问山禾下单了没有。')
  await expect(page.getByRole('log')).toContainText('我在楼下见到你朋友了，手机还在我这儿。')
  await choose(page,'碰上了。你下单了吗？我这边没看到订单。')
  await expect(page.getByRole('log')).not.toContainText('已经见到手机')
  await choose(page,'你先在平台下单付款，我再交手机。','那你另约一个能在平台成交的时间吧。')
  await expect(page.getByRole('log')).toContainText('等能在平台付款时再约，你不用特意给我留着。')
  await page.screenshot({path:'qa/polish-postpone-unseen.png'})
  await choose(page,'好，那今天先这样。')
  await expect(page.locator('.score-value')).toHaveText('95 / 100 分')
  await expect(page.locator('.review-hero')).toContainText('双方没有发生款项往来')
})

test('总分取案例最高分，不因重玩或未评分叠加，刷新后清空',async ({page})=>{
  await page.goto(entry)
  await expect(page.locator('.total-score-value')).toHaveText('0 分')
  await expect(page.locator('.earned-title strong')).toHaveText('等待点亮')
  await start(page)
  await arrangePickup(page)
  await choose(page,...bankSteps,'暂缓交易')
  await expect(page.locator('.score-value')).toHaveText('80 / 100 分')
  await expect(page.locator('.total-score-value')).toHaveText('80 分')
  await choose(page,'回到首页')
  await expect(page.locator('.score-progress')).toHaveText('已计分 1 / 1 段经历')
  await choose(page,'进入这段经历','我已了解，进入情境','拿起手机','打开买家留言')
  await arrangePickup(page)
  await choose(page,...bankSteps,'拿上手机，下楼见面','你好，是山禾请你来取手机的吗？','嗯，手机带下来了。','都装好了，给你。','行，那七百我现在转给你。')
  await expect(page.locator('.score-value')).toHaveText('0 / 100 分')
  await expect(page.locator('.warning-signs li')).toHaveCount(5)
  await expect(page.locator('.warning-signs')).toContainText('多付款，却让你把差额给取货人')
  await expect(page.locator('.total-score-value')).toHaveText('80 分')
  await expect(page.locator('.score-progress')).toHaveText('已计分 1 / 1 段经历')
  await page.screenshot({path:'qa/failure-warning-signs-desktop.png',fullPage:true})
  await choose(page,'回到首页','进入这段经历','我已了解，进入情境','拿起手机','打开买家留言','暂缓交易')
  await expect(page.locator('.score-value')).toHaveText('未评分')
  await expect(page.locator('.total-score-value')).toHaveText('80 分')
  await choose(page,'回到首页')
  await page.getByText('称号与计分规则',{exact:true}).click()
  await expect(page.locator('.title-levels li')).toHaveCount(5)
  await page.screenshot({path:'qa/score-titles-home.png',fullPage:true})
  expect(await page.evaluate(()=>localStorage.getItem('shiju-history'))).toBeNull()
  await page.reload()
  await expect(page.locator('.total-score-value')).toHaveText('0 分')
  await expect(page.locator('.score-progress')).toHaveText('已计分 0 / 1 段经历')
})

test('未付款便交机的失败页只列对应疑点，手机尺寸可阅读',async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  await start(page)
  await arrangePickup(page)
  await choose(page,'看好以后在平台拍吧，我收到订单再交。','可以先看看机器，成交我只认平台订单。',
    '拿上纸袋，下楼碰面','你看，照片里那道浅印子在这儿。','都装好了，给你。','袋子你拿好，到了跟山禾说一声。')
  await expect(page.locator('.warning-signs li')).toHaveCount(3)
  await expect(page.locator('.warning-signs')).toContainText('没有确认付款，手机就交出去了')
  await expect(page.locator('.warning-signs')).not.toContainText('10000')
  await expect(page.locator('.earned-title strong')).toHaveText('初入情境')
  await expect(page.locator('.score-progress')).toHaveText('已计分 1 / 1 段经历')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:'qa/unpaid-warning-signs-mobile.png',fullPage:true})
})

test('多个案例分别计最高分，称号按平均分而非总分（隔离接口样例）',async ({page})=>{
  test.skip(Boolean(offlineEntry), 'Synthetic HTTP fixture is covered by server tests')
  // Only the browser sees a second case and controlled results; no new case is published.
  const attemptedCases = new Map<string,string>()
  let awarded = 60
  await page.route('**/api/cases',async route=>{
    const response=await route.fetch(), cases=await response.json()
    await route.fulfill({response,json:[...cases,{...cases[0],id:'qa-second',title:'第二段测试经历'}]})
  })
  await page.route('**/api/sessions',async route=>{
    const selected=route.request().postDataJSON().case_id
    const response=await route.fetch({postData:JSON.stringify({case_id:'extra-700'})})
    const session=await response.json()
    attemptedCases.set(session.id,selected)
    await route.fulfill({response,json:{...session,case_id:selected}})
  })
  await page.route('**/api/sessions/*/actions',async route=>{
    const response=await route.fetch(), data=await response.json()
    await route.fulfill({response,json:{...data,result:{...data.result,case_id:attemptedCases.get(data.id),score:awarded,verdict:'success'}}})
  })
  await page.goto(entry)
  for (const [title,score,total,count,rank] of [
    ['五点，楼下见',60,60,1,'冷静行家'],
    ['第二段测试经历',100,160,2,'识局高手'],
    ['第二段测试经历',20,160,2,'识局高手'],
    ['五点，楼下见',80,180,2,'识局高手'],
  ] as const) {
    awarded=score
    await page.locator('.featured-story').filter({hasText:title}).getByRole('button',{name:'进入这段经历'}).click()
    await choose(page,'我已了解，进入情境','拿起手机','打开买家留言','暂缓交易')
    await expect(page.locator('.total-score-value')).toHaveText(total+' 分')
    await expect(page.locator('.score-progress')).toHaveText('已计分 '+count+' / 2 段经历')
    await expect(page.locator('.earned-title strong')).toHaveText(rank)
    await choose(page,'回到首页')
  }
})

test('选择平台付款后再显示付款原因追问', async ({page})=>{
  await start(page)
  await arrangePickup(page)
  await expect(page.getByRole('log')).not.toContainText('支付账户')
  await expect(page.getByRole('button',{name:'为什么不在平台上付款？',exact:true})).toHaveCount(0)
  await expect(page.getByRole('button',{name:'银行卡也能在平台付，为什么要另转？',exact:true})).toHaveCount(0)
  await choose(page,'看好以后在平台拍吧，我收到订单再交。')
  await expect(page.getByRole('button',{name:'银行卡也能在平台付，为什么要另转？',exact:true})).toBeVisible()
  await choose(page,'银行卡也能在平台付，为什么要另转？')
  await expect(page.getByRole('log')).toContainText('我之前付款时，那个支付账户就提示受限')
  await choose(page,'我还是走平台，你下单付款了我再交。','今天先收起手机')
  await expect(page.locator('.score-value')).toContainText('95 / 100')
})

test('3D 房间可行走，桌子阻挡角色，拿起放下手机不丢对话',async({page})=>{
  await page.goto(entry)
  await choose(page,'进入这段经历','我已了解，进入情境')
  const room=page.locator('.scene-stage.room')
  await expect(room).toHaveAttribute('data-renderer','three')
  await expect.poll(async()=>Number(await room.getAttribute('data-frames'))).toBeGreaterThan(2)
  const startZ=Number(await room.getAttribute('data-player-z'))
  await room.locator('canvas').focus()
  await page.keyboard.down('w')
  await expect.poll(async()=>Number(await room.getAttribute('data-player-z'))).toBeLessThan(startZ-.3)
  await page.waitForTimeout(1800)
  await page.keyboard.up('w')
  const stoppedZ=Number(await room.getAttribute('data-player-z'))
  expect(stoppedZ).toBeGreaterThanOrEqual(.60)
  expect(stoppedZ).toBeLessThan(.75)
  await page.keyboard.press('e')
  await choose(page,'打开买家留言')
  await expect(page.getByRole('log')).toContainText('山')
  await choose(page,'放下手机')
  await expect(room).toHaveAttribute('data-player-z',stoppedZ.toFixed(3))
  await page.keyboard.down('s')
  await expect.poll(async()=>Number(await room.getAttribute('data-player-z'))).toBeGreaterThan(stoppedZ+.2)
  await page.keyboard.up('s')
  await choose(page,'拿起手机')
  await expect(page.getByRole('log')).toBeVisible()
  await expect(page.locator('.phone-screen')).toBeVisible()
})

test('屏幕方向按钮可持续行走，松开后停下，暂停也停止',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.goto(entry)
  await choose(page,'进入这段经历','我已了解，进入情境')
  const room=page.locator('.scene-stage.room'),right=page.getByRole('button',{name:'向右走',exact:true})
  const before=Number(await room.getAttribute('data-player-x'))
  const box=await right.boundingBox()
  await page.mouse.move(box!.x+box!.width/2,box!.y+box!.height/2)
  await page.mouse.down()
  await expect.poll(async()=>Number(await room.getAttribute('data-player-x'))).toBeGreaterThan(before+.2)
  await page.mouse.up()
  await expect(room).toHaveAttribute('data-moving','false')
  const x=await room.getAttribute('data-player-x')
  await page.waitForTimeout(200)
  await expect(room).toHaveAttribute('data-player-x',x!)
  await choose(page,'暂停')
  const frames=await room.getAttribute('data-frames')
  await page.waitForTimeout(200)
  await expect(room).toHaveAttribute('data-frames',frames!)
  await page.getByRole('button',{name:'继续体验'}).click()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:'qa/3d-room-mobile.png'})
})

test('楼下走动后回到交谈，交袋会在 3D 中转移物品归属',async({page})=>{
  await downstairs(page)
  await choose(page,'四处走走')
  const stage=page.locator('.scene-stage.courtyard')
  const initial=Number(await stage.getAttribute('data-player-x'))
  await stage.locator('canvas').focus()
  await page.keyboard.down('s')
  await expect.poll(async()=>Number(await stage.getAttribute('data-player-x'))).toBeLessThan(initial-.3)
  await page.keyboard.up('s')
  await choose(page,'回到交谈')
  await expect(page.getByRole('group',{name:'你接下来说'})).toBeVisible()
  await choose(page,'嗯，手机带下来了。','都装好了，给你。')
  await expect(stage).toHaveAttribute('data-parcel-holder','moving')
  await expect(stage).toHaveAttribute('data-parcel-holder','friend')
  await page.screenshot({path:'qa/3d-handover.png'})
})

test('WebGL 不可用仍可完成原有剧情',async({page})=>{
  await page.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(kind:string,...args:any[]){
      if(kind==='webgl2'||kind==='webgl'||kind==='experimental-webgl')return null
      return (original as any).apply(this,[kind,...args])
    } as any
  })
  await start(page)
  await expect(page.locator('.scene-stage.room')).toHaveAttribute('data-renderer','fallback')
  await arrangePickup(page)
  await choose(page,...bankSteps,'拿上手机，下楼见面','你好，是山禾请你来取手机的吗？')
  await expect(page.locator('.scene-stage.courtyard')).toHaveAttribute('data-renderer','fallback')
  await expect(page.locator('.courtyard-art .person')).toHaveCount(2)
  await choose(page,'嗯，手机带下来了。','都装好了，给你。','行，那七百我现在转给你。')
  await expect(page.locator('.score-value')).toHaveText('0 / 100 分')
})

test('3D 上下文丢失时回退，不重开正在进行的对话',async({page})=>{
  await start(page)
  await page.locator('.scene-stage.room canvas').evaluate(el=>(el as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
  await expect(page.locator('.scene-stage.room')).toHaveAttribute('data-renderer','fallback')
  await expect(page.getByRole('log')).toBeVisible()
  await arrangePickup(page)
  await choose(page,'看好以后在平台拍吧，我收到订单再交。','我还是走平台，你下单付款了我再交。','今天先收起手机')
  await expect(page.locator('.score-value')).toContainText('95 / 100')
})

test('拿到收款消息后，可绕过书桌走到门口按 E 下楼',async({page})=>{
  await start(page)
  await arrangePickup(page)
  await choose(page,...bankSteps,'放下手机')
  const room=page.locator('.scene-stage.room')
  await room.locator('canvas').focus()
  await page.keyboard.down('d')
  await expect.poll(async()=>Number(await room.getAttribute('data-player-x')),{intervals:[50]}).toBeGreaterThan(1.62)
  await page.keyboard.up('d')
  await page.keyboard.down('w')
  await expect.poll(async()=>Number(await room.getAttribute('data-player-z')),{intervals:[50]}).toBeLessThan(-1.35)
  await page.keyboard.up('w')
  await page.keyboard.down('a')
  await expect.poll(async()=>Number(await room.getAttribute('data-player-x')),{intervals:[50]}).toBeLessThan(.95)
  await page.keyboard.up('a')
  await expect(room).toHaveAttribute('data-near-door','true')
  await expect(page.getByRole('button',{name:'E · 带上纸袋，下楼',exact:true})).toBeVisible()
  await page.screenshot({path:'qa/3d-room-door.png'})
  await page.keyboard.press('e')
  await expect(page.locator('.scene-stage.courtyard')).toHaveAttribute('data-renderer','three')
  await choose(page,'你好，是山禾请你来取手机的吗？')
  await expect(page.locator('.speech')).toContainText('我替山禾来取手机')
})

test('第一人称鼠标可左右转头、俯仰，Esc 释放后不再跟随',async({page})=>{
  await page.goto(entry)
  await choose(page,'进入这段经历','我已了解，进入情境')
  const stage=page.locator('.scene-stage.room'),canvas=stage.locator('canvas')
  await expect(stage).toHaveAttribute('data-view','first-person')
  await expect(stage).toHaveAttribute('data-camera-y','1.630')
  expect(await stage.getAttribute('data-camera-x')).toBe(await stage.getAttribute('data-player-x'))
  expect(await stage.getAttribute('data-camera-z')).toBe(await stage.getAttribute('data-player-z'))
  await page.screenshot({path:'qa/first-person-room.png'})
  const rect=await canvas.boundingBox()
  const x=rect!.x+rect!.width*.55,y=rect!.y+rect!.height*.58
  const yaw=Number(await stage.getAttribute('data-yaw')),pitch=Number(await stage.getAttribute('data-pitch'))
  await page.mouse.click(x,y)
  await expect(stage).toHaveAttribute('data-look-locked','true')
  await page.mouse.move(x+120,y-90)
  await expect.poll(async()=>Math.abs(Number(await stage.getAttribute('data-yaw'))-yaw)).toBeGreaterThan(.1)
  await expect.poll(async()=>Number(await stage.getAttribute('data-pitch'))).toBeGreaterThan(pitch+.1)
  await page.evaluate(()=>document.dispatchEvent(new MouseEvent('mousemove',{movementY:-10000})))
  await expect(stage).toHaveAttribute('data-pitch','1.2500')
  await page.keyboard.press('Escape')
  await expect(stage).toHaveAttribute('data-look-locked','false')
  expect(await page.evaluate(()=>document.pointerLockElement===null)).toBe(true)
  const stopped=await stage.getAttribute('data-yaw')
  await page.mouse.move(x-80,y+80)
  await expect(stage).toHaveAttribute('data-yaw',stopped!)
  await choose(page,'回正视角')
  await expect(stage).toHaveAttribute('data-yaw','0.0000')
  await expect(stage).toHaveAttribute('data-pitch','-0.1800')
})

test('第一人称锁定鼠标后按 E 拿手机会自动释放',async({page})=>{
  await page.goto(entry)
  await choose(page,'进入这段经历','我已了解，进入情境')
  const stage=page.locator('.scene-stage.room')
  await stage.locator('canvas').click({position:{x:600,y:480}})
  await expect(stage).toHaveAttribute('data-look-locked','true')
  await page.keyboard.press('e')
  await expect(page.getByRole('button',{name:'打开买家留言',exact:true})).toBeVisible()
  await expect.poll(()=>page.evaluate(()=>document.pointerLockElement===null)).toBe(true)
  await choose(page,'打开买家留言')
  await expect(page.getByRole('log')).toBeVisible()
})

test('第一人称鼠标锁定不获支持时可拖动环顾',async({page})=>{
  await page.addInitScript(()=>{HTMLCanvasElement.prototype.requestPointerLock=()=>Promise.reject(new Error('disabled in this test'))})
  await page.goto(entry)
  await choose(page,'进入这段经历','我已了解，进入情境')
  const stage=page.locator('.scene-stage.room'),canvas=stage.locator('canvas')
  await expect(stage).toHaveAttribute('data-renderer','three')
  const rect=await canvas.boundingBox(),x=rect!.x+rect!.width*.55,y=rect!.y+rect!.height*.58
  await page.mouse.move(x,y);await page.mouse.down()
  await expect(page.locator('.look-help')).toHaveText('按住画面拖动环顾')
  await page.mouse.move(x+100,y+70)
  await page.mouse.up()
  await expect.poll(async()=>Number(await stage.getAttribute('data-yaw'))).toBeLessThan(-.3)
  await expect.poll(async()=>Number(await stage.getAttribute('data-pitch'))).toBeLessThan(-.4)
  await expect(stage).toHaveAttribute('data-look-locked','false')
  await choose(page,'拿起手机','打开买家留言')
  await expect(page.getByRole('log')).toBeVisible()
})

test('楼下第一人称环顾后按 E 回到交谈会释放鼠标',async({page})=>{
  await downstairs(page)
  await choose(page,'四处走走')
  const stage=page.locator('.scene-stage.courtyard'),canvas=stage.locator('canvas')
  await canvas.focus()
  const before=Number(await stage.getAttribute('data-player-x'))
  await page.keyboard.down('w')
  await expect.poll(async()=>Number(await stage.getAttribute('data-player-x')),{intervals:[50]}).toBeGreaterThan(before+.25)
  await page.keyboard.up('w')
  const box=await canvas.boundingBox()
  await page.mouse.click(box!.x+box!.width*.60,box!.y+box!.height*.5)
  await expect(stage).toHaveAttribute('data-look-locked','true')
  await page.mouse.move(box!.x+box!.width*.65,box!.y+box!.height*.45)
  await page.keyboard.press('e')
  await expect(page.getByRole('group',{name:'你接下来说'})).toBeVisible()
  await expect.poll(()=>page.evaluate(()=>document.pointerLockElement===null)).toBe(true)
  await expect(stage).toHaveAttribute('data-view','first-person')
  await expect(stage).toHaveAttribute('data-camera-y','1.630')
  await page.screenshot({path:'qa/first-person-courtyard.png'})
})
