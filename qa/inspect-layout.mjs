import { chromium } from 'playwright'
const browser = await chromium.launch({channel:'chrome',headless:true})
const page = await browser.newPage({viewport:{width:1366,height:900}})
await page.goto('http://127.0.0.1:18766')
await page.getByRole('button',{name:'进入这个下午',exact:true}).click()
await page.getByRole('button',{name:'我已了解，进入情境',exact:true}).click()
await page.getByRole('button',{name:'接听',exact:true}).waitFor()
for(const label of ['接听','我没印象，是什么服务？','结束通话','查看短信','进入客服会话，询问费用','我先看看自己的账户']) {
  await page.getByRole('button',{name:label,exact:true}).click()
  console.log(label, await page.locator('.world').evaluate(el=>({left:el.scrollLeft,w:el.scrollWidth})))
}
await page.getByRole('button',{name:'回到手机桌面',exact:true}).click()
await page.getByRole('button',{name:'澄云生活',exact:true}).click()
await page.getByRole('button',{name:'我的服务',exact:true}).click()
await page.getByRole('button',{name:/账户保障/}).click()
await page.locator('.record-page h2').waitFor()
console.log(JSON.stringify(await page.evaluate(()=>({scrollX,scrollY,innerWidth,innerHeight,body:document.body.scrollWidth,items:['.main','.world','.phone-stage','.world-caption','.phone-screen','.phone-scroll'].map(s=>{const el=document.querySelector(s),r=el.getBoundingClientRect();return {s,x:r.x,y:r.y,w:r.width,h:r.height,scrollLeft:el.scrollLeft,scrollWidth:el.scrollWidth}})})),null,2))
await page.screenshot({path:'qa/layout-inspection.png'})
await browser.close()
