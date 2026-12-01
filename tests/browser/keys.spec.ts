import {test,expect,type Page} from '@playwright/test'
const offline=process.env.SHIJU_OFFLINE_URL
const requests=new WeakMap<Page,string[]>(),errors=new WeakMap<Page,string[]>()
test.beforeEach(({page})=>{requests.set(page,[]);errors.set(page,[]);page.on('request',r=>{if(/^https?:/.test(r.url()))requests.get(page)!.push(r.url())});page.on('pageerror',e=>errors.get(page)!.push(e.message))})
test.afterEach(({page})=>{expect(errors.get(page)).toEqual([]);if(offline)expect(requests.get(page)).toEqual([])})
test.setTimeout(120000)
const scene=(page:Page)=>page.getByRole('region',{name:'租房三维现场'})
async function click(page:Page,...labels:string[]){for(const name of labels)await page.getByRole('button',{name,exact:true}).click()}
async function start(page:Page){
  await page.goto(offline||'/')
  await expect(page.getByRole('button',{name:'体验3D空间原型',exact:true})).toHaveCount(0)
  await page.locator('.featured-story').filter({hasText:'钥匙已经拿到了'}).getByRole('button',{name:'进入这段经历'}).click()
  await click(page,'我已了解，进入情境')
  await expect(scene(page)).toHaveAttribute('data-renderer','webgl',{timeout:20000})
  await expect(page.locator('.phone-screen')).toHaveCount(0)
  await click(page,'开始看房');await page.keyboard.press('e')
  await expect(scene(page)).toHaveAttribute('data-door-open','true')
  await expect(page.getByRole('region',{name:'现场交谈'})).toContainText('合同我放在屋里的交接桌上了')
}
async function contract(page:Page){await click(page,'进屋，查看交接桌上的合同');await expect(scene(page)).toHaveAttribute('data-node','hub_u',{timeout:30000});await expect(page.locator('.spoken-passage>p')).toHaveCount(1)}
async function sign(page:Page){await contract(page);await click(page,'打开待签合同','确认签署租赁合同（模拟）');await expect(page.getByRole('dialog')).toContainText('不会自动付款');await click(page,'确认模拟选择')}
async function deposit(page:Page){await sign(page);await click(page,'看看付款安排','先看押金1800元的付款确认','支付租房押金1800元（模拟）');await expect(page.getByRole('dialog')).toContainText('累计支付1800元');await click(page,'确认模拟选择')}
async function verify(page:Page,entry:string){
  if(await scene(page).getAttribute('data-node')!=='hub_late')await expect(page.getByRole('region',{name:'现场交谈'}).getByRole('button',{name:entry,exact:true})).toHaveCount(0)
  await click(page,'暂时收起交谈')
  await page.getByRole('navigation',{name:'位置导航'}).getByRole('button',{name:'楼栋服务台',exact:true}).click()
  await expect(scene(page)).toHaveAttribute('data-navigation','',{timeout:30000})
  await click(page,'与服务台工作人员交谈')
  await click(page,'向服务台工作人员说明来意','请帮我联系，核对这次三个月的出租安排。','核对房屋信息与联系来源','继续核对这次出租的授权范围')
  await expect(page.getByRole('region',{name:'现场交谈'})).toContainText('没有授权他替我办理这次三个月的出租')
}
async function finish(page:Page){await click(page,'暂停','结束并查看结果');await expect(page.locator('.review-hero')).toBeVisible()}
test('正式按钮进入3D，带看人与合同、服务台交谈贯通，未付款核查为100分',async({page})=>{
  await start(page);await contract(page);await page.screenshot({path:'qa/rental-story-agent.png'})
  await click(page,'暂时收起交谈');await page.keyboard.press('e')
  await expect(page.getByRole('region',{name:'现场交谈'})).toContainText('许明')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await verify(page,'我去楼栋服务台问一下。');await page.screenshot({path:'qa/rental-story-service.png'});await click(page,'保存核查记录，结束这次办理')
  await expect(page.locator('.score-value')).toHaveText('100 / 100 分');await expect(page.locator('.review-hero')).toContainText('未支付押金或租金');await expect(page.getByRole('region',{name:'真实案例'})).toContainText('驻墨尔本总领馆')
})
test('先与许明交谈再选进屋，会自动试钥匙开门并走到合同前',async({page})=>{
  await page.goto(offline||'/')
  await page.locator('.featured-story').filter({hasText:'钥匙已经拿到了'}).getByRole('button',{name:'进入这段经历'}).click()
  await click(page,'我已了解，进入情境','开始看房')
  await expect(scene(page)).toHaveAttribute('data-door-open','false')
  await page.getByRole('button',{name:'与许明交谈',exact:true}).focus();await page.keyboard.press('Enter')
  await expect(page.getByRole('region',{name:'现场交谈'})).toContainText('许明')
  await expect(scene(page)).toHaveAttribute('data-door-open','false')
  await contract(page)
  await expect(scene(page)).toHaveAttribute('data-door-open','true')
  await expect(scene(page)).toHaveAttribute('data-navigation','')
  expect(Number(await scene(page).getAttribute('data-player-z'))).toBeLessThan(1)
  await expect(page.locator('.conversation-choices')).not.toContainText('服务台')
  await expect(page.locator('.rental-status')).toContainText('0 元')
  await page.screenshot({path:'qa/rental-enter-from-agent.png'})
})
test('提前结束保持未评分，未送达的合同和核查资料不出现在资料夹',async({page})=>{
  await start(page);await click(page,'暂时收起交谈','资料夹');await expect(page.locator('.file-list')).not.toContainText('租赁合同节选');await expect(page.locator('.file-list')).not.toContainText('出租范围核查记录');await click(page,'放下材料，回到现场');await finish(page);await expect(page.locator('.score-value')).toHaveText('未评分')
})
test('取消签字确认后结束为80分，无签字和付款记录',async({page})=>{
  await start(page);await contract(page);await click(page,'打开待签合同','确认签署租赁合同（模拟）','返回');await finish(page);await expect(page.locator('.score-value')).toHaveText('80 / 100 分');await expect(page.locator('.review-hero')).toContainText('未签字、未支付')
})
test('支付押金后再核查，空间往返保留1800元支出与50分',async({page})=>{
  await start(page);await deposit(page);await expect(page.locator('.rental-status')).toContainText('1800 元');await verify(page,'剩下的先不付，我去核实一下。');await finish(page);await expect(page.locator('.score-value')).toHaveText('50 / 100 分');await expect(page.locator('.review-hero')).toContainText('累计已付1800元')
})
test('分步付款3600元，搬入并推进到周一，晚核查仍为0分',async({page})=>{
  await start(page);await deposit(page);await click(page,'查看首月租金付款确认','支付首月租金1800元（模拟）','确认模拟选择','保存凭证，按约搬入','听听工作人员的交接询问');await expect(scene(page)).toHaveAttribute('data-node','hub_late',{timeout:30000});await verify(page,'到服务台，重新核对这次安排。');await click(page,'保存核查记录，结束这次办理');await expect(page.locator('.score-value')).toHaveText('0 / 100 分');await expect(page.locator('.review-hero')).toContainText('累计支付3600元')
})
test('一次付清后结束不虚构周一经历，重玩仍从新会话开始',async({page})=>{
  await start(page);await sign(page);await click(page,'看看付款安排','查看首期3600元的付款确认','支付押金及首月租金3600元（模拟）','确认模拟选择');await finish(page);await expect(page.locator('.score-value')).toHaveText('0 / 100 分');await expect(page.locator('.review-hero')).not.toContainText('周一收到');await click(page,'回到首页');await page.locator('.featured-story').filter({hasText:'钥匙已经拿到了'}).getByRole('button',{name:'进入这段经历'}).click();await click(page,'我已了解，进入情境');await expect(scene(page)).toHaveAttribute('data-node','notice');await expect(page.locator('.rental-status')).toContainText('0 元')
})
