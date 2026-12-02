import {test,expect} from '@playwright/test'
import {physicalKey} from '../../src/rental/controls'
import {distance,START} from '../../src/rental/navigation'
import {scene,dialog,enter,click,contract,closeTalk,position,offline,walkTo,greet} from './rental-helpers'
test.setTimeout(120000)
test.use({actionTimeout:15000})

test('中文输入法与大写不改变物理WASD按键',()=>{
  expect(physicalKey({code:'KeyW',key:'Process'})).toBe('w')
  expect(physicalKey({code:'KeyA',key:'A'})).toBe('a')
  expect(physicalKey({code:'ArrowRight',key:'ArrowRight'})).toBe('d')
})
test('移动鼠标即可转头，物理按键可走动，选上楼后玩家不会自动移动',async({page})=>{
  await enter(page);await expect(scene(page)).toHaveAttribute('data-renderer','webgl')
  const heading=await scene(page).getAttribute('data-heading');await page.mouse.move(800,450)
  await expect.poll(()=>scene(page).getAttribute('data-heading')).not.toBe(heading)
  for(const code of ['KeyW','KeyS','KeyA','KeyD']){
    const before=await position(page)
    await page.evaluate(code=>window.dispatchEvent(new KeyboardEvent('keydown',{code,key:'Process',bubbles:true})),code)
    try{await expect.poll(async()=>distance(before,await position(page))).toBeGreaterThan(.15)}finally{await page.evaluate(code=>window.dispatchEvent(new KeyboardEvent('keyup',{code,key:'Process',bubbles:true})),code)}
  }
  await walkTo(page,START)
  await click(page,'与许明交谈','好，我们上楼看看。')
  const stopped=await position(page)
  await page.waitForTimeout(800)
  expect(distance(stopped,await position(page))).toBeLessThan(.02)
  await expect(scene(page)).toHaveAttribute('data-node','walk_up')
  await expect(page.getByRole('navigation',{name:'位置导航'})).toHaveCount(0)
  await expect(page.getByRole('button',{name:'回到门口',exact:true})).toHaveCount(0)
  await click(page,'暂停');await page.keyboard.press('w')
  expect(distance(stopped,await position(page))).toBeLessThan(.02)
  await click(page,'继续体验')
})
test('画面中断后保留楼层、当前位置、钥匙和剧情，可恢复3D',async({page})=>{
  await enter(page);await contract(page);await closeTalk(page)
  const before=await position(page)
  const lost=await page.getByLabel('公寓与院区三维现场',{exact:true}).evaluate((canvas:HTMLCanvasElement)=>{
    const extension=canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');extension?.loseContext();return Boolean(extension)
  })
  test.skip(!lost,'浏览器未提供上下文丢失扩展')
  await expect(scene(page)).toHaveAttribute('data-renderer','plan')
  await expect(scene(page)).toHaveAttribute('data-node','hub_unpaid')
  await expect(scene(page)).toHaveAttribute('data-door-open','true')
  await expect(scene(page)).toHaveAttribute('data-player-y','3.40')
  expect(distance(before,await position(page))).toBeLessThan(.01)
  await click(page,'返回3D')
  await expect(scene(page)).toHaveAttribute('data-renderer','webgl',{timeout:20000})
  expect(distance(before,await position(page))).toBeLessThan(.01)
  await expect(scene(page)).toHaveAttribute('data-door-open','true')
})
test('亲自沿台阶上下楼，同行人物脚部适配踏步，护栏不会被横穿',async({page})=>{
  await enter(page);await greet(page)
  await walkTo(page,{x:6.5,z:14.1});await walkTo(page,{x:6.5,z:10.1})
  await expect.poll(async()=>Number(await scene(page).getAttribute('data-player-y'))).toBeGreaterThan(1.5)
  await expect(scene(page)).toHaveAttribute('data-foot-clearance',/^-?\d/,{timeout:15000})
  const measurements=await page.evaluate(()=>new Promise<number[]>(resolve=>{
    const values:number[]=[],end=performance.now()+1800
    function sample(){const value=document.querySelector('.rental-scene')?.getAttribute('data-foot-clearance');if(value!==null&&value!==undefined)values.push(Number(value));if(performance.now()<end)requestAnimationFrame(sample);else resolve(values)}sample()
  }))
  expect(measurements.length).toBeGreaterThan(5)
  expect(Math.min(...measurements)).toBeGreaterThanOrEqual(-.015)
  const at=await position(page)
  // Face north on the flight; walking left must stop at the real west rail.
  const old=Number(await scene(page).getAttribute('data-heading'))
  await page.evaluate(dx=>window.dispatchEvent(new MouseEvent('mousemove',{movementX:dx,movementY:140,bubbles:true})),old/.0022)
  await page.keyboard.down('a');await page.waitForTimeout(750);await page.keyboard.up('a')
  expect((await position(page)).x).toBeGreaterThan(5.6)
  expect((await position(page)).z).toBeCloseTo(at.z,0)
  await page.screenshot({path:'qa/rental-stair-up.png'})
  await walkTo(page,{x:6.5,z:14.1})
  await expect(scene(page)).toHaveAttribute('data-player-y','0.00')
})
test('无WebGL时方位图仍使用键盘走动和近距离交谈，没有传送按钮',async({page})=>{
  await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,...args:any[]){return String(args[0]).startsWith('webgl')?null:(original as any).apply(this,args)} as any})
  await enter(page);await expect(scene(page)).toHaveAttribute('data-renderer','plan')
  const before=await position(page);await page.keyboard.down('w')
  try{await expect.poll(async()=>(await position(page)).z).toBeLessThan(before.z-.3)}finally{await page.keyboard.up('w')}
  await click(page,'与许明交谈')
  await expect(dialog(page)).toContainText('房子在二楼')
  await expect(scene(page).locator('input,textarea')).toHaveCount(0)
})
test('人物资源失败后可在一楼方位图继续，不显示空白画面',async({page})=>{
  test.skip(Boolean(offline),'单文件模型已内嵌')
  await page.route('**/assets/business-male-01-*.glb',route=>route.abort())
  await enter(page);await expect(scene(page)).toHaveAttribute('data-renderer','plan')
  await expect(page.getByRole('alert')).toContainText('3D资源未完整载入')
  await expect(page.getByRole('img',{name:'二楼公寓、楼梯、一楼院区与独立物业位置'})).toBeVisible()
  await click(page,'与许明交谈','好，我们上楼看看。')
  await expect(scene(page)).toHaveAttribute('data-node','walk_up')
})
