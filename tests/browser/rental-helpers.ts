import {expect,type Page,type Locator} from '@playwright/test'
import {distance,findPath,type Point} from '../../src/rental/navigation'
export const offline=process.env.SHIJU_OFFLINE_URL
export const scene=(page:Page)=>page.getByRole('region',{name:'租房三维现场'})
export const dialog=(page:Page)=>page.getByRole('region',{name:'现场交谈'})
export async function activate(page:Page,locator:Locator){await expect(locator).toBeEnabled();await locator.focus();await page.keyboard.press('Enter')}
export async function click(page:Page,...labels:string[]){for(const label of labels)await activate(page,page.getByRole('button',{name:label,exact:true}))}
export async function enter(page:Page){
  await page.goto(offline||'/')
  await page.locator('.featured-story').filter({hasText:'钥匙已经拿到了'}).getByRole('button',{name:'进入这段经历'}).click()
  await expect(page.getByRole('dialog')).toContainText('中国留学生')
  await expect(page.getByRole('dialog')).toContainText('墨尔本')
  await expect(page.getByRole('dialog')).not.toContainText('教学模拟')
  await click(page,'我已了解，进入情境','开始看房')
  await expect(page.locator('.phone-screen')).toHaveCount(0)
}
export async function position(page:Page):Promise<Point>{return {x:Number(await scene(page).getAttribute('data-player-x')),z:Number(await scene(page).getAttribute('data-player-z'))}}
export async function closeTalk(page:Page){if(await dialog(page).isVisible())await click(page,'暂时收起交谈')}
export async function secondary(page:Page,label:string){
  await expect(dialog(page).getByRole('button',{name:label,exact:true})).toBeVisible()
  await click(page,label)
}
export async function turn(page:Page,angle:number){
  await page.waitForTimeout(120)
  for(let attempt=0;attempt<4;attempt++){
    const current=Number(await scene(page).getAttribute('data-heading')),delta=Math.atan2(Math.sin(angle-current),Math.cos(angle-current))
    if(Math.abs(delta)<.005)return
    await page.evaluate(dx=>window.dispatchEvent(new MouseEvent('mousemove',{movementX:dx,bubbles:true})),-delta/.0022)
    await page.waitForTimeout(130)
  }
  await expect.poll(async()=>Math.abs(Math.atan2(Math.sin(Number(await scene(page).getAttribute('data-heading'))-angle),Math.cos(Number(await scene(page).getAttribute('data-heading'))-angle)))).toBeLessThan(.01)
}
export async function walkTo(page:Page,target:Point){
  await closeTalk(page)
  if(await scene(page).getAttribute('data-renderer')==='webgl'&&await scene(page).getAttribute('data-locked')!=='true'){
    await click(page,'继续走动');await expect(scene(page)).toHaveAttribute('data-locked','true')
  }
  const origin=await position(page),open=await scene(page).getAttribute('data-door-open')==='true',path=findPath(origin,target,open)
  expect(path.length,`No route from ${JSON.stringify(origin)} to ${JSON.stringify(target)}`).toBeGreaterThan(0)
  for(const point of path){
    const p=await position(page);if(distance(p,point)<.18)continue
    const planar=await scene(page).getAttribute('data-renderer')==='plan'
    if(!planar){
      await turn(page,Math.atan2(-(point.x-p.x),-(point.z-p.z)))
      await page.keyboard.down('w')
      try{await expect.poll(async()=>distance(await position(page),point),{timeout:20000,intervals:[25,40,50]}).toBeLessThan(.45)}finally{await page.keyboard.up('w')}
      // Approach corners in short physical-key pulses, rather than cutting
      // across a rail because the published HUD position is sampled at 90ms.
      for(let attempt=0;attempt<10;attempt++){
        const at=await position(page),remaining=distance(at,point);if(remaining<.09)break
        const desired=Math.atan2(-(point.x-at.x),-(point.z-at.z)),old=Number(await scene(page).getAttribute('data-heading'))
        await page.evaluate(dx=>window.dispatchEvent(new MouseEvent('mousemove',{movementX:dx,bubbles:true})),-Math.atan2(Math.sin(desired-old),Math.cos(desired-old))/.0022)
        await page.keyboard.down('w');await page.waitForTimeout(Math.min(45,remaining/2.65*700));await page.keyboard.up('w');await page.waitForTimeout(105)
      }
      expect(distance(await position(page),point)).toBeLessThan(.17)
    }else{
      // The fallback map uses north-up physical WASD, with no clickable destinations.
      for(let axis=0;axis<2;axis++){
        const at=await position(page),delta=axis===0?point.x-at.x:point.z-at.z
        if(Math.abs(delta)<.12)continue
        const key=axis===0?(delta>0?'d':'a'):(delta>0?'s':'w')
        await page.keyboard.down(key)
        try{await expect.poll(async()=>Math.abs((axis===0?(await position(page)).x:(await position(page)).z)-(axis===0?point.x:point.z)),{timeout:15000,intervals:[25,40,50]}).toBeLessThan(.15)}finally{await page.keyboard.up(key)}
      }
    }
  }
}
export async function greet(page:Page){
  await click(page,'与许明交谈','好，我们上楼看看。')
  await expect(scene(page)).toHaveAttribute('data-node','door_chat')
  await expect(scene(page)).toHaveAttribute('data-player-y','3.40')
  await expect(dialog(page)).toContainText('就是203')
}
export async function atContractTable(page:Page){
  await greet(page)
  await click(page,'接过钥匙，进去看看。')
  await click(page,'用钥匙打开 / 关好203房门')
  await expect(scene(page)).toHaveAttribute('data-door-open','true')
  await expect(scene(page)).toHaveAttribute('data-door-moving','false')
  await walkTo(page,{x:2.9,z:.15})
  await expect(page.getByRole('button',{name:'查看桌上的合同',exact:true})).toBeVisible()
}
export async function contract(page:Page){
  await atContractTable(page)
  await page.keyboard.press('f')
  await expect(page.getByRole('dialog',{name:'房屋租赁合同',exact:true})).toBeVisible()
  await click(page,'放下材料，回到现场')
  await expect(page.getByRole('button',{name:'与许明交谈',exact:true})).toBeVisible()
  await page.keyboard.press('e')
  await expect(dialog(page)).toContainText('把合同签了')
  await expect(scene(page)).toHaveAttribute('data-node','hub_unpaid')
}
export async function defer(page:Page){
  await secondary(page,'先不急，我想再确认几个细节。')
  await click(page,'我还是得先跟家里商量一下，今天就先看到这里吧。')
  await downstairs(page)
}
export async function downstairs(page:Page){
  await expect(scene(page)).toHaveAttribute('data-node','walk_down')
  await walkTo(page,{x:3.65,z:15})
  await click(page,'在楼下与许明交谈','好，今天谢谢你，回头再联系。')
}
export async function verify(page:Page){
  await secondary(page,'去对面物业问问203室的情况。')
  await walkTo(page,{x:-1.65,z:21.55})
  await click(page,'与物业工作人员交谈','我想核对，合同里写的房东陈志远和经办人许明有没有把203长租三个月的授权。','请先帮我核对林女士与203室的登记对应信息。','是的。请问您认识陈志远或许明吗？有授权他们把203室长租给我吗？')
  await expect(dialog(page)).toContainText('从来没委托过许明出租这间房')
}
export async function finish(page:Page){await click(page,'暂停','结束并查看结果');await expect(page.locator('.review-hero')).toBeVisible()}
